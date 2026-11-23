import { CURRENT_ROSTER } from "@/lib/student-roster";
import { prisma } from "@duga/core/server";
import { logAudit } from "@duga/core/server";
import type { Module } from ".";
import type { Ctx } from "@/app/api/v1/[...path]/route";
import { can, str, num, parentLinksWhere, resolveSection, sectionsOfAdmin, sectionsOfTeacher, sectionArray, isOwnerOrAdmin } from "../helpers";
import { ciEquals } from "../dbFilters";

async function visibleClassIds(ctx: Ctx): Promise<string[] | undefined> {
  const { role, teacher, student, parent } = ctx.session.user;
  // Bursar gets the same unrestricted (but read-only — enforced by isAdmin-
  // gated mutation actions, not by this visibility filter) view as owner/admin:
  // they need every class to assign fee schedules and track class balances.
  if (role === "OWNER" || role === "ADMIN" || role === "BURSAR") return undefined;
  if (role === "TEACHER" && teacher) {
    const [taught, formClasses] = await Promise.all([
      prisma.classSubject.findMany({ where: { teacherId: teacher.id }, select: { classGroupId: true } }),
      prisma.classGroup.findMany({ where: { schoolId: ctx.session.user.schoolId, formTeacherId: teacher.id }, select: { id: true } }),
    ]);
    return [...new Set([...taught.map((item) => item.classGroupId), ...formClasses.map((item) => item.id)])];
  }
  if (role === "STUDENT") return student?.currentClassGroupId ? [student.currentClassGroupId] : [];
  if (role === "PARENT" && parent) {
    const links = await prisma.studentParent.findMany({ where: await parentLinksWhere(ctx), select: { student: { select: { currentClassGroupId: true } } } });
    return [...new Set(links.map((link) => link.student.currentClassGroupId).filter((id): id is string => !!id))];
  }
  return [];
}

async function configuredSection(schoolId: string, value: unknown): Promise<string> {
  const name = str(value)?.trim();
  if (!name) throw new Error("A school section is required");
  const section = await prisma.schoolSection.findFirst({
    where: { schoolId, name: ciEquals(name) },
    select: { name: true },
  });
  if (!section) throw new Error("Choose a section configured for this school");
  return section.name;
}

