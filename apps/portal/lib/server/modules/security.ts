import { prisma } from "@duga/core/server";
import { logAudit, dispatchNotification, verifyGateToken, signGateToken } from "@duga/core/server";
import { after } from "next/server";
import type { Module } from ".";
import { can, str, isOwnerOrAdmin } from "../helpers";
import { ciEquals } from "../dbFilters";

function todayUTC(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// In-app + push — gate events fire up to twice per student per day (arrival
// + departure), which for a school this size can exceed any email/SMS free
// tier's daily-volume or hourly-rate cap well before the school day is even
// over, and even within a free tier's limits, an inbox isn't a real-time
// channel. Push (Firebase Cloud Messaging) has no such ceiling and delivers
// instantly, so it's the reliable channel for this specific, high-volume,
// time-sensitive event type — in-app stays alongside it for the bell-icon
// history, and as a fallback for a parent who hasn't installed the app yet.
function notifyParents(schoolId: string, studentId: string, title: string, body: string) {
  // Don't keep the gate camera locked while Firebase retries an alert. Next's
  // after() keeps this delivery alive after the scan response has returned.
  after(async () => {
    const links = await prisma.studentParent.findMany({ where: { studentId }, select: { parent: { select: { userId: true } } } });
    const userIds = [...new Set(links.map((link) => link.parent.userId))];
    await Promise.all(userIds.map((userId) =>
      dispatchNotification({ schoolId, userId, type: "gate", title, body, channels: ["IN_APP", "PUSH"] })
        .catch((error) => console.error(`[gate] parent notification failed for ${userId}:`, error)),
    ));
  });
}

// The QR now encodes a public verify URL (.../verify/<token>) rather than a
// bare token, so it does something useful in an ordinary camera/QR app too —
// see app/verify/[token]. The in-app scanner decodes that same URL text, so
// pull the token back out of it here before verifying.
function extractGateToken(code: string): string {
  if (!/^https?:\/\//i.test(code)) return code;
  const parts = code.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? code;
}

async function findStudentByCodeOrAdmission(schoolId: string, code: string) {
  const include = { user: { select: { firstName: true, lastName: true, status: true } } } as const;
  if (/^(PRA|UCC)\/20\d{2}\/\d+$/i.test(code)) {
    const student = await prisma.student.findUnique({
      where: { schoolId_admissionNumber: { schoolId, admissionNumber: code.toUpperCase() } },
      include,
    });
    if (student) return student;
  } else {
    const token = await verifyGateToken(extractGateToken(code));
    if (token && token.schoolId === schoolId) {
      return prisma.student.findFirst({ where: { id: token.sub, schoolId }, include });
    }
  }
  // Manual fallback: staff can type the admission number when the camera
  // isn't available or the card can't be scanned. Full IDs remain the normal
  // path. Short gate codes are accepted too: PRA uses a leading zero (02),
  // while UCC uses the number without that zero (2). Resolve only within the
  // matching school prefix and reject duplicates rather than clocking the
  // wrong student when admission numbers repeat across school years.
  const exact = await prisma.student.findFirst({ where: { schoolId, admissionNumber: ciEquals(code) }, include });
  if (exact) return exact;

  const shorthand = code.trim();
  const isPraShort = /^0[1-9]\d{0,3}$/.test(shorthand);
  const isUccShort = /^[1-9]\d{0,3}$/.test(shorthand);
  if (!isPraShort && !isUccShort) return null;
  const prefix = isPraShort ? "PRA/" : "UCC/";
  const numericId = Number(shorthand);
  const candidates = await prisma.student.findMany({ where: { schoolId, admissionNumber: { startsWith: prefix }, status: "ACTIVE" }, include });
  const matching = candidates.filter((student) => {
    const suffix = student.admissionNumber.match(/\/(\d+)$/)?.[1];
    return suffix !== undefined && Number(suffix) === numericId;
  });
  if (matching.length > 1) throw new Error(`More than one ${prefix.slice(0, -1)} student has number ${shorthand}. Enter the full admission number.`);
  return matching[0] ?? null;
}

async function recordGateEvent(input: { schoolId: string; studentId: string; userId: string; date: Date; mode: "IN" | "OUT" }) {
  const { schoolId, studentId, userId, date, mode } = input;
  const field = mode === "IN" ? "checkInAt" : "checkOutAt";
  const methodField = mode === "IN" ? "checkInMethod" : "checkOutMethod";
  const byField = mode === "IN" ? "checkInByUserId" : "checkOutByUserId";
  const where = { studentId_date: { studentId, date } };
  const existing = await prisma.gateLog.findUnique({ where });
  if (existing?.[field]) return { log: existing, already: true };

  if (existing) {
    // Conditional update makes parallel scanners idempotent. Only the first
    // request gets to create the clock event and send the parent alert.
    const changed = await prisma.gateLog.updateMany({
      where: { studentId, date, [field]: null },
      data: { [field]: new Date(), [methodField]: "QR", [byField]: userId },
    });
    const log = await prisma.gateLog.findUnique({ where });
    if (!log) throw new Error("Gate record could not be loaded");
    return { log, already: changed.count === 0 };
  }

  try {
    const log = await prisma.gateLog.create({
      data: { schoolId, studentId, date, [field]: new Date(), [methodField]: "QR", [byField]: userId },
    });
    return { log, already: false };
  } catch (error) {
    // The unique student/date key is the final concurrency guard when two
    // gates create the first record at nearly the same moment.
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      const log = await prisma.gateLog.findUnique({ where });
      if (log?.[field]) return { log, already: true };
    }
    throw error;
  }
}

export const securityModule: Module = {
  // Today's gate activity + a running visitor list, for the gate dashboard.
  async list(ctx) {
    can(ctx, "gate:view");
    const schoolId = ctx.session.user.schoolId;
    const [gateLogs, visitors] = await Promise.all([
      prisma.gateLog.findMany({
        where: { schoolId, date: todayUTC() },
        include: { student: { select: { admissionNumber: true, user: { select: { firstName: true, lastName: true } } } } },
        orderBy: { createdAt: "desc" },
        take: 300,
      }),
      prisma.visitorLog.findMany({ where: { schoolId, timeIn: { gte: todayUTC() } }, orderBy: { timeIn: "desc" }, take: 100 }),
    ]);
    return { gateLogs, visitors };
  },

  actions: {
    // Scan (camera QR) or manually enter a student's admission number at the
    // gate. The security guard picks an explicit mode — Clock In or Clock
    // Out — before scanning, so every scan in a session records the same
    // direction; there is no time-of-day window and no auto-toggling on
    // scan count. Re-scanning someone already recorded for that direction
    // today returns status "ALREADY" instead of erroring, so a continuous
    // scan loop doesn't stall on an accidental repeat scan.
    scan: async (ctx) => {
      can(ctx, "gate:scan");
      const schoolId = ctx.session.user.schoolId;
      const code = str(ctx.body.code);
      const mode = ctx.body.mode === "OUT" ? "OUT" : "IN";
      if (!code) throw new Error("Scan a QR code or enter an admission number");
      const student = await findStudentByCodeOrAdmission(schoolId, code);
      if (!student) throw new Error("No matching student found");
      if (student.user.status !== "ACTIVE") throw new Error(`${student.user.firstName} ${student.user.lastName}'s account is not active`);

      const date = todayUTC();
      const name = `${student.user.firstName} ${student.user.lastName}`;

      if (mode === "IN") {
        const result = await recordGateEvent({ schoolId, studentId: student.id, userId: ctx.session.user.id, date, mode });
        if (result.already) return { status: "ALREADY" as const, direction: "IN" as const, student: name, admissionNumber: student.admissionNumber, at: result.log.checkInAt! };
        await logAudit({ schoolId, userId: ctx.session.user.id, action: "gate.checkIn", entityType: "GateLog", entityId: result.log.id, meta: { studentId: student.id } });
        notifyParents(schoolId, student.id, "Arrived at school", `${name} clocked in at the school gate at ${new Date().toLocaleTimeString()}.`);
        return { status: "OK" as const, direction: "IN" as const, student: name, admissionNumber: student.admissionNumber, at: result.log.checkInAt! };
      }

      const result = await recordGateEvent({ schoolId, studentId: student.id, userId: ctx.session.user.id, date, mode });
      if (result.already) return { status: "ALREADY" as const, direction: "OUT" as const, student: name, admissionNumber: student.admissionNumber, at: result.log.checkOutAt! };
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "gate.checkOut", entityType: "GateLog", entityId: result.log.id, meta: { studentId: student.id } });
      notifyParents(schoolId, student.id, "Left school", `${name} clocked out at the school gate at ${new Date().toLocaleTimeString()}.`);
      return { status: "OK" as const, direction: "OUT" as const, student: name, admissionNumber: student.admissionNumber, at: result.log.checkOutAt! };
    },

    // Early/permitted exit — a distinct, reasoned departure, separate from
    // the routine Clock In / Clock Out modes.
    permittedExit: async (ctx) => {
      can(ctx, "gate:scan");
      const schoolId = ctx.session.user.schoolId;
      const code = str(ctx.body.code);
      const reason = str(ctx.body.reason);
      if (!code) throw new Error("Enter the student's admission number or scan their code");
      if (!reason) throw new Error("A reason is required for a permitted exit");
      const student = await findStudentByCodeOrAdmission(schoolId, code);
      if (!student) throw new Error("No matching student found");
      const name = `${student.user.firstName} ${student.user.lastName}`;

      const date = todayUTC();
      const log = await prisma.gateLog.upsert({
        where: { studentId_date: { studentId: student.id, date } },
        update: { permittedExitAt: new Date(), permittedExitReason: reason, permittedExitByUserId: ctx.session.user.id, permittedReturnAt: null, permittedReturnByUserId: null },
        create: { schoolId, studentId: student.id, date, permittedExitAt: new Date(), permittedExitReason: reason, permittedExitByUserId: ctx.session.user.id },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "gate.permittedExit", entityType: "GateLog", entityId: log.id, meta: { studentId: student.id, reason } });
      notifyParents(schoolId, student.id, "Permitted early exit", `${name} left school early (${reason}) at ${new Date().toLocaleTimeString()}.`);
      return { student: name, admissionNumber: student.admissionNumber, at: log.permittedExitAt };
    },

    // Records the student's return after a permitted exit — a distinct event
    // from the routine Clock In, since they never left the building via the
    // normal gate flow that morning.
    permittedReturn: async (ctx) => {
      can(ctx, "gate:scan");
      const schoolId = ctx.session.user.schoolId;
      const code = str(ctx.body.code);
      if (!code) throw new Error("Enter the student's admission number or scan their code");
      const student = await findStudentByCodeOrAdmission(schoolId, code);
      if (!student) throw new Error("No matching student found");
      const name = `${student.user.firstName} ${student.user.lastName}`;

      const date = todayUTC();
      const existing = await prisma.gateLog.findUnique({ where: { studentId_date: { studentId: student.id, date } } });
      if (!existing?.permittedExitAt) throw new Error(`${name} has no recorded permitted exit today.`);
      if (existing.permittedReturnAt) throw new Error(`${name} was already marked as returned at ${existing.permittedReturnAt.toLocaleTimeString()}.`);

      const log = await prisma.gateLog.update({
        where: { id: existing.id },
        data: { permittedReturnAt: new Date(), permittedReturnByUserId: ctx.session.user.id },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "gate.permittedReturn", entityType: "GateLog", entityId: log.id, meta: { studentId: student.id } });
      notifyParents(schoolId, student.id, "Returned to school", `${name} returned to school at ${new Date().toLocaleTimeString()} after their permitted exit.`);
      return { student: name, admissionNumber: student.admissionNumber, at: log.permittedReturnAt };
    },

    // Registered staff/admin/owner accounts a visitor could be here to see —
    // powers the "who they're visiting" search. Kept on the gate:scan
    // permission (rather than staff:view, which SECURITY doesn't hold) since
    // it's purely for picking a notification target, not staff management.
    staffDirectory: async (ctx) => {
      can(ctx, "gate:scan");
      const schoolId = ctx.session.user.schoolId;
      const users = await prisma.user.findMany({
        where: { schoolId, role: { in: ["OWNER", "ADMIN", "BURSAR", "TEACHER"] }, status: "ACTIVE" },
        select: { id: true, role: true, firstName: true, lastName: true },
        orderBy: [{ role: "asc" }, { firstName: "asc" }],
        take: 500,
      });
      return users.map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}`, role: u.role }));
    },

    logVisitor: async (ctx) => {
      can(ctx, "gate:scan");
      const schoolId = ctx.session.user.schoolId;
      const name = str(ctx.body.name);
      if (!name) throw new Error("Visitor name is required");
      const hostUserId = str(ctx.body.hostUserId);
      let hostName = str(ctx.body.hostName);
      let host: { firstName: string; lastName: string } | null = null;
      if (hostUserId) {
        host = await prisma.user.findFirst({ where: { id: hostUserId, schoolId }, select: { firstName: true, lastName: true } });
        if (host) hostName = `${host.firstName} ${host.lastName}`;
      }
      const visitor = await prisma.visitorLog.create({
        data: {
          schoolId,
          name,
          phone: str(ctx.body.phone),
          purpose: str(ctx.body.purpose),
          hostName,
          hostUserId: host ? hostUserId : null,
          recordedByUserId: ctx.session.user.id,
        },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "visitor.logged", entityType: "VisitorLog", entityId: visitor.id });
      if (host && hostUserId) {
        // Not a fee/result/admission notice — push (+ in-app), not email, per
        // the school's channel policy: email is reserved for money, grades,
        // and admissions, everything else is push so it's seen in real time.
        await dispatchNotification({
          schoolId,
          userId: hostUserId,
          type: "visitor",
          title: "You have a visitor",
          body: `${name} is at the gate to see you${visitor.purpose ? ` — ${visitor.purpose}` : ""}.`,
          channels: ["IN_APP", "PUSH"],
        }).catch(() => undefined);
      }
      return visitor;
    },

    checkOutVisitor: async (ctx) => {
      can(ctx, "gate:scan");
      const schoolId = ctx.session.user.schoolId;
      const id = str(ctx.body.id);
      if (!id) throw new Error("id required");
      const visitor = await prisma.visitorLog.findFirst({ where: { id, schoolId } });
      if (!visitor) throw new Error("Visitor record not found");
      const updated = await prisma.visitorLog.update({ where: { id }, data: { timeOut: new Date() } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "visitor.checkedOut", entityType: "VisitorLog", entityId: id });
      return updated;
    },

    // The student's own QR payload, for printing on an ID card. Owner/admin
    // only — this is meant for administration, not general staff use.
    qrCode: async (ctx) => {
      if (!isOwnerOrAdmin(ctx)) throw new Error("Only the director or school admin can generate ID card codes");
      const schoolId = ctx.session.user.schoolId;
      const studentId = str(ctx.body.studentId) ?? ctx.id;
      if (!studentId) throw new Error("studentId required");
      const student = await prisma.student.findFirst({ where: { id: studentId, schoolId } });
      if (!student) throw new Error("Student not found");
      const token = await signGateToken(student.id, schoolId);
      return { studentId: student.id, code: token };
    },
  },
};
