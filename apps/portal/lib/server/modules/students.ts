import { currentRosterWhere } from "@/lib/student-roster";
import bcrypt from "bcryptjs";
import { prisma, signGateToken, schoolFeeLedgerFor } from "@duga/core/server";
import { blockText, hasPermission, normalizeSiteBlocks } from "@duga/core";
import type { Module } from ".";
import { nextAdmissionNumber } from "./admissionNumbers";
import { can, pick, str, num, bool, idArray, studentScope, feeInfoOf, feeDaysBetween, assertContactFree, resolveSection, schoolSections } from "../helpers";

const ID_CARD_THEME_KEY = "idCardTheme";

export type IdCardSize = "SMALL" | "STANDARD" | "LARGE";

export interface IdCardConfig {
  primary: string;
  accent: string;
  inkColor: string;
  mutedColor: string;
  showBackground: boolean;
  size: IdCardSize;
  showLogo: boolean;
  showClassSection: boolean;
  showAdmissionNumber: boolean;
  showDateOfBirth: boolean;
  showGender: boolean;
  showQrCode: boolean;
}

const DEFAULT_ID_CARD_CONFIG: IdCardConfig = {
  primary: "#1e3a5f",
  accent: "#c8a448",
  inkColor: "#111827",
  mutedColor: "#6b7280",
  showBackground: true,
  size: "STANDARD",
  showLogo: true,
  showClassSection: false,
  showAdmissionNumber: true,
  showDateOfBirth: false,
  showGender: false,
  showQrCode: true,
};

// Reads from a plain schoolId+key setting row and merges over the defaults,
// so adding a new config field here never requires a migration for schools
// that saved a config before that field existed.
async function readIdCardTheme(schoolId: string): Promise<IdCardConfig> {
  const row = await prisma.schoolSetting.findUnique({ where: { schoolId_key: { schoolId, key: ID_CARD_THEME_KEY } } });
  if (!row || !row.value || typeof row.value !== "object") return DEFAULT_ID_CARD_CONFIG;
  return { ...DEFAULT_ID_CARD_CONFIG, ...(row.value as object) } as IdCardConfig;
}

// Create or update the primary linked parent for a student. If an email is
// given that matches the current parent, only name/phone are updated; otherwise
// a new (or existing) parent account is linked and made primary.
// Returns the temp password actually used when a new parent account was
// created (or an existing one's password was reset) — undefined when
// neither happened (an existing account was just relinked/updated), so the
// caller can surface it to the admin/bursar for out-of-band handoff.
async function upsertParent(
  schoolId: string,
  studentId: string,
  opts: { email?: string; name?: string; phone?: string },
): Promise<string | undefined> {
  const email = opts.email ? opts.email.toLowerCase() : undefined;
  const requestedPhone = opts.phone?.trim();
  const current = await prisma.studentParent.findFirst({
    where: { studentId },
    orderBy: { isPrimary: "desc" },
    include: { parent: { include: { user: true } } },
  });

  const currentUser = current?.parent.user;
  const phone = requestedPhone || currentUser?.phone?.trim();
  if (!phone) throw new Error("A parent phone number is required to create or reset parent login access");
  let parentUser = email ? await prisma.user.findUnique({ where: { schoolId_email: { schoolId, email } } }) : null;
  parentUser ??= await prisma.user.findFirst({ where: { schoolId, role: "PARENT", phone } });
  if (!parentUser && currentUser && (!email || currentUser.email?.toLowerCase() === email) && currentUser.phone?.trim() === phone) {
    parentUser = currentUser;
  }
  const nameParts = opts.name?.trim().split(/\s+/).filter(Boolean) ?? [];
  const usedTempPassword = phone;
  if (!parentUser) {
    parentUser = await prisma.user.create({
      data: {
        schoolId,
        role: "PARENT",
        email: email ?? null,
        passwordHash: await bcrypt.hash(phone, 12),
        firstName: nameParts[0] ?? "Parent",
        lastName: nameParts.slice(1).join(" ") || "Guardian",
        phone,
        mustChangePassword: true,
        initialPasswordEnabled: true,
        passwordChangedAt: new Date(),
      },
    });
    await prisma.parent.create({ data: { userId: parentUser.id, schoolId } });
  } else {
    await prisma.user.update({
      where: { id: parentUser.id },
      data: {
        ...(email ? { email } : {}), phone,
        ...(nameParts.length ? { firstName: nameParts[0], lastName: nameParts.slice(1).join(" ") || "Guardian" } : {}),
        passwordHash: await bcrypt.hash(phone, 12), mustChangePassword: true, initialPasswordEnabled: true, passwordChangedAt: new Date(),
      },
    });
  }
  const parentProfile = await prisma.parent.findUnique({ where: { userId: parentUser.id } });
  if (parentProfile) {
    await prisma.studentParent.updateMany({ where: { studentId }, data: { isPrimary: false } });
    await prisma.studentParent.upsert({
      where: { parentId_studentId: { parentId: parentProfile.id, studentId } },
      update: { isPrimary: true, relation: "GUARDIAN" },
      create: { parentId: parentProfile.id, studentId, schoolId, relation: "GUARDIAN", isPrimary: true },
    });
  }
  return usedTempPassword;
}
import { logAudit } from "@duga/core/server";