export const classesModule: Module = {
  async list(ctx) {
    can(ctx, "classes:view");
    const schoolId = ctx.session.user.schoolId;
    const section = await resolveSection(ctx);
    const visibleIds = await visibleClassIds(ctx);
    const sectionWhere = section ? { section } : {};
    const [sessions, classGroups, teachers, schoolSections] = await Promise.all([
      prisma.academicSession.findMany({
        where: { schoolId },
        orderBy: { createdAt: "desc" },
        include: { terms: { select: { id: true, name: true, termNumber: true, status: true, startDate: true, endDate: true, feesDueDate: true }, orderBy: { termNumber: "asc" } } },
      }),
      prisma.classGroup.findMany({
        where: { schoolId, ...(visibleIds ? { id: { in: visibleIds } } : {}), ...(section ? { level: { section } } : {}) },
        include: {
          level: true,
          session: true,
          formTeacher: { include: { user: { select: { firstName: true, lastName: true } } } },
          classSubjects: { include: { subject: { select: { id: true, name: true, section: true } }, teacher: { include: { user: { select: { firstName: true, lastName: true } } } } } },
          _count: { select: { students: { where: CURRENT_ROSTER } } },
        },
        orderBy: [{ level: { name: "asc" } }, { name: "asc" }],
      }),
      ctx.session.user.role === "OWNER" || ctx.session.user.role === "ADMIN"
        ? prisma.user.findMany({
            // Anyone with a Teacher profile is assignable — not just role
            // "TEACHER" — so an admin marked as "also teaches" shows up here
            // too, not just plain teachers.
            where: { schoolId, status: "ACTIVE", teacher: { isNot: null } },
            include: { teacher: true },
            orderBy: { firstName: "asc" },
            take: 300,
          })
        : Promise.resolve([]),
      prisma.schoolSection.findMany({ where: { schoolId }, orderBy: [{ order: "asc" }, { name: "asc" }] }),
    ]);
    const levels = visibleIds
      ? [...new Map(classGroups.map((group) => [group.level.id, group.level])).values()].sort((a, b) => a.order - b.order)
      : await prisma.classLevel.findMany({ where: { schoolId, ...sectionWhere }, orderBy: { order: "asc" } });
    const subjects = visibleIds
      ? [...new Map(classGroups.flatMap((group) => group.classSubjects.map((item) => [item.subject.id, item.subject] as const))).values()].sort((a, b) => a.name.localeCompare(b.name))
      : await prisma.subject.findMany({ where: { schoolId, ...sectionWhere }, orderBy: { name: "asc" } });
    // ClassGroup.formTeacherId and ClassSubject.teacherId reference Teacher IDs,
    // not User IDs. Return the matching IDs to prevent failed assignments.
    const teacherOptions = await Promise.all(teachers
      .filter((user) => user.teacher)
      .map(async (user) => ({
        id: user.teacher!.id,
        firstName: user.firstName,
        lastName: user.lastName,
        subjectIds: (user.teacher!.subjectIds as string[] | null) ?? [],
        sections: await sectionsOfTeacher(user.teacher!.id),
      })));
    return { items: classGroups, levels, sessions, subjects, sections: schoolSections, teachers: teacherOptions, role: ctx.session.user.role, teacherId: ctx.session.user.teacher?.id ?? null };
  },

  async get(ctx) {
    can(ctx, "classes:view");
    const schoolId = ctx.session.user.schoolId;
    const visibleIds = await visibleClassIds(ctx);
    const cls = await prisma.classGroup.findFirst({
      where: { schoolId, AND: [{ id: ctx.id ?? "none" }, ...(visibleIds ? [{ id: { in: visibleIds } }] : [])] },
      include: {
        level: true,
        session: true,
        formTeacher: { include: { user: { select: { firstName: true, lastName: true } } } },
        classSubjects: { include: { subject: true, teacher: { include: { user: { select: { firstName: true, lastName: true } } } } } },
        students: { where: CURRENT_ROSTER, include: { user: { select: { firstName: true, lastName: true, status: true } } }, orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }] },
        timetableEntries: { include: { subject: true, teacher: { include: { user: { select: { firstName: true, lastName: true } } } } } },
      },
    });
    if (!cls) throw new Error("Class not found");
    return cls;
  },

  async create(ctx) {
    can(ctx, "classes:manage");
    const schoolId = ctx.session.user.schoolId;
    const b = ctx.body;
    const levelId = str(b.levelId);
    const sessionId = str(b.sessionId);
    const name = str(b.name)?.trim();
    if (!levelId || !sessionId || !name) throw new Error("levelId, sessionId and name required");
    const [level, session] = await Promise.all([
      prisma.classLevel.findFirst({ where: { id: levelId, schoolId } }),
      prisma.academicSession.findFirst({ where: { id: sessionId, schoolId } }),
    ]);
    if (!level) throw new Error("Level not found");
    if (!session) throw new Error("Session not found");
    if (b.formTeacherId) {
      const ft = await prisma.teacher.findFirst({ where: { schoolId, OR: [{ id: String(b.formTeacherId) }, { userId: String(b.formTeacherId) }] } });
      if (!ft) throw new Error("Form teacher not found");
      if (!(await sectionsOfTeacher(ft.id)).includes(level.section)) throw new Error("Form teacher is not assigned to this school section");
      b.formTeacherId = ft.id;
    }
    const existingGroups = await prisma.classGroup.findMany({ where: { schoolId, sessionId, levelId }, select: { name: true } });
    const dup = existingGroups.some((group) => group.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
    if (dup) throw new Error(`A class "${name}" already exists for this level and session`);
    const cls = await prisma.classGroup.create({
      data: { schoolId, levelId, sessionId, name, room: str(b.room), formTeacherId: str(b.formTeacherId) },
    });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "class.created", entityType: "ClassGroup", entityId: cls.id, meta: { name } });
    return cls;
  },

  async update(ctx) {
    can(ctx, "classes:manage");
    const schoolId = ctx.session.user.schoolId;
    const existing = await prisma.classGroup.findFirst({ where: { id: ctx.id, schoolId } });
    if (!existing) throw new Error("Class not found");
    const data: Record<string, unknown> = {};
    const b = ctx.body;
    if (b.name) {
      data.name = String(b.name).trim();
      const siblingClasses = await prisma.classGroup.findMany({
        where: { schoolId, levelId: existing.levelId, sessionId: existing.sessionId, NOT: { id: existing.id } },
        select: { name: true },
      });
      if (siblingClasses.some((group) => group.name.trim().toLocaleLowerCase() === String(data.name).toLocaleLowerCase())) {
        throw new Error(`A class "${data.name}" already exists for this level and session`);
      }
    }
    if (b.room) data.room = String(b.room);
    if (b.formTeacherId === "none" || b.formTeacherId === "") data.formTeacherId = null;
    else if (b.formTeacherId) data.formTeacherId = String(b.formTeacherId);
    if (data.formTeacherId) {
      const ft = await prisma.teacher.findFirst({ where: { schoolId, OR: [{ id: String(data.formTeacherId) }, { userId: String(data.formTeacherId) }] } });
      if (!ft) throw new Error("Form teacher not found");
      const level = await prisma.classLevel.findUnique({ where: { id: existing.levelId }, select: { section: true } });
      if (!level || !(await sectionsOfTeacher(ft.id)).includes(level.section)) throw new Error("Form teacher is not assigned to this school section");
      data.formTeacherId = ft.id;
    }
    const cls = await prisma.classGroup.update({ where: { id: ctx.id }, data });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "class.updated", entityType: "ClassGroup", entityId: ctx.id, meta: data });
    return cls;
  },

  actions: {
    addSection: async (ctx) => {
      isOwnerOrAdmin(ctx);
      const schoolId = ctx.session.user.schoolId;
      const name = str(ctx.body.name)?.trim();
      if (!name) throw new Error("Section name is required");
      const limitRow = await prisma.schoolSetting.findUnique({ where: { schoolId_key: { schoolId, key: "maxSections" } } });
      const maxSections = Math.max(1, Number(limitRow?.value ?? 2) || 2);
      const current = await prisma.schoolSection.count({ where: { schoolId } });
      if (current >= maxSections) throw new Error(`Your school is limited to ${maxSections} section(s). Ask the Superadmin to increase this limit.`);
      const exists = await prisma.schoolSection.findFirst({ where: { schoolId, name: ciEquals(name) } });
      if (exists) throw new Error("A section with this name already exists");
      // max(order)+1, not count()+1 — count() drifts from the actual
      // highest order in use once any section has ever been deleted
      // (removeSection below), producing duplicate order values on the
      // next add and scattering every list sorted by section order.
      const maxOrder = await prisma.schoolSection.aggregate({ where: { schoolId }, _max: { order: true } });
      const section = await prisma.schoolSection.create({ data: { schoolId, name, order: (maxOrder._max.order ?? 0) + 1 } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "section.created", entityType: "SchoolSection", entityId: section.id, meta: { name } });
      return section;
    },

    // Rename a school section and cascade it to every related record
    // (levels, subjects, students and staff section assignments).
    updateSection: async (ctx) => {
      isOwnerOrAdmin(ctx);
      const schoolId = ctx.session.user.schoolId;
      const oldName = str(ctx.body.section)?.trim();
      const newName = str(ctx.body.name)?.trim();
      if (!oldName || !newName) throw new Error("Section name is required");
      if (oldName === newName) return { ok: true };
      const exists = await prisma.schoolSection.findFirst({ where: { schoolId, name: ciEquals(newName), NOT: { name: ciEquals(oldName) } } });
      if (exists) throw new Error("A section with this name already exists");

      await prisma.$transaction([
        prisma.schoolSection.updateMany({ where: { schoolId, name: oldName }, data: { name: newName } }),
        prisma.classLevel.updateMany({ where: { schoolId, section: oldName }, data: { section: newName } }),
        prisma.subject.updateMany({ where: { schoolId, section: oldName }, data: { section: newName } }),
        prisma.student.updateMany({ where: { schoolId, section: oldName }, data: { section: newName } }),
      ]);

      const teachers = await prisma.teacher.findMany({ where: { schoolId }, select: { id: true, sections: true } });
      for (const teacher of teachers) {
        const arr = sectionArray(teacher.sections);
        if (arr.some((s) => s.trim().toLowerCase() === oldName.trim().toLowerCase())) {
          await prisma.teacher.update({ where: { id: teacher.id }, data: { sections: arr.map((s) => (s.trim().toLowerCase() === oldName.trim().toLowerCase() ? newName : s)) } });
        }
      }
      const admins = await prisma.admin.findMany({ where: { schoolId }, select: { id: true, sections: true } });
      for (const admin of admins) {
        const arr = sectionArray(admin.sections);
        if (arr.some((s) => s.trim().toLowerCase() === oldName.trim().toLowerCase())) {
          await prisma.admin.update({ where: { id: admin.id }, data: { sections: arr.map((s) => (s.trim().toLowerCase() === oldName.trim().toLowerCase() ? newName : s)) } });
        }
      }
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "section.updated", entityType: "SchoolSection", meta: { from: oldName, to: newName } });
      return { ok: true };
    },

    // Delete a section, but only once it has no classes, subjects or students.
    removeSection: async (ctx) => {
      isOwnerOrAdmin(ctx);
      const schoolId = ctx.session.user.schoolId;
      const name = str(ctx.body.section)?.trim();
      if (!name) throw new Error("Section name is required");
      const [levels, subjects, students] = await Promise.all([
        prisma.classLevel.count({ where: { schoolId, section: name } }),
        prisma.subject.count({ where: { schoolId, section: name } }),
        prisma.student.count({ where: { schoolId, section: name } }),
      ]);
      if (levels + subjects + students > 0) {
        throw new Error(`This section still has ${levels} level(s), ${subjects} subject(s) and ${students} student(s). Remove them first.`);
      }
      await prisma.schoolSection.deleteMany({ where: { schoolId, name } });
      const teachers = await prisma.teacher.findMany({ where: { schoolId }, select: { id: true, sections: true } });
      for (const teacher of teachers) {
        const arr = sectionArray(teacher.sections).filter((s) => s !== name);
        await prisma.teacher.update({ where: { id: teacher.id }, data: { sections: arr } });
      }
      const admins = await prisma.admin.findMany({ where: { schoolId }, select: { id: true, sections: true } });
      for (const admin of admins) {
        const arr = sectionArray(admin.sections).filter((s) => s !== name);
        await prisma.admin.update({ where: { id: admin.id }, data: { sections: arr } });
      }
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "section.deleted", entityType: "SchoolSection", meta: { name } });
      return { ok: true };
    },

    // Assign one or more subjects (each optionally with a teacher) to a class
    assignSubject: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const raw = ctx.body.subjectIds ?? (ctx.body.subjectId ? [ctx.body.subjectId] : []);
      const subjectIds: string[] = [...new Set((Array.isArray(raw) ? raw.map((s: unknown) => str(s)) : [str(raw)]).filter((s): s is string => !!s))];
      if (subjectIds.length === 0 && ctx.body.replace !== true) throw new Error("subjectIds required");
      if (Array.isArray(ctx.body.classGroupIds) && ctx.body.classGroupIds.some((id) => id !== ctx.id)) {
        throw new Error("Assign subjects from the individual class card");
      }
      const targetClass = await prisma.classGroup.findFirst({
        where: { id: ctx.id, schoolId },
        include: { level: { select: { section: true } } },
      });
      if (!targetClass) throw new Error("Class not found");
      const classSection = targetClass.level.section;
      const admin = ctx.session.user.role === "ADMIN" ? ctx.session.user.admin : null;
      if (admin && !(await sectionsOfAdmin(admin.id, schoolId)).some((name) => name.trim().toLowerCase() === classSection.trim().toLowerCase())) {
        throw new Error("This class belongs to a school section outside your access");
      }
      const subjects = await prisma.subject.findMany({ where: { id: { in: subjectIds }, schoolId } });
      if (subjects.length !== subjectIds.length) throw new Error("One or more subjects not found");
      if (subjects.some((subject) => subject.section.trim().toLocaleLowerCase() !== classSection.trim().toLocaleLowerCase())) {
        throw new Error(`Only ${classSection.toLowerCase()} subjects can be assigned to these classes`);
      }
      // Per-subject teacher map (subjectId -> teacherId) with single-teacher fallback.
      const teachers = ctx.body.teachers && typeof ctx.body.teachers === "object" ? (ctx.body.teachers as Record<string, unknown>) : {};
      const singleTeacherId = str(ctx.body.teacherId);
      const assignments = await Promise.all(subjectIds.map(async (subjectId) => {
        const teacherId = str(teachers[subjectId]) ?? singleTeacherId;
        if (!teacherId) return { subjectId, teacher: null };
        const teacher = await prisma.teacher.findFirst({
          where: { schoolId, OR: [{ id: teacherId }, { userId: teacherId }], user: { status: "ACTIVE" } },
        });
        if (!teacher) throw new Error("The selected teacher is unavailable");
        const sections = await sectionsOfTeacher(teacher.id);
        if (!sections.some((name) => name.trim().toLowerCase() === classSection.trim().toLowerCase())) {
          throw new Error("Selected teacher is not assigned to this school section");
        }
        return { subjectId, teacher };
      }));
      const assigned = await prisma.$transaction(async (tx) => {
        const records = [];
        if (ctx.body.replace === true) {
          const removing = await tx.classSubject.findMany({ where: { schoolId, classGroupId: targetClass.id, subjectId: { notIn: subjectIds } }, include: { _count: true } });
          if (removing.some(row => Object.values(row._count).some(count => count > 0))) {
            throw new Error("A subject you unchecked already has academic records. Remove or reassign those records explicitly before unassigning it; no class assignments were changed.");
          }
          await tx.classSubject.deleteMany({ where: { schoolId, classGroupId: targetClass.id, subjectId: { notIn: subjectIds } } });
        }
        for (const { subjectId, teacher } of assignments) {
          if (teacher) {
            const profile = await tx.teacher.findUniqueOrThrow({ where: { id: teacher.id }, select: { subjectIds: true } });
            const current = (profile.subjectIds as string[] | null) ?? [];
            if (!current.includes(subjectId)) {
              await tx.teacher.update({ where: { id: teacher.id }, data: { subjectIds: [...current, subjectId] } });
            }
          }
          records.push(await tx.classSubject.upsert({
            where: { classGroupId_subjectId: { classGroupId: targetClass.id, subjectId } },
            update: { teacherId: teacher?.id ?? null },
            create: { schoolId, classGroupId: targetClass.id, subjectId, teacherId: teacher?.id ?? null, weeklyPeriods: Number(ctx.body.weeklyPeriods) || 4 },
          }));
        }
        return records;
      });
      for (const record of assigned) {
        await logAudit({ schoolId, userId: ctx.session.user.id, action: "classSubject.assigned", entityType: "ClassSubject", entityId: record.id, meta: { classGroupId: targetClass.id, subjectId: record.subjectId, teacherId: record.teacherId } });
      }
      return { count: assigned.length };
    },

    // Subjects (school-wide) create
    addSubject: async (ctx) => {
      can(ctx, "subjects:manage");
      const schoolId = ctx.session.user.schoolId;
      const name = str(ctx.body.name)?.trim();
      if (!name) throw new Error("name and section required");
      const section = await configuredSection(schoolId, ctx.body.section);
      const dup = await prisma.subject.findUnique({
        where: { schoolId_name_section: { schoolId, name, section } },
      });
      if (dup) throw new Error(`Subject "${name}" already exists for ${section.toLowerCase()}`);
      const subject = await prisma.subject.create({ data: { schoolId, name, code: str(ctx.body.code), section } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "subject.created", entityType: "Subject", entityId: subject.id });
      return subject;
    },

    // Level create
    addLevel: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const name = str(ctx.body.name)?.trim();
      if (!name) throw new Error("name and section required");
      const section = await configuredSection(schoolId, ctx.body.section);
      const existingLevels = await prisma.classLevel.findMany({ where: { schoolId }, select: { section: true, name: true } });
      const dup = existingLevels.some((level) => level.section.trim().toLocaleLowerCase() === section.toLocaleLowerCase() && level.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
      if (dup) throw new Error(`Level "${name}" already exists for ${section.toLowerCase()}`);
      // max(order)+1, not count()+1 — see addSection's identical fix above:
      // count() drifts from the true max once any level has ever been
      // deleted, producing duplicate order values that scatter every list
      // sorted by class order.
      const maxLevelOrder = await prisma.classLevel.aggregate({ where: { schoolId }, _max: { order: true } });
      const order = (maxLevelOrder._max.order ?? 0) + 1;
      const level = await prisma.classLevel.create({ data: { schoolId, name, section, order } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "level.created", entityType: "ClassLevel", entityId: level.id, meta: { name, section } });
      return level;
    },

    addSession: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const name = str(ctx.body.name);
      if (!name) throw new Error("name required");
      const dup = await prisma.academicSession.findUnique({
        where: { schoolId_name: { schoolId, name } },
      });
      if (dup) throw new Error(`Session "${name}" already exists`);
      const session = await prisma.academicSession.create({ data: { schoolId, name } });
      return session;
    },

    // ---- Subject edit/delete ------------------------------------------
    updateSubject: async (ctx) => {
      can(ctx, "subjects:manage");
      const schoolId = ctx.session.user.schoolId;
      const existing = await prisma.subject.findFirst({ where: { id: ctx.id, schoolId } });
      if (!existing) throw new Error("Subject not found");
      const data: Record<string, unknown> = {};
      if (str(ctx.body.name)) data.name = str(ctx.body.name);
      if (ctx.body.section !== undefined) data.section = await configuredSection(schoolId, ctx.body.section);
      if (ctx.body.code !== undefined) data.code = str(ctx.body.code) ?? null;
      const dup = await prisma.subject.findFirst({
        where: { schoolId, name: String(data.name ?? existing.name), section: String(data.section ?? existing.section), NOT: { id: ctx.id } },
      });
      if (dup) throw new Error(`Subject "${data.name}" already exists for that section`);
      const subject = await prisma.subject.update({ where: { id: ctx.id }, data });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "subject.updated", entityType: "Subject", entityId: ctx.id });
      return subject;
    },

    deleteSubject: async (ctx) => {
      can(ctx, "subjects:manage");
      const schoolId = ctx.session.user.schoolId;
      const existing = await prisma.subject.findFirst({ where: { id: ctx.id, schoolId } });
      if (!existing) throw new Error("Subject not found");
      const used = await prisma.classSubject.count({ where: { subjectId: ctx.id } });
      if (used > 0) throw new Error("This subject is assigned to classes — unassign it first");
      await prisma.subject.delete({ where: { id: ctx.id } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "subject.deleted", entityType: "Subject", entityId: ctx.id });
      return { ok: true };
    },

    // ---- Level edit/delete --------------------------------------------
    updateLevel: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const existing = await prisma.classLevel.findFirst({ where: { id: ctx.id, schoolId } });
      if (!existing) throw new Error("Level not found");
      const data: Record<string, unknown> = {};
      if (str(ctx.body.name)) data.name = str(ctx.body.name);
      if (ctx.body.section !== undefined) data.section = await configuredSection(schoolId, ctx.body.section);
      if (ctx.body.order !== undefined && ctx.body.order !== "") data.order = num(ctx.body.order);
      const siblingLevels = await prisma.classLevel.findMany({ where: { schoolId, NOT: { id: ctx.id } }, select: { id: true, name: true, section: true } });
      const targetName = String(data.name ?? existing.name).trim().toLocaleLowerCase();
      const targetSection = String(data.section ?? existing.section).trim().toLocaleLowerCase();
      const dup = siblingLevels.some((level) => level.name.trim().toLocaleLowerCase() === targetName && level.section.trim().toLocaleLowerCase() === targetSection);
      if (dup) throw new Error(`Level "${data.name}" already exists for that section`);
      const level = await prisma.classLevel.update({ where: { id: ctx.id }, data });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "level.updated", entityType: "ClassLevel", entityId: ctx.id });
      return level;
    },

    deleteLevel: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const existing = await prisma.classLevel.findFirst({ where: { id: ctx.id, schoolId } });
      if (!existing) throw new Error("Level not found");
      const classes = await prisma.classGroup.count({ where: { levelId: ctx.id } });
      if (classes > 0) throw new Error("This level still has classes — delete or move those classes first");
      await prisma.classLevel.delete({ where: { id: ctx.id } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "level.deleted", entityType: "ClassLevel", entityId: ctx.id });
      return { ok: true };
    },

    // ---- Session edit/delete ------------------------------------------
    updateSession: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const existing = await prisma.academicSession.findFirst({ where: { id: ctx.id, schoolId } });
      if (!existing) throw new Error("Session not found");
      const name = str(ctx.body.name);
      if (!name) throw new Error("name required");
      const dup = await prisma.academicSession.findFirst({ where: { schoolId, name, NOT: { id: ctx.id } } });
      if (dup) throw new Error(`Session "${name}" already exists`);
      const session = await prisma.academicSession.update({ where: { id: ctx.id }, data: { name } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "session.updated", entityType: "AcademicSession", entityId: ctx.id });
      return session;
    },

    deleteSession: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const existing = await prisma.academicSession.findFirst({ where: { id: ctx.id, schoolId } });
      if (!existing) throw new Error("Session not found");
      const classes = await prisma.classGroup.count({ where: { sessionId: ctx.id } });
      if (classes > 0) throw new Error("This session still has classes — delete those classes first");
      await prisma.academicSession.delete({ where: { id: ctx.id } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "session.deleted", entityType: "AcademicSession", entityId: ctx.id });
      return { ok: true };
    },

    // ---- Class group delete / subject unassign ------------------------
    deleteClass: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const cls = await prisma.classGroup.findFirst({ where: { id: ctx.id, schoolId } });
      if (!cls) throw new Error("Class not found");
      await prisma.classGroup.delete({ where: { id: ctx.id } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "class.deleted", entityType: "ClassGroup", entityId: ctx.id });
      return { ok: true };
    },

    unassignSubject: async (ctx) => {
      can(ctx, "classes:manage");
      const schoolId = ctx.session.user.schoolId;
      const subjectId = str(ctx.body.subjectId);
      if (!subjectId) throw new Error("subjectId required");
      const cs = await prisma.classSubject.findFirst({ where: { classGroupId: ctx.id, subjectId, schoolId }, include: { _count: true, classGroup: { select: { level: { select: { section: true } } } } } });
      if (!cs) throw new Error("Subject is not assigned to this class");
      if (ctx.session.user.role === "ADMIN" && ctx.session.user.admin && !(await sectionsOfAdmin(ctx.session.user.admin.id, schoolId)).includes(cs.classGroup.level.section)) throw new Error("This class is outside your school-section access");
      if (Object.values(cs._count).some(count => count > 0)) throw new Error("This subject has academic records. Reassign or remove those records explicitly before unassigning it.");
      await prisma.classSubject.delete({ where: { id: cs.id } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "classSubject.unassigned", entityType: "ClassSubject", entityId: cs.id });
      return { ok: true };
    },
  },
};
