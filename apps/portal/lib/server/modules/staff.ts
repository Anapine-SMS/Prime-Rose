import bcrypt from "bcryptjs";
import { prisma } from "@duga/core/server";
import { logAudit } from "@duga/core/server";
import type { Module } from ".";
import { can, str, num, bool, assertContactFree, resolveSection, sectionArray, sectionsOfAdmin, sectionsOfTeacher } from "../helpers";

function assertStaffTargetAccess(actorRole: string, targetRole: string) {
  if (actorRole !== "OWNER" && ["OWNER", "ADMIN", "BURSAR"].includes(targetRole)) {
    throw new Error("Only the school owner can manage administrator or bursar accounts");
  }
}

function subjectIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))];
}

function teacherSections(value: unknown): string[] {
  return sectionArray(value);
}

function classGroupIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))] : [];
}

async function syncTeacherClasses(input: { schoolId: string; teacherId: string; classGroupIds: string[]; subjectIds: string[]; sections: string[] }) {
  const { schoolId, teacherId, classGroupIds: selectedClassIds, subjectIds: selectedSubjectIds, sections } = input;
  const groups = selectedClassIds.length ? await prisma.classGroup.findMany({
    where: { schoolId, id: { in: selectedClassIds } },
    select: { id: true, level: { select: { section: true } } },
  }) : [];
  if (groups.length !== selectedClassIds.length) throw new Error("One or more selected classes were not found in this school");
  if (groups.some((group) => !sections.some((section) => section.toLowerCase() === group.level.section.toLowerCase()))) {
    throw new Error("Every selected class must belong to one of the teacher's selected sections");
  }
  const subjects = selectedSubjectIds.length ? await prisma.subject.findMany({
    where: { schoolId, id: { in: selectedSubjectIds } },
    select: { id: true, section: true },
  }) : [];
  if (subjects.length !== selectedSubjectIds.length) throw new Error("One or more selected subjects were not found in this school");
  if (subjects.some((subject) => !sections.some((section) => section.toLowerCase() === subject.section.toLowerCase()))) {
    throw new Error("Every selected subject must belong to one of the teacher's selected sections");
  }
  if (groups.length && groups.some((group) => !subjects.some((subject) => subject.section.toLowerCase() === group.level.section.toLowerCase()))) {
    throw new Error("Select at least one subject for every section where this teacher has selected classes");
  }

  const wanted = groups.flatMap((group) => subjects
    .filter((subject) => subject.section.toLowerCase() === group.level.section.toLowerCase())
    .map((subject) => ({ classGroupId: group.id, subjectId: subject.id })));
  const current = await prisma.classSubject.findMany({ where: { schoolId, teacherId }, select: { id: true, classGroupId: true, subjectId: true } });
  const wantedKeys = new Set(wanted.map((row) => `${row.classGroupId}:${row.subjectId}`));
  const remove = current.filter((row) => !wantedKeys.has(`${row.classGroupId}:${row.subjectId}`));

  for (const assignment of wanted) {
    const existing = await prisma.classSubject.findFirst({ where: { schoolId, classGroupId: assignment.classGroupId, subjectId: assignment.subjectId }, select: { id: true, teacherId: true } });
    if (existing?.teacherId && existing.teacherId !== teacherId) {
      throw new Error("A selected class and subject is already assigned to another teacher. Resolve that assignment first to prevent a clash.");
    }
  }
  for (const assignment of remove) {
    const scheduled = await prisma.timetableEntry.count({ where: { classSubjectId: assignment.id } });
    if (scheduled) throw new Error("This teacher has a scheduled period for a class and subject you are removing. Update the timetable first.");
  }

  for (const assignment of remove) {
    await prisma.classSubject.update({ where: { id: assignment.id }, data: { teacherId: null } });
  }
  for (const assignment of wanted) {
    const existing = await prisma.classSubject.findFirst({ where: { schoolId, classGroupId: assignment.classGroupId, subjectId: assignment.subjectId }, select: { id: true } });
    if (existing) await prisma.classSubject.update({ where: { id: existing.id }, data: { teacherId } });
    else await prisma.classSubject.create({ data: { schoolId, classGroupId: assignment.classGroupId, subjectId: assignment.subjectId, teacherId } });
  }
}