export const studentsModule: Module = {
  async list(ctx) {
    can(ctx, "students:view");
    const schoolId = ctx.session.user.schoolId;
    const level = ctx.query.get("level");
    const search = ctx.query.get("search");
    // A withdrawn student keeps their record (and their last classGroupId,
    // so reinstating puts them straight back) but must never appear in the
    // normal class rosters again — they only show up via ?archived=true,
    // the Students Archive page.
    const archived = ctx.query.get("archived") === "true";
    const section = await resolveSection(ctx);
    const students = await prisma.student.findMany({
      where: {
        ...currentRosterWhere(schoolId, section),
        ...(archived ? { status: "WITHDRAWN" as const } : {}),
        ...(level ? { classGroup: { levelId: level } } : {}),
        ...(search
          ? {
              OR: [
                { user: { firstName: { contains: search } } },
                { user: { lastName: { contains: search } } },
                { admissionNumber: { contains: search } },
              ],
            }
          : {}),
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, status: true } },
        classGroup: { include: { level: true, session: { select: { name: true } } } },
        parentLinks: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], include: { parent: { include: { user: { select: { firstName: true, lastName: true, email: true, phone: true } } } } } },
      },
      orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
    });

    // Real ₦ owing/partial status and scholarship flag, alongside the
    // time-window fee badge already computed by feeInfoOf — a bursar looking
    // at this list otherwise only sees "expires in N days", never what's
    // actually still owed or whether a child is on scholarship.
    const studentIds = students.map((s) => s.id);
    const [overrides, invoices, schoolFeeLedger] = await Promise.all([
      prisma.feeOverride.findMany({
        where: { schoolId, studentId: { in: studentIds }, isActive: true, reason: "SCHOLARSHIP" },
        select: { id: true, studentId: true },
      }),
      // Invoices/payments here are ONLY ever the supplementary "other fees"
      // ledger (PTA levy, excursions, etc.) — the core school fee owed/paid
      // is schoolFeeLedger below, sourced from "Set school fees" plus any
      // standalone (non-invoice) payment, never from an Invoice.
      prisma.invoice.findMany({
        where: { schoolId, studentId: { in: studentIds }, status: { in: ["UNPAID", "PARTIAL"] } },
        select: { studentId: true, totalAmount: true, paidAmount: true, balance: true },
      }),
      schoolFeeLedgerFor(schoolId, students),
    ]);
    const scholarshipOverrideByStudent = new Map(overrides.map((o) => [o.studentId, o.id]));
    const balanceByStudent = new Map<string, { totalAmount: number; paidAmount: number; balance: number }>();
    for (const inv of invoices) {
      const agg = balanceByStudent.get(inv.studentId) ?? { totalAmount: 0, paidAmount: 0, balance: 0 };
      agg.totalAmount += Number(inv.totalAmount);
      agg.paidAmount += Number(inv.paidAmount);
      agg.balance += Number(inv.balance);
      balanceByStudent.set(inv.studentId, agg);
    }

    return {
      items: students.map((s) => ({
        ...s,
        fee: feeInfoOf(s),
        schoolFee: schoolFeeLedger.get(s.id) ?? null,
        scholarshipOverrideId: scholarshipOverrideByStudent.get(s.id) ?? null,
        balance: balanceByStudent.get(s.id) ?? null,
      })),
      total: students.length,
      role: ctx.session.user.role,
      canManage: hasPermission(ctx.session.user.role, "students:manage"),
      // Bursar can set/edit fees (fees:manage) without the broader ability to
      // edit/promote/remove student records (students:manage) — a separate
      // flag so the UI can show just the "Set fee" action for them.
      canSetFee: hasPermission(ctx.session.user.role, "fees:manage"),
    };
  },

  async get(ctx) {
    can(ctx, "students:view");
    const role = ctx.session.user.role;
    const student = await prisma.student.findFirst({
      where: {
        id: ctx.id,
        schoolId: ctx.session.user.schoolId,
        // Parents can only view their own children's profiles. studentScope
        // filters on `studentId`, which the Student model itself doesn't
        // have — here the linked ids must constrain the record's own `id`.
        ...(role === "PARENT" ? { AND: [{ id: { in: (await studentScope(ctx)).studentId?.in ?? [] } }] } : {}),
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, status: true, mustChangePassword: true } },
        classGroup: { include: { level: true, session: true } },
        parentLinks: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], include: { parent: { include: { user: { select: { firstName: true, lastName: true, email: true, phone: true } } } } } },
        invoices: { include: { payments: true } },
        hostelAllocations: { include: { hostel: true, room: true, bed: true } },
        transportAssignments: { include: { route: true, stop: true } },
        feeOverrides: true,
        reportCards: { include: { term: true } },
      },
    });
    if (!student) throw new Error("Student not found");
    const schoolFeeLedger = await schoolFeeLedgerFor(ctx.session.user.schoolId, [student]);
    return { ...student, fee: feeInfoOf(student), schoolFee: schoolFeeLedger.get(student.id) ?? null };
  },

  // Enroll a new student (creates user account).
  async create(ctx) {
    can(ctx, "students:manage");
    const schoolId = ctx.session.user.schoolId;
    const b = ctx.body;
    const firstName = str(b.firstName);
    const lastName = str(b.lastName);
    const email = str(b.email);
    const phone = str(b.phone);
    const classGroupId = str(b.classGroupId);
    const gender = str(b.gender) as "MALE" | "FEMALE" | undefined;
    const dateOfBirth = str(b.dateOfBirth) ? new Date(String(b.dateOfBirth)) : undefined;
    const isBoarding = bool(b.isBoarding) ?? false;
    const feeAmount = num(b.feeAmount) ?? 0;
    const feeStartDate = str(b.feeStartDate) ? new Date(String(b.feeStartDate)) : null;
    const feeEndDate = str(b.feeEndDate) ? new Date(String(b.feeEndDate)) : null;
    const feesDueDate = str(b.feesDueDate) ? new Date(String(b.feesDueDate)) : null;
    if (feeEndDate && feeStartDate && feeEndDate <= feeStartDate) throw new Error("Fee end date must be after the start date");
    const feeDays = feeDaysBetween(feeStartDate, feeEndDate);

    if (!firstName || !lastName || !classGroupId) throw new Error("firstName, lastName and classGroupId are required");

    const classGroup = await prisma.classGroup.findFirst({ where: { id: classGroupId, schoolId }, include: { level: true } });
    if (!classGroup) throw new Error("Class not found");

    const admissionNumber = str(b.admissionNumber) ?? await nextAdmissionNumber(schoolId, classGroup.level.section);

    const studentTempPassword = admissionNumber;
    const passwordHash = await bcrypt.hash(studentTempPassword, 12);

    // This config is a price and duration, not a payment. Access begins only
    // when a successful payment is recorded.
    const feePaidThrough = null;

    // One transaction: if the admission number collides or anything else
    // fails partway through, the user account must not be left behind as an
    // orphan with no Student profile — that ghost account would still show
    // up everywhere a STUDENT-role user is listed (e.g. the messaging
    // contact picker's "Unassigned" bucket) despite never being a real,
    // usable student record.
    const { user, student } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          schoolId,
          role: "STUDENT",
          email: email ?? null,
          phone,
          passwordHash,
          firstName,
          lastName,
          mustChangePassword: true,
          initialPasswordEnabled: true,
        },
      });

      const student = await tx.student.create({
        data: {
          userId: user.id,
          schoolId,
          admissionNumber,
          section: classGroup.level.section,
          gender,
          dateOfBirth,
          isBoarding,
          currentClassGroupId: classGroup.id,
          photoUrl: str(b.photoUrl) ?? null,
          feeAmount,
          feeDays,
          feeStartDate,
          feeEndDate,
          feesDueDate,
          feePaidThrough,
        },
      });

      await tx.placementHistory.create({
        data: { schoolId, studentId: student.id, toClassGroupId: classGroup.id, changedBy: ctx.session.user.id },
      });

      return { user, student };
    });

    let parentTempPassword: string | undefined;
    if (b.parentEmail || b.parentName || b.parentPhone) {
      parentTempPassword = await upsertParent(schoolId, student.id, {
        email: str(b.parentEmail),
        name: str(b.parentName),
        phone: b.parentPhone ? str(b.parentPhone) : undefined,
      });
    }

    await logAudit({
      schoolId,
      userId: ctx.session.user.id,
      action: "student.created",
      entityType: "Student",
      entityId: student.id,
      meta: { admissionNumber },
    });

    return { id: student.id, admissionNumber, tempEmail: user.email, tempPassword: studentTempPassword, parentTempPassword };
  },

  async update(ctx) {
    can(ctx, "students:manage");
    const schoolId = ctx.session.user.schoolId;
    const data = pick(ctx.body, ["gender", "dateOfBirth", "isBoarding", "status", "currentClassGroupId", "photoUrl", "admissionNumber", "feeAmount", "feeDays"]);
    // Empty sentinel values must never reach Prisma (empty FK / date / photo).
    if (data.currentClassGroupId === "" || data.currentClassGroupId === undefined) delete data.currentClassGroupId;
    if (data.photoUrl === "") data.photoUrl = null;
    if (data.dateOfBirth) data.dateOfBirth = new Date(String(data.dateOfBirth));
    else if (data.dateOfBirth === "") delete data.dateOfBirth;
    if (data.gender !== undefined) data.gender = str(data.gender) ?? null;
    if (data.isBoarding !== undefined) data.isBoarding = bool(ctx.body.isBoarding);
    if (data.feeAmount !== undefined) data.feeAmount = num(ctx.body.feeAmount) ?? 0;
    if (data.feeDays !== undefined) data.feeDays = Math.max(0, num(ctx.body.feeDays) ?? 0);
    // Must exist in the caller's school.
    const existing = await prisma.student.findFirst({ where: { id: ctx.id, schoolId }, include: { user: true } });
    if (!existing) throw new Error("Student not found");
    // The destination class group must belong to the caller's school.
    if (data.currentClassGroupId) {
      const cg = await prisma.classGroup.findFirst({ where: { id: String(data.currentClassGroupId), schoolId }, include: { level: { select: { section: true } } } });
      if (!cg) throw new Error("Class not found");
      data.section = cg.level.section;
    }
    // Changing the plan must not silently grant free access. A later payment
    // calculates and grants the appropriate number of days.
    if (data.feeAmount !== undefined || data.feeDays !== undefined) {
      const feeDays = (data.feeDays as number) ?? existing.feeDays;
      const feeAmount = (data.feeAmount as number) ?? Number(existing.feeAmount);
      if (feeAmount <= 0 || feeDays <= 0) data.feePaidThrough = null;
    }
    const student = await prisma.student.update({ where: { id: ctx.id }, data });

    // Editable user-level details (name, contact). A no-email account stays
    // email-free — never fabricate a placeholder address.
    const userData: Record<string, unknown> = {};
    if (typeof ctx.body.firstName === "string" && ctx.body.firstName) userData.firstName = String(ctx.body.firstName);
    if (typeof ctx.body.lastName === "string" && ctx.body.lastName) userData.lastName = String(ctx.body.lastName);
    if (typeof ctx.body.email === "string") userData.email = ctx.body.email ? String(ctx.body.email).toLowerCase() : null;
    if (typeof ctx.body.phone === "string") userData.phone = ctx.body.phone ? String(ctx.body.phone) : null;
    if (Object.keys(userData).length) {
      await assertContactFree(schoolId, existing.user.id, userData.email as string | null | undefined, userData.phone as string | null | undefined);
      await prisma.user.update({ where: { id: existing.userId }, data: userData });
    }

    // Parent contact — create or update the primary linked parent.
    const parentEmail = typeof ctx.body.parentEmail === "string" ? ctx.body.parentEmail : undefined;
    const parentName = typeof ctx.body.parentName === "string" ? ctx.body.parentName : undefined;
    const parentPhone = typeof ctx.body.parentPhone === "string" ? ctx.body.parentPhone : undefined;
    let parentTempPassword: string | undefined;
    if (parentEmail || parentName || parentPhone) {
      parentTempPassword = await upsertParent(schoolId, existing.id, {
        email: parentEmail,
        name: parentName,
        phone: parentPhone,
      });
    }

    await logAudit({ schoolId, userId: ctx.session.user.id, action: "student.updated", entityType: "Student", entityId: ctx.id, meta: data });
    const updated = await prisma.student.findFirst({
      where: { id: ctx.id, schoolId },
      include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, status: true } }, classGroup: { include: { level: true } } },
    });
    return { ...(updated ?? student), fee: feeInfoOf(updated ?? student), parentTempPassword };
  },

  // Soft delete: deactivate the account so the student can no longer sign in,
  // and mark the student withdrawn. Records (invoices, results, attendance)
  // are preserved for history.
  async remove(ctx) {
    can(ctx, "students:manage");
    const schoolId = ctx.session.user.schoolId;
    const student = await prisma.student.findFirst({ where: { id: ctx.id, schoolId }, include: { user: true } });
    if (!student) throw new Error("Student not found");
    await prisma.user.update({ where: { id: student.userId }, data: { status: "DEACTIVATED" } });
    await prisma.student.update({ where: { id: ctx.id }, data: { status: "WITHDRAWN" } });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "student.deleted", entityType: "Student", entityId: ctx.id });
    return { ok: true };
  },

  // Promote / change class
  actions: {
    // Temporary owner-only batch path for importing a school roster from the
    // Students page. It reuses the normal enrolment flow and does not alter the
    // database schema; remove this action once the one-off import is complete.
    bulkImport: async (ctx) => {
      if (ctx.session.user.role !== "OWNER") {
        throw Object.assign(new Error("Only the owner can import a student roster"), { status: 403 });
      }
      const rows = Array.isArray(ctx.body.students) ? ctx.body.students : [];
      if (rows.length === 0 || rows.length > 150) throw new Error("Upload between 1 and 150 students at a time");

      const results: Array<{ row: number; status: "created" | "skipped" | "photo-updated" | "parent-updated" | "error"; name: string; admissionNumber?: string; tempPassword?: string; message?: string }> = [];
      for (let index = 0; index < rows.length; index++) {
        const row = rows[index] as Record<string, unknown>;
        const firstName = str(row.firstName);
        const lastName = str(row.lastName);
        const name = [lastName, firstName].filter(Boolean).join(", ");
        try {
          const classGroupId = str(row.classGroupId);
          if (!firstName || !lastName || !classGroupId) throw new Error("First name, surname and class are required");
          const duplicate = await prisma.student.findFirst({
            where: {
              schoolId: ctx.session.user.schoolId,
              currentClassGroupId: classGroupId,
              status: "ACTIVE",
              user: {
                firstName: { equals: firstName, mode: "insensitive" },
                lastName: { equals: lastName, mode: "insensitive" },
              },
            },
            select: { id: true, admissionNumber: true, photoUrl: true },
          });
          if (duplicate) {
            const photoUrl = str(row.photoUrl);
            if (row.photoOnly === true && !photoUrl) throw new Error("Photo file is required for a photo-only row");
            const parentName = str(row.parentName);
            const parentPhone = str(row.parentPhone);
            const parentEmail = str(row.parentEmail);
            const hasParentContact = !!(parentName || parentPhone || parentEmail);
            const parentOnly = row.parentOnly === true;
            if (parentOnly && !hasParentContact) throw new Error("Parent contact is required for a parent-only row");
            const photoAdded = !!(photoUrl && !duplicate.photoUrl);
            if (photoUrl && !duplicate.photoUrl) {
              await prisma.student.update({ where: { id: duplicate.id }, data: { photoUrl } });
            }
            if (hasParentContact) {
              await upsertParent(ctx.session.user.schoolId, duplicate.id, {
                name: parentName,
                phone: parentPhone,
                email: parentEmail,
              });
            }
            if (hasParentContact) {
              results.push({
                row: index + 1,
                status: "parent-updated",
                name,
                admissionNumber: duplicate.admissionNumber,
                message: photoAdded ? "Parent contact linked and student photo added" : "Parent contact linked to existing student",
              });
              continue;
            }
            if (photoAdded) {
              results.push({ row: index + 1, status: "photo-updated", name, admissionNumber: duplicate.admissionNumber, message: "Existing student photo added" });
              continue;
            }
            results.push({ row: index + 1, status: "skipped", name, admissionNumber: duplicate.admissionNumber, message: "Already enrolled in this class" });
            continue;
          }
          if (row.parentOnly === true) throw new Error("No existing student matched this name and class; no student was created");
          if (row.photoOnly === true) throw new Error("No existing student matched this name and class");
          const created = await studentsModule.create!({ ...ctx, body: row });
          const account = created as { admissionNumber: string; tempPassword: string };
          results.push({ row: index + 1, status: "created", name, admissionNumber: account.admissionNumber, tempPassword: account.tempPassword });
        } catch (error) {
          results.push({ row: index + 1, status: "error", name, message: error instanceof Error ? error.message : "Could not enroll this student" });
        }
      }
      await logAudit({ schoolId: ctx.session.user.schoolId, userId: ctx.session.user.id, action: "student.bulkImport", entityType: "Student", entityId: ctx.session.user.schoolId, meta: { total: rows.length, created: results.filter((r) => r.status === "created").length, skipped: results.filter((r) => r.status === "skipped").length, errors: results.filter((r) => r.status === "error").length } });
      return { results };
    },

    // Reverses `remove` — reactivates the account and restores ACTIVE
    // status. Their classGroupId was never cleared on withdrawal, so this
    // puts them straight back into the class they were in when withdrawn.
    reinstate: async (ctx) => {
      can(ctx, "students:manage");
      const schoolId = ctx.session.user.schoolId;
      const student = await prisma.student.findFirst({ where: { id: ctx.id, schoolId, status: "WITHDRAWN" } });
      if (!student) throw new Error("Withdrawn student not found");
      await prisma.user.update({ where: { id: student.userId }, data: { status: "ACTIVE" } });
      await prisma.student.update({ where: { id: ctx.id }, data: { status: "ACTIVE" } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "student.reinstated", entityType: "Student", entityId: ctx.id });
      return { ok: true };
    },
    permanentDelete: async (ctx) => {
      can(ctx, "students:manage");
      const schoolId = ctx.session.user.schoolId;
      const student = await prisma.student.findFirst({ where: { id: ctx.id, schoolId, status: "WITHDRAWN" }, select: { id: true, userId: true } });
      if (!student) throw new Error("Only a withdrawn student can be permanently deleted from the archive");
      await prisma.$transaction(async (tx) => {
        await tx.student.delete({ where: { id: student.id } });
        await tx.user.delete({ where: { id: student.userId } });
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "student.permanentlyDeleted", entityType: "Student", entityId: student.id });
      return { ok: true };
    },
    // Configure a student's fee plan. Payments, not configuration, reopen
    // access. Bursars hold fees:manage and need to set fees day-to-day —
    // students:manage is deliberately withheld from them (no add/edit/
    // delete student records), so this checks fees:manage instead of
    // piggybacking on the general student-management permission.
    setFee: async (ctx) => {
      can(ctx, "fees:manage");
      const schoolId = ctx.session.user.schoolId;
      const feeAmount = num(ctx.body.feeAmount) ?? 0;
      const feeStartDate = str(ctx.body.feeStartDate) ? new Date(String(ctx.body.feeStartDate)) : null;
      const feeEndDate = str(ctx.body.feeEndDate) ? new Date(String(ctx.body.feeEndDate)) : null;
      const feesDueDate = str(ctx.body.feesDueDate) ? new Date(String(ctx.body.feesDueDate)) : null;
      // A fee amount with no date window is a broken, half-set record — it
      // silently vanished from every dashboard/summary total that
      // (reasonably) expects a real period to compute against. Require both
      // whenever an amount is actually being set.
      if (feeAmount > 0 && (!feeStartDate || !feeEndDate)) throw new Error("A start and end date are required when setting a fee amount");
      if (feeEndDate && feeStartDate && feeEndDate <= feeStartDate) throw new Error("Fee end date must be after the start date");
      if (feesDueDate && feeEndDate && feesDueDate > feeEndDate) throw new Error("Fees-due date must not be after the fee period's end date");
      if (feesDueDate && feeStartDate && feesDueDate < feeStartDate) throw new Error("Fees-due date must not be before the fee period's start date");
      const feeDays = feeDaysBetween(feeStartDate, feeEndDate);
      const student = await prisma.student.findFirst({ where: { id: ctx.id, schoolId } });
      if (!student) throw new Error("Student not found");
      const updated = await prisma.student.update({
        where: { id: ctx.id },
        data: { feeAmount, feeDays, feeStartDate, feeEndDate, feesDueDate, ...(feeAmount <= 0 || feeDays <= 0 ? { feePaidThrough: null } : {}) },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "student.fee.set", entityType: "Student", entityId: ctx.id, meta: { feeAmount, feeDays, feeStartDate, feeEndDate, feesDueDate } });
      const schoolFeeLedger = await schoolFeeLedgerFor(schoolId, [updated]);
      return { ...updated, fee: feeInfoOf(updated), schoolFee: schoolFeeLedger.get(updated.id) ?? null };
    },
    // Manual, admin-only override — independent of the automatic "Owing"
    // fee badge shown alongside it. Blocks teachers from entering/saving
    // this student's scores anywhere in the results entry grid until an
    // admin clears it; see saveScores/entrySheet in results.ts.
    setScoreEntryBlock: async (ctx) => {
      can(ctx, "students:manage");
      const schoolId = ctx.session.user.schoolId;
      const blocked = bool(ctx.body.blocked);
      const reason = str(ctx.body.reason);
      const student = await prisma.student.findFirst({ where: { id: ctx.id, schoolId } });
      if (!student) throw new Error("Student not found");
      const updated = await prisma.student.update({
        where: { id: ctx.id },
        data: { scoreEntryBlocked: blocked, scoreEntryBlockedReason: blocked ? (reason ?? null) : null },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: blocked ? "student.scoreEntry.blocked" : "student.scoreEntry.unblocked", entityType: "Student", entityId: ctx.id, meta: { reason } });
      return { ...updated, fee: feeInfoOf(updated) };
    },
    promote: async (ctx) => {
      can(ctx, "students:promote");
      const schoolId = ctx.session.user.schoolId;
      const classGroupId = str(ctx.body.classGroupId);
      const reason = str(ctx.body.reason);
      if (!classGroupId) throw new Error("classGroupId required");
      const student = await prisma.student.findFirst({ where: { id: ctx.id, schoolId } });
      if (!student) throw new Error("Student not found");
      const cg = await prisma.classGroup.findFirst({ where: { id: classGroupId, schoolId }, include: { level: { select: { section: true } } } });
      if (!cg) throw new Error("Class not found");
      await prisma.$transaction(async tx => {
      await tx.student.update({ where: { id: ctx.id }, data: { currentClassGroupId: classGroupId, section: cg.level.section } });
      await tx.placementHistory.create({
        data: {
          schoolId,
          studentId: ctx.id!,
          fromClassGroupId: student.currentClassGroupId,
          toClassGroupId: classGroupId,
          changedBy: ctx.session.user.id,
          reason,
        },
      });
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "student.promoted", entityType: "Student", entityId: ctx.id, meta: { classGroupId } });
      return { ok: true };
    },

    // Set a new temporary password for a student's own login — mirrors
    // staff's setTempPassword. Existed for staff but was missing here, even
    // though a student's account can just as easily need a password reset.
    setTempPassword: async (ctx) => {
      can(ctx, "students:manage");
      const schoolId = ctx.session.user.schoolId;
      const student = await prisma.student.findFirst({ where: { id: ctx.id, schoolId }, select: { userId: true, admissionNumber: true } });
      if (!student) throw new Error("Student not found");
      await prisma.user.update({
        where: { id: student.userId },
        data: { passwordHash: await bcrypt.hash(student.admissionNumber, 12), mustChangePassword: true, initialPasswordEnabled: true, passwordChangedAt: new Date() },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "student.tempPasswordSet", entityType: "Student", entityId: ctx.id });
      return { ok: true, tempPassword: student.admissionNumber };
    },

    // Printable ID card data for one class (or an explicit list of students):
    // each student's details plus a freshly-signed gate QR token, the
    // school's own branding, and its saved card theme — the client renders
    // these into an actual printable-size PDF. Admin function, not a
    // self-service gate-staff tool.
    idCards: async (ctx) => {
      can(ctx, "students:manage");
      const schoolId = ctx.session.user.schoolId;
      const classGroupId = str(ctx.body.classGroupId);
      const requestedSection = str(ctx.body.section);
      const studentIds = idArray(ctx.body.studentIds);
      if (requestedSection && ctx.session.user.role !== "OWNER") {
        const err = new Error("Only the owner can download all ID cards for a school section") as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      if (!classGroupId && !requestedSection && studentIds.length === 0) throw new Error("Choose a class, section, or specific students");
      let sectionName: string | undefined;
      if (requestedSection) {
        const configuredSections = await schoolSections(schoolId);
        sectionName = configuredSections.find((name) => name.trim().toLocaleLowerCase() === requestedSection.trim().toLocaleLowerCase());
        if (!sectionName) throw new Error("Choose a valid school section");
      }
      const students = await prisma.student.findMany({
        where: {
          schoolId,
          status: "ACTIVE",
          ...(classGroupId ? { currentClassGroupId: classGroupId } : sectionName ? {
            OR: [
              { section: { equals: sectionName, mode: "insensitive" } },
              { classGroup: { level: { section: { equals: sectionName, mode: "insensitive" } } } },
            ],
          } : { id: { in: studentIds } }),
        },
        include: { user: { select: { firstName: true, lastName: true } }, classGroup: { include: { level: true } } },
        orderBy: sectionName
          ? [{ classGroup: { level: { name: "asc" } } }, { classGroup: { name: "asc" } }, { user: { lastName: "asc" } }, { user: { firstName: "asc" } }]
          : [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
      });
      if (students.length === 0) throw new Error("No active students found");
      const [school, theme, sectionLogosSetting, siteContentSetting] = await Promise.all([
        prisma.school.findUnique({ where: { id: schoolId }, select: { name: true, shortName: true, address: true, phone: true, logoUrl: true } }),
        readIdCardTheme(schoolId),
        prisma.schoolSetting.findUnique({ where: { schoolId_key: { schoolId, key: "sectionLogos" } }, select: { value: true } }),
        prisma.schoolSetting.findUnique({ where: { schoolId_key: { schoolId, key: "siteContent" } }, select: { value: true } }),
      ]);
      const savedSectionLogos = sectionLogosSetting?.value && typeof sectionLogosSetting.value === "object"
        ? sectionLogosSetting.value as { PRIMARY?: string | null; SECONDARY?: string | null }
        : {};
      const savedSite = siteContentSetting?.value && typeof siteContentSetting.value === "object"
        ? (siteContentSetting.value as { site?: unknown }).site
        : null;
      const site = normalizeSiteBlocks(savedSite);
      const sectionLogos = {
        PRIMARY: savedSectionLogos.PRIMARY || blockText(site.PRIMARY?.site?.identity, "logo") || school?.logoUrl,
        SECONDARY: savedSectionLogos.SECONDARY || blockText(site.SECONDARY?.site?.identity, "logo") || school?.logoUrl,
      };
      const sectionIdentity = {
        PRIMARY: {
          name: blockText(site.PRIMARY?.site?.identity, "name") || "Prime Rose Academy",
          shortName: blockText(site.PRIMARY?.site?.identity, "shortName") || "Prime Rose",
        },
        SECONDARY: {
          name: blockText(site.SECONDARY?.site?.identity, "name") || "Unicorn Cosmopolitan College",
          shortName: blockText(site.SECONDARY?.site?.identity, "shortName") || "Unicorn Cosmopolitan",
        },
      };
      const cards = await Promise.all(
        students.map(async (s) => ({
          studentId: s.id,
          firstName: s.user.firstName,
          lastName: s.user.lastName,
          admissionNumber: s.admissionNumber,
          className: s.classGroup ? `${s.classGroup.level.name} ${s.classGroup.name}` : null,
          section: s.classGroup?.level.section ?? s.section,
          dateOfBirth: s.dateOfBirth,
          gender: s.gender,
          photoUrl: s.photoUrl,
          code: await signGateToken(s.id, schoolId),
        })),
      );
      return { school: school ? { ...school, sectionLogos, sectionIdentity } : null, cards, theme };
    },

    idCardTheme: async (ctx) => {
      can(ctx, "students:manage");
      return readIdCardTheme(ctx.session.user.schoolId);
    },

    saveIdCardTheme: async (ctx) => {
      can(ctx, "students:manage");
      const schoolId = ctx.session.user.schoolId;
      const current = await readIdCardTheme(schoolId);
      const hex = /^#[0-9a-fA-F]{6}$/;
      const b = ctx.body;
      const color = (v: unknown, fallback: string) => (typeof v === "string" && hex.test(v) ? v : fallback);
      const flag = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
      const size: IdCardSize = b.size === "SMALL" || b.size === "LARGE" || b.size === "STANDARD" ? b.size : current.size;
      const theme: IdCardConfig = {
        primary: color(b.primary, current.primary),
        accent: color(b.accent, current.accent),
        inkColor: color(b.inkColor, current.inkColor),
        mutedColor: color(b.mutedColor, current.mutedColor),
        showBackground: flag(b.showBackground, current.showBackground),
        size,
        showLogo: flag(b.showLogo, current.showLogo),
        showClassSection: flag(b.showClassSection, current.showClassSection),
        showAdmissionNumber: flag(b.showAdmissionNumber, current.showAdmissionNumber),
        showDateOfBirth: flag(b.showDateOfBirth, current.showDateOfBirth),
        showGender: flag(b.showGender, current.showGender),
        showQrCode: flag(b.showQrCode, current.showQrCode),
      };
      await prisma.schoolSetting.upsert({
        where: { schoolId_key: { schoolId, key: ID_CARD_THEME_KEY } },
        update: { value: theme as never },
        create: { schoolId, key: ID_CARD_THEME_KEY, value: theme as never },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "students.idCardThemeUpdated", entityType: "School", entityId: schoolId, meta: theme as unknown as Record<string, unknown> });
      return theme;
    },
  },
};