// Every staff member gets a staff number (their login ID). Teachers use the
// STF- prefix; administrators/bursars the ADM- prefix. When one is not given,
// the next sequential number is generated.
async function nextStaffNumber(schoolId: string, prefix: "STF" | "ADM", model: "teacher" | "admin"): Promise<string> {
  let count =
    model === "teacher"
      ? await prisma.teacher.count({ where: { schoolId } })
      : await prisma.admin.count({ where: { schoolId } });
  let candidate = "";
  do {
    candidate = `${prefix}-${String(++count).padStart(3, "0")}`;
    const [teacher, admin] = await Promise.all([
      prisma.teacher.findFirst({ where: { schoolId, staffNumber: candidate }, select: { id: true } }),
      prisma.admin.findFirst({ where: { schoolId, staffNumber: candidate }, select: { id: true } }),
    ]);
    if (!teacher && !admin) return candidate;
  } while (true);
}

export const staffModule: Module = {
  async list(ctx) {
    can(ctx, "staff:view");
    const section = await resolveSection(ctx);
    const schoolId = ctx.session.user.schoolId;
    const [users, subjects, schoolSections] = await Promise.all([
      prisma.user.findMany({
        where: {
          schoolId,
          role: { in: ["TEACHER", "ADMIN", "BURSAR", "OWNER", "SECURITY"] },
          status: { not: "DEACTIVATED" },
        },
        select: {
          id: true,
          role: true,
          email: true,
          phone: true,
          avatarUrl: true,
          status: true,
          firstName: true,
          lastName: true,
          teacher: { include: { classSubjects: { select: { classGroupId: true, subjectId: true } } } },
          admin: true,
        },
        orderBy: { createdAt: "desc" },
        take: 300,
      }),
      // Sorted by name only here — Subject has no order field of its own,
      // so section ordering is applied in JS below against schoolSections'
      // real order instead of sorting the section NAME alphabetically
      // (which scatters custom section names like "Junior Secondary" ahead
      // of "Pre-Primary").
      prisma.subject.findMany({ where: { schoolId, ...(section ? { section } : {}) }, select: { id: true, name: true, section: true }, orderBy: { name: "asc" } }),
      prisma.schoolSection.findMany({ where: { schoolId }, select: { name: true }, orderBy: [{ order: "asc" }, { name: "asc" }] }),
    ]);
    let classGroups = await prisma.classGroup.findMany({
      where: { schoolId, session: { status: "ACTIVE" }, ...(section ? { level: { section } } : {}) },
      select: { id: true, name: true, level: { select: { name: true, section: true } }, session: { select: { name: true } } },
      orderBy: [{ level: { name: "asc" } }, { name: "asc" }],
    });
    // Schools that have not yet marked a session ACTIVE can still configure
    // teaching assignments against their latest session's classes.
    if (!classGroups.length) {
      const latestSession = await prisma.academicSession.findFirst({ where: { schoolId }, orderBy: { createdAt: "desc" }, select: { id: true } });
      if (latestSession) classGroups = await prisma.classGroup.findMany({
        where: { schoolId, sessionId: latestSession.id, ...(section ? { level: { section } } : {}) },
        select: { id: true, name: true, level: { select: { name: true, section: true } }, session: { select: { name: true } } },
        orderBy: [{ level: { name: "asc" } }, { name: "asc" }],
      });
    }
    const scopedUsers = section
      ? await Promise.all(users.map(async (user) => {
          const sections = user.teacher
            ? await sectionsOfTeacher(user.teacher.id)
            : user.admin
              ? await sectionsOfAdmin(user.admin.id, schoolId)
              : [];
          // Compare section names case-insensitively. Staff with no explicit
          // section assignment, or whose stored section names no longer match
          // any existing school section (e.g. legacy "PRIMARY"/"SECONDARY"
          // values after sections were renamed), work across the whole school
          // and stay visible in every section view.
          const valid = schoolSections.map((s) => s.name.trim().toLowerCase());
          const assigned = sections.map((s) => s.trim().toLowerCase());
          const overlap = assigned.filter((s) => valid.includes(s));
          const fullSchool = assigned.length === 0 || overlap.length === 0;
          return fullSchool || overlap.includes(section.trim().toLowerCase()) ? user : null;
        })).then((rows) => rows.filter((row): row is typeof users[number] => !!row))
      : users;
    const sectionRank = new Map(schoolSections.map((s, i) => [s.name, i]));
    const sortedSubjects = [...subjects].sort(
      (a, b) => (sectionRank.get(a.section) ?? 99) - (sectionRank.get(b.section) ?? 99) || a.name.localeCompare(b.name),
    );
    return { items: scopedUsers, subjects: sortedSubjects, sections: schoolSections.map((s) => s.name), classGroups, total: scopedUsers.length, role: ctx.session.user.role };
  },

  async get(ctx) {
    can(ctx, "staff:view");
    const user = await prisma.user.findUnique({
      where: { id: ctx.id },
      include: { teacher: true, admin: true },
    });
    if (!user || user.schoolId !== ctx.session.user.schoolId) throw new Error("Staff not found");
    return user;
  },

  async create(ctx) {
    can(ctx, "staff:manage");
    const schoolId = ctx.session.user.schoolId;
    const b = ctx.body;
    const role = str(b.role);
    const firstName = str(b.firstName);
    const lastName = str(b.lastName);
    const email = str(b.email)?.toLowerCase();
    const phone = str(b.phone);
    const staffNumber = str(b.staffNumber);
    const assignedSubjectIds = subjectIds(b.subjectIds);
    const assignedSections = teacherSections(b.sections);
    const assignedClassGroupIds = classGroupIds(b.classGroupIds);
    // An admin can also be given subject-teaching duties on top of their
    // admin permissions — a second, additional Teacher profile alongside
    // their Admin one, instead of the two being mutually exclusive.
    const alsoTeaches = role === "ADMIN" && bool(b.alsoTeaches) === true;
    const teaches = role === "TEACHER" || alsoTeaches;
    // The teacher can be created with any single identifier — email, phone or staff number.
    if (!role || !firstName || !lastName) throw new Error("role, firstName and lastName are required");
    if (!email && !phone && !staffNumber) throw new Error("Provide at least one of email, phone number or staff ID");
    if (!["TEACHER", "ADMIN", "BURSAR", "SECURITY"].includes(role)) throw new Error("Invalid staff role");
    assertStaffTargetAccess(ctx.session.user.role, role);
    if (!teaches && assignedSubjectIds.length) throw new Error("Only teachers (or admins marked as also teaching) can be assigned subjects");
    if (!teaches && assignedClassGroupIds.length) throw new Error("Only teachers (or admins marked as also teaching) can be assigned classes");
    if (ctx.session.user.role !== "OWNER" && role !== "TEACHER" && !alsoTeaches && assignedSections.length) throw new Error("Only the school owner can assign sections to administrators or bursars");
    if (teaches && assignedSections.length === 0) throw new Error("Assign at least one school section to teach in");
    if (assignedSubjectIds.length) {
      const count = await prisma.subject.count({ where: { schoolId, id: { in: assignedSubjectIds }, section: { in: assignedSections } } });
      if (count !== assignedSubjectIds.length) throw new Error("One or more selected subjects were not found");
    }
    if (teaches && assignedClassGroupIds.length) {
      const groups = await prisma.classGroup.findMany({ where: { schoolId, id: { in: assignedClassGroupIds } }, select: { id: true, level: { select: { section: true } } } });
      if (groups.length !== assignedClassGroupIds.length || groups.some((group) => !assignedSections.some((name) => name.toLowerCase() === group.level.section.toLowerCase()))) throw new Error("Choose classes that belong to the selected teaching sections");
      if (!assignedSubjectIds.length) throw new Error("Select at least one teaching subject for the selected classes");
    }

    const existing = await prisma.user.findFirst({
      where: { schoolId, OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : []), ...(staffNumber ? [{ teacher: { is: { staffNumber } } }, { admin: { is: { staffNumber } } }] : [])] },
      include: { teacher: true, admin: true },
    });
    if (teaches && assignedClassGroupIds.length && assignedSubjectIds.length) {
      const groups = await prisma.classGroup.findMany({ where: { schoolId, id: { in: assignedClassGroupIds } }, select: { id: true, level: { select: { section: true } } } });
      const subjects = await prisma.subject.findMany({ where: { schoolId, id: { in: assignedSubjectIds } }, select: { id: true, section: true } });
      const pairs = groups.flatMap((group) => subjects.filter((subject) => subject.section.toLowerCase() === group.level.section.toLowerCase()).map((subject) => ({ classGroupId: group.id, subjectId: subject.id })));
      for (const pair of pairs) {
        const assignment = await prisma.classSubject.findFirst({ where: { schoolId, ...pair }, select: { teacher: { select: { userId: true } } } });
        if (assignment?.teacher && assignment.teacher.userId !== existing?.id) throw new Error("A selected class and subject is already assigned to another teacher. Resolve that assignment first to prevent a clash.");
      }
    }
    if (existing && existing.status !== "DEACTIVATED") {
      throw new Error("A user with this email, phone or staff ID already exists");
    }
    const canonicalStaffNumber = staffNumber ?? (role === "TEACHER" ? existing?.teacher?.staffNumber : existing?.admin?.staffNumber) ??
      await nextStaffNumber(schoolId, role === "TEACHER" ? "STF" : "ADM", role === "TEACHER" ? "teacher" : "admin");
    const effectiveTempPassword = canonicalStaffNumber;
    const [takenTeacherId, takenAdminId] = await Promise.all([
      prisma.teacher.findFirst({ where: { schoolId, staffNumber: canonicalStaffNumber, ...(existing ? { userId: { not: existing.id } } : {}) }, select: { id: true } }),
      prisma.admin.findFirst({ where: { schoolId, staffNumber: canonicalStaffNumber, ...(existing ? { userId: { not: existing.id } } : {}) }, select: { id: true } }),
    ]);
    if (takenTeacherId || takenAdminId) throw new Error(`Staff ID ${canonicalStaffNumber} is already assigned`);

    // A removed account (soft delete) still holds its email/phone, so re-adding
    // the same staff member reactivates that row instead of creating a
    // duplicate (which would violate the school/email uniqueness constraint).
    if (existing) {
      const user = await prisma.user.update({
        where: { id: existing.id },
        data: {
          status: "ACTIVE",
          role: role as "TEACHER" | "ADMIN" | "BURSAR" | "SECURITY",
          firstName,
          lastName,
          email: email ?? null,
          phone,
          passwordHash: await bcrypt.hash(effectiveTempPassword, 12),
          mustChangePassword: true,
          initialPasswordEnabled: true,
          // Invalidates any session token issued before this reset — matters
          // if this staff member's account was reactivated because it was
          // compromised, not just routine offboarding/rehiring.
          passwordChangedAt: new Date(),
        },
      });
      if (role === "TEACHER") {
        await prisma.admin.deleteMany({ where: { userId: existing.id, schoolId } });
        if (existing.teacher) {
          await prisma.teacher.update({
            where: { userId: existing.id },
            data: {
              staffNumber: canonicalStaffNumber,
              specialty: str(b.specialty),
              subjectIds: assignedSubjectIds,
              sections: assignedSections,
              designation: str(b.designation) ?? "Teacher",
            },
          });
        } else {
          await prisma.teacher.create({
            data: {
              userId: existing.id,
              schoolId,
              staffNumber: canonicalStaffNumber,
              specialty: str(b.specialty),
              subjectIds: assignedSubjectIds,
              sections: assignedSections,
              designation: str(b.designation) ?? "Teacher",
            },
          });
        }
        const teacher = await prisma.teacher.findUnique({ where: { userId: existing.id }, select: { id: true } });
        if (teacher) await syncTeacherClasses({ schoolId, teacherId: teacher.id, classGroupIds: assignedClassGroupIds, subjectIds: assignedSubjectIds, sections: assignedSections });
      } else {
        if (alsoTeaches) {
          if (existing.teacher) {
            await prisma.teacher.update({
              where: { userId: existing.id },
            data: { staffNumber: canonicalStaffNumber, subjectIds: assignedSubjectIds, sections: assignedSections, designation: str(b.designation) ?? "Teacher" },
            });
          } else {
            await prisma.teacher.create({
              data: { userId: existing.id, schoolId, staffNumber: canonicalStaffNumber, subjectIds: assignedSubjectIds, sections: assignedSections, designation: str(b.designation) ?? "Teacher" },
            });
          }
          const teacher = await prisma.teacher.findUnique({ where: { userId: existing.id }, select: { id: true } });
          if (teacher) await syncTeacherClasses({ schoolId, teacherId: teacher.id, classGroupIds: assignedClassGroupIds, subjectIds: assignedSubjectIds, sections: assignedSections });
        } else {
          await prisma.teacher.deleteMany({ where: { userId: existing.id, schoolId } });
        }
        if (existing.admin) {
          await prisma.admin.update({
            where: { userId: existing.id },
            data: {
              designation: str(b.designation) ?? "Staff",
              sections: alsoTeaches ? undefined : assignedSections.length ? assignedSections : undefined,
              staffNumber: canonicalStaffNumber,
            },
          });
        } else {
          await prisma.admin.create({
            data: {
              userId: existing.id,
              schoolId,
              designation: str(b.designation) ?? "Staff",
              sections: alsoTeaches ? undefined : assignedSections.length ? assignedSections : undefined,
              staffNumber: canonicalStaffNumber,
            },
          });
        }
      }
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "staff.reactivated", entityType: "User", entityId: existing.id, meta: { role } });
      return { id: existing.id, email: user.email, staffNumber: canonicalStaffNumber, tempPassword: effectiveTempPassword, reactivated: true };
    }

    const user = await prisma.user.create({
      data: {
        schoolId,
        role: role as "TEACHER" | "ADMIN" | "BURSAR" | "SECURITY",
        email: email ?? null,
        phone,
        passwordHash: await bcrypt.hash(effectiveTempPassword, 12),
        firstName,
        lastName,
        mustChangePassword: true,
        initialPasswordEnabled: true,
      },
    });

    if (role === "TEACHER") {
      await prisma.teacher.create({
        data: {
          userId: user.id,
          schoolId,
          staffNumber: canonicalStaffNumber,
          specialty: str(b.specialty),
          subjectIds: assignedSubjectIds,
          sections: assignedSections,
          designation: str(b.designation) ?? "Teacher",
        },
      });
      if (assignedClassGroupIds.length) {
        const teacher = await prisma.teacher.findUnique({ where: { userId: user.id }, select: { id: true } });
        if (teacher) await syncTeacherClasses({ schoolId, teacherId: teacher.id, classGroupIds: assignedClassGroupIds, subjectIds: assignedSubjectIds, sections: assignedSections });
      }
    } else {
      await prisma.admin.create({
        data: {
          userId: user.id,
          schoolId,
          designation: str(b.designation) ?? "Staff",
          sections: alsoTeaches ? undefined : assignedSections.length ? assignedSections : undefined,
          staffNumber: canonicalStaffNumber,
        },
      });
      if (alsoTeaches) {
        await prisma.teacher.create({
          data: {
            userId: user.id,
            schoolId,
            staffNumber: canonicalStaffNumber,
            subjectIds: assignedSubjectIds,
            sections: assignedSections,
            designation: str(b.designation) ?? "Teacher",
          },
        });
        if (assignedClassGroupIds.length) {
          const teacher = await prisma.teacher.findUnique({ where: { userId: user.id }, select: { id: true } });
          if (teacher) await syncTeacherClasses({ schoolId, teacherId: teacher.id, classGroupIds: assignedClassGroupIds, subjectIds: assignedSubjectIds, sections: assignedSections });
        }
      }
    }

    await logAudit({ schoolId, userId: ctx.session.user.id, action: "staff.created", entityType: "User", entityId: user.id, meta: { role, alsoTeaches } });
    return { id: user.id, email: user.email, staffNumber: canonicalStaffNumber, tempPassword: effectiveTempPassword };
  },

  async update(ctx) {
    can(ctx, "staff:manage");
    const schoolId = ctx.session.user.schoolId;
    const target = await prisma.user.findFirst({
      where: { id: ctx.id, schoolId },
      include: { teacher: true, admin: true },
    });
    if (!target) throw new Error("Staff member not found");
    if (!["TEACHER", "ADMIN", "BURSAR", "OWNER", "SECURITY"].includes(target.role)) throw new Error("Not a staff member");
    assertStaffTargetAccess(ctx.session.user.role, target.role);
    if (target.role === "OWNER" && ctx.session.user.role !== "OWNER") throw new Error("Only the school owner can update the owner account");
    const data: Record<string, unknown> = {};
    const b = ctx.body;
    if (typeof b.firstName === "string" && b.firstName) data.firstName = String(b.firstName);
    if (typeof b.lastName === "string" && b.lastName) data.lastName = String(b.lastName);
    if (typeof b.email === "string") data.email = b.email ? String(b.email).toLowerCase() : null;
    if (typeof b.phone === "string") data.phone = b.phone ? String(b.phone) : null;
    if (b.avatarUrl) data.avatarUrl = String(b.avatarUrl);
    if (b.status) data.status = String(b.status);
    const newRole = str(b.role);
    if (newRole && ["TEACHER", "ADMIN", "BURSAR", "SECURITY"].includes(newRole) && newRole !== target.role) {
      if (target.role === "OWNER") throw new Error("The owner account role cannot be changed");
      assertStaffTargetAccess(ctx.session.user.role, newRole);
      data.role = newRole;
    }
    if (Object.keys(data).length) {
      await assertContactFree(schoolId, target.id, data.email as string | null | undefined, data.phone as string | null | undefined);
      await prisma.user.update({ where: { id: ctx.id }, data });
    }

    const finalRole = (data.role as string) ?? target.role;
    const assignedSubjectIds = subjectIds(b.subjectIds);
    const assignedSections = teacherSections(b.sections);
    const assignedClassGroupIds = classGroupIds(b.classGroupIds);
    // An admin keeps their admin permissions while also getting a Teacher
    // profile — the two profile blocks below run independently rather than
    // as an either/or, so both apply for an admin marked as also teaching.
    const alsoTeaches = finalRole === "ADMIN" && bool(b.alsoTeaches) === true;

    if (finalRole === "TEACHER" || alsoTeaches) {
      if (!target.teacher) {
        // Transitioning admin/bursar -> teacher: build the teacher profile.
        const staffNumber = str(b.staffNumber) ?? (await nextStaffNumber(schoolId, "STF", "teacher"));
        const takenNo = await prisma.teacher.findUnique({ where: { schoolId_staffNumber: { schoolId, staffNumber } } });
        if (takenNo) throw new Error("A teacher with this staff number already exists");
        await prisma.teacher.create({
          data: {
            userId: target.id,
            schoolId,
            staffNumber,
            specialty: str(b.specialty),
            subjectIds: assignedSubjectIds,
            sections: assignedSections,
            designation: str(b.designation) ?? "Teacher",
          },
        });
      } else {
        const staffNumber = str(b.staffNumber);
        if (staffNumber) {
          const taken = staffNumber !== target.teacher.staffNumber
            ? await prisma.teacher.findFirst({ where: { schoolId, staffNumber, userId: { not: ctx.id } } })
            : null;
          if (taken) throw new Error("A teacher with this staff number already exists");
          await prisma.teacher.updateMany({ where: { userId: ctx.id, schoolId }, data: { staffNumber } });
        }
        if (b.specialty) await prisma.teacher.updateMany({ where: { userId: ctx.id, schoolId }, data: { specialty: String(b.specialty) } });
        if (b.designation) await prisma.teacher.updateMany({ where: { userId: ctx.id, schoolId }, data: { designation: String(b.designation) } });
        // Cap used by the AI timetable generator to spread this teacher's
        // periods across the week rather than stacking them on one day.
        if (b.maxPeriodsPerDay !== undefined) {
          const cap = num(b.maxPeriodsPerDay);
          if (cap !== undefined && (cap < 1 || cap > 12)) throw new Error("Max periods per day must be between 1 and 12");
          await prisma.teacher.updateMany({ where: { userId: ctx.id, schoolId }, data: { maxPeriodsPerDay: cap ?? null } });
        }
      }
      if (b.subjectIds !== undefined) {
        const effectiveSections = b.sections !== undefined ? assignedSections : sectionArray(target.teacher?.sections);
        if (effectiveSections.length === 0) throw new Error("Assign the teacher to a school section before assigning subjects");
        const count = await prisma.subject.count({ where: { schoolId, id: { in: assignedSubjectIds }, section: { in: effectiveSections } } });
        if (count !== assignedSubjectIds.length) throw new Error("One or more selected subjects were not found");
        await prisma.teacher.updateMany({ where: { userId: ctx.id, schoolId }, data: { subjectIds: assignedSubjectIds } });
      }
      if (b.sections !== undefined && target.teacher) {
        if (assignedSections.length === 0) throw new Error("Assign the teacher to at least one school section");
        const currentSubjects = b.subjectIds !== undefined ? assignedSubjectIds : ((target.teacher.subjectIds as string[] | null) ?? []);
        const validSubjectCount = await prisma.subject.count({ where: { schoolId, id: { in: currentSubjects }, section: { in: assignedSections } } });
        if (validSubjectCount !== currentSubjects.length) throw new Error("Remove subjects outside the selected school section first");
        await prisma.teacher.updateMany({ where: { userId: ctx.id, schoolId }, data: { sections: assignedSections } });
      }
      if (data.role) await prisma.admin.deleteMany({ where: { userId: ctx.id, schoolId } });
      if (b.classGroupIds !== undefined) {
        const teacher = await prisma.teacher.findUnique({ where: { userId: ctx.id }, select: { id: true } });
        if (!teacher) throw new Error("Teacher profile not found");
        const currentSubjects = b.subjectIds !== undefined ? assignedSubjectIds : ((target.teacher?.subjectIds as string[] | null) ?? []);
        const currentSections = b.sections !== undefined ? assignedSections : sectionArray(target.teacher?.sections);
        await syncTeacherClasses({ schoolId, teacherId: teacher.id, classGroupIds: assignedClassGroupIds, subjectIds: currentSubjects, sections: currentSections });
      }
    }
    if (finalRole !== "TEACHER") {
      if (b.designation) {
        await prisma.admin.updateMany({ where: { userId: ctx.id, schoolId }, data: { designation: String(b.designation) } });
        await prisma.teacher.updateMany({ where: { userId: ctx.id, schoolId }, data: { designation: String(b.designation) } });
      }
      const adminStaffNumber = str(b.staffNumber);
      if (adminStaffNumber) {
        const taken = await prisma.admin.findFirst({ where: { schoolId, staffNumber: adminStaffNumber, userId: { not: ctx.id } } });
        if (taken) throw new Error("A staff member with this staff number already exists");
        await prisma.admin.updateMany({ where: { userId: ctx.id, schoolId }, data: { staffNumber: adminStaffNumber } });
      }
      if (!target.admin) await prisma.admin.create({ data: { userId: target.id, schoolId, designation: str(b.designation) ?? "Staff", staffNumber: str(b.staffNumber) ?? (await nextStaffNumber(schoolId, "ADM", "admin")) } });
      // b.sections means "teaching sections" when alsoTeaches (already
      // consumed by the teacher block above) vs. "admin access scope" here —
      // the same field name serves two different purposes depending on mode.
      if (b.sections !== undefined && !alsoTeaches) {
        if (ctx.session.user.role !== "OWNER") throw new Error("Only the school owner can assign sections to administrators or bursars");
        await prisma.admin.updateMany({ where: { userId: ctx.id, schoolId }, data: { sections: assignedSections } });
      }
      if (data.role && target.teacher && !alsoTeaches) {
        // Teacher profile may have dependencies (class subjects etc.); drop it
        // when possible, otherwise it is kept harmless for history.
        try {
          await prisma.teacher.deleteMany({ where: { userId: ctx.id, schoolId } });
        } catch {
          /* keep stale teacher profile */
        }
      }
    }
    // Explicitly turning "also teaches" off removes the teacher profile
    // (best-effort — dependencies like class assignments block it, same
    // guard as the role-transition cleanup above).
    if (finalRole === "ADMIN" && !alsoTeaches && bool(b.alsoTeaches) === false && target.teacher) {
      try {
        await prisma.teacher.deleteMany({ where: { userId: ctx.id, schoolId } });
      } catch {
        /* keep stale teacher profile */
      }
    }

    const user = await prisma.user.findUnique({ where: { id: ctx.id }, include: { teacher: true, admin: true } });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "staff.updated", entityType: "User", entityId: ctx.id, meta: data });
    return user;
  },

  async remove(ctx) {
    can(ctx, "staff:manage");
    const schoolId = ctx.session.user.schoolId;
    const target = await prisma.user.findFirst({ where: { id: ctx.id, schoolId } });
    if (!target) throw new Error("Staff member not found");
    assertStaffTargetAccess(ctx.session.user.role, target.role);
    if (target.role === "OWNER") throw new Error("The school owner cannot be removed");
    if (target.id === ctx.session.user.id) throw new Error("You cannot remove your own account");
    await prisma.user.update({ where: { id: ctx.id }, data: { status: "DEACTIVATED" } });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "staff.deleted", entityType: "User", entityId: ctx.id, meta: { role: target.role } });
    return { ok: true };
  },

  actions: {
    // Reset access to the staff ID and require a password change at sign-in.
    setTempPassword: async (ctx) => {
      can(ctx, "staff:manage");
      const targetId = ctx.id ?? ctx.body.userId;
      if (!targetId) throw new Error("Staff member id required");
      const target = await prisma.user.findFirst({ where: { id: targetId, schoolId: ctx.session.user.schoolId }, include: { teacher: { select: { staffNumber: true } }, admin: { select: { staffNumber: true } } } });
      if (!target) throw new Error("Staff member not found");
      if (!["TEACHER", "ADMIN", "BURSAR", "OWNER", "SECURITY"].includes(target.role)) throw new Error("Not a staff member");
      assertStaffTargetAccess(ctx.session.user.role, target.role);
      if (target.role === "OWNER" && ctx.session.user.role !== "OWNER") throw new Error("Only the school owner can reset the owner password");
      const tempPassword = target.admin?.staffNumber ?? target.teacher?.staffNumber;
      if (!tempPassword) throw new Error("This account needs a staff ID before its password can be reset");
      await prisma.user.update({
        where: { id: target.id },
        data: { passwordHash: await bcrypt.hash(tempPassword, 12), mustChangePassword: true, initialPasswordEnabled: true, passwordChangedAt: new Date() },
      });
      await logAudit({
        schoolId: ctx.session.user.schoolId,
        userId: ctx.session.user.id,
        action: "staff.tempPasswordSet",
        entityType: "User",
        entityId: target.id,
        meta: { resetBy: ctx.session.user.id },
      });
      return { ok: true, tempPassword };
    },
  },
};
