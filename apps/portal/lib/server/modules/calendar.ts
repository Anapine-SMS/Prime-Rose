import { prisma, logAudit, computeDaysSchoolOpened } from "@duga/core/server";
import type { Module } from ".";
import { can, str, resolveSection } from "../helpers";

// ---------------------------------------------------------------------------
// Central school calendar — term dates, holidays/breaks, and assessment
// windows. Created/edited by OWNER/ADMIN only ("calendar:manage"); viewable
// by every other staff/student/parent role ("calendar:view"). Security is
// deliberately excluded — its scope stays limited to the gate.
//
// ASSESSMENT_WINDOW events are also the enforcement source for auto-lockout:
// learning.ts (assignment submit / CBT start) and results.ts (score entry /
// submit) both call assessmentWindowOpen() before allowing the action.
// ---------------------------------------------------------------------------

const VALID_TYPES = ["HOLIDAY", "MIDTERM_BREAK", "ASSESSMENT_WINDOW", "GENERIC"] as const;
const VALID_TARGETS = ["ASSIGNMENT", "TEST", "CBT", "RESULTS"] as const;

/**
 * True when there is no ASSESSMENT_WINDOW event for the given target (no
 * window configured means "always open" — the calendar is opt-in scoping,
 * not a requirement), or the current time falls inside a matching window.
 */
export async function assessmentWindowOpen(
  schoolId: string,
  targetType: (typeof VALID_TARGETS)[number],
  opts: { classSubjectId?: string; section?: string | null } = {},
): Promise<boolean> {
  const now = new Date();
  const windows = await prisma.calendarEvent.findMany({
    where: {
      schoolId,
      type: "ASSESSMENT_WINDOW",
      targetType,
      ...(opts.classSubjectId ? { OR: [{ classSubjectId: opts.classSubjectId }, { classSubjectId: null }] } : { classSubjectId: null }),
    },
    select: { startDate: true, endDate: true, appliesToSection: true },
  });
  if (!windows.length) return true;
  const relevant = windows.filter((w) => !w.appliesToSection || !opts.section || w.appliesToSection === opts.section);
  if (!relevant.length) return true;
  return relevant.some((w) => now >= w.startDate && now <= w.endDate);
}

function lagosDateEnd(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  const date = `${part("year")}-${part("month")}-${part("day")}`;
  // Term dates are calendar dates stored at UTC midnight. Comparing through
  // the end of the current Lagos date makes activation happen on the chosen
  // day, including at local midnight, instead of one hour late.
  return new Date(`${date}T23:59:59.999Z`);
}

/** Activate the latest scheduled term whose start date has arrived in Lagos. */
export async function activateDueTermForSchool(schoolId: string, now = new Date()) {
  const due = await prisma.term.findFirst({
    where: { schoolId, status: "UPCOMING", startDate: { lte: lagosDateEnd(now) } },
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
  });
  if (!due) return null;
  await prisma.$transaction(async (tx) => {
    await tx.term.updateMany({ where: { schoolId, status: "ACTIVE" }, data: { status: "CLOSED" } });
    await tx.term.update({ where: { id: due.id }, data: { status: "ACTIVE" } });
  });
  return due;
}

export const calendarModule: Module = {
  async list(ctx) {
    can(ctx, "calendar:view");
    const schoolId = ctx.session.user.schoolId;
    await activateDueTermForSchool(schoolId);
    const section = await resolveSection(ctx);
    const termId = ctx.query.get("termId");
    const events = await prisma.calendarEvent.findMany({
      where: {
        schoolId,
        ...(termId ? { termId } : {}),
        ...(section ? { OR: [{ appliesToSection: section }, { appliesToSection: null }] } : {}),
      },
      include: { term: { select: { id: true, name: true } } },
      orderBy: { startDate: "asc" },
    });
    const terms = await prisma.term.findMany({
      where: { schoolId },
      include: { session: { select: { name: true, createdAt: true } } },
      orderBy: [{ session: { createdAt: "asc" } }, { termNumber: "asc" }],
      take: 100,
    });

    // School-wide "days opened" for the selected term (or the active term
    // when none is selected) — every class combined, not scoped to one.
    // Purely informational context here; a student's own attendance
    // percentage is never computed against this figure (see reportCard.ts).
    const statsTermId = termId ?? terms.find((t) => t.status === "ACTIVE")?.id;
    const daysOpened = statsTermId ? await computeDaysSchoolOpened(schoolId, statsTermId) : null;

    return { role: ctx.session.user.role, events, terms, statsTermId: statsTermId ?? null, daysOpened };
  },

  actions: {
    saveTermDates: async (ctx) => {
      can(ctx, "calendar:manage");
      const schoolId = ctx.session.user.schoolId;
      const termId = str(ctx.body.termId);
      if (!termId) throw new Error("Term is required");
      const term = await prisma.term.findFirst({
        where: { id: termId, schoolId },
        include: { session: { select: { id: true, name: true, createdAt: true } } },
      });
      if (!term) throw new Error("Term not found");

      const readDate = (value: unknown, current: Date | null) => {
        if (value === undefined) return current;
        if (value === null || value === "") return null;
        const date = new Date(String(value));
        if (Number.isNaN(date.getTime())) throw new Error("Enter a valid term date");
        return date;
      };
      const startDate = readDate(ctx.body.startDate, term.startDate);
      const endDate = readDate(ctx.body.endDate, term.endDate);
      const resumptionDate = readDate(ctx.body.resumptionDate, null);
      if (startDate && endDate && endDate <= startDate) throw new Error("Term end date must be after its start date");
      if (resumptionDate && endDate && resumptionDate <= endDate) throw new Error("Next term resumption date must be after this term ends");

      let nextTerm = term.termNumber < 3
        ? await prisma.term.findFirst({ where: { schoolId, sessionId: term.sessionId, termNumber: term.termNumber + 1 } })
        : null;
      if (!nextTerm && term.termNumber < 3) {
        const nextName = `${["", "First", "Second", "Third"][term.termNumber + 1]} Term`;
        nextTerm = await prisma.term.create({
          data: { schoolId, sessionId: term.sessionId, termNumber: term.termNumber + 1, name: nextName, status: "UPCOMING" },
        });
      }
      if (!nextTerm && term.termNumber === 3) {
        const nextSession = await prisma.academicSession.findFirst({
          where: { schoolId, createdAt: { gt: term.session.createdAt } },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        });
        if (nextSession) {
          nextTerm = await prisma.term.findFirst({ where: { schoolId, sessionId: nextSession.id, termNumber: 1 } });
          if (!nextTerm) {
            nextTerm = await prisma.term.create({ data: { schoolId, sessionId: nextSession.id, termNumber: 1, name: "First Term", status: "UPCOMING" } });
          }
        }
      }
      if (resumptionDate && !nextTerm) {
        throw new Error("Add the next academic session in School Settings before setting its resumption date");
      }

      await prisma.$transaction(async (tx) => {
        await tx.term.update({ where: { id: term.id }, data: { startDate, endDate } });
        if (nextTerm) await tx.term.update({ where: { id: nextTerm.id }, data: { startDate: resumptionDate } });
      });
      await logAudit({
        schoolId,
        userId: ctx.session.user.id,
        action: "calendar.termDatesUpdated",
        entityType: "Term",
        entityId: term.id,
        meta: { startDate, endDate, nextTermId: nextTerm?.id ?? null, resumptionDate },
      });
      return { ok: true, nextTermId: nextTerm?.id ?? null };
    },
  },

  async create(ctx) {
    can(ctx, "calendar:manage");
    const schoolId = ctx.session.user.schoolId;
    const title = str(ctx.body.title);
    const type = str(ctx.body.type);
    const startDate = str(ctx.body.startDate);
    const endDate = str(ctx.body.endDate);
    if (!title || !startDate || !endDate) throw new Error("title, startDate and endDate are required");
    if (type && !VALID_TYPES.includes(type as (typeof VALID_TYPES)[number])) throw new Error("Invalid calendar event type");
    const targetType = str(ctx.body.targetType);
    if (targetType && !VALID_TARGETS.includes(targetType as (typeof VALID_TARGETS)[number])) throw new Error("Invalid assessment target type");
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) throw new Error("Choose a valid start and end date");

    const event = await prisma.calendarEvent.create({
      data: {
        schoolId,
        termId: str(ctx.body.termId),
        title,
        type: (type as (typeof VALID_TYPES)[number]) ?? "GENERIC",
        startDate: start,
        endDate: end,
        appliesToSection: str(ctx.body.appliesToSection),
        targetType: targetType as (typeof VALID_TARGETS)[number] | undefined,
        classSubjectId: str(ctx.body.classSubjectId),
        createdByUserId: ctx.session.user.id,
      },
    });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "calendar.eventCreated", entityType: "CalendarEvent", entityId: event.id, meta: { title, type: event.type } });
    return event;
  },

  async update(ctx) {
    can(ctx, "calendar:manage");
    const schoolId = ctx.session.user.schoolId;
    const existing = await prisma.calendarEvent.findFirst({ where: { id: ctx.id, schoolId } });
    if (!existing) throw new Error("Calendar event not found");
    const data: Record<string, unknown> = {};
    if (str(ctx.body.title)) data.title = str(ctx.body.title);
    if (ctx.body.type !== undefined) {
      const type = str(ctx.body.type);
      if (type && !VALID_TYPES.includes(type as (typeof VALID_TYPES)[number])) throw new Error("Invalid calendar event type");
      data.type = type ?? "GENERIC";
    }
    if (ctx.body.startDate !== undefined) {
      const d = new Date(String(ctx.body.startDate));
      if (Number.isNaN(d.getTime())) throw new Error("Invalid start date");
      data.startDate = d;
    }
    if (ctx.body.endDate !== undefined) {
      const d = new Date(String(ctx.body.endDate));
      if (Number.isNaN(d.getTime())) throw new Error("Invalid end date");
      data.endDate = d;
    }
    if (ctx.body.termId !== undefined) data.termId = str(ctx.body.termId) ?? null;
    if (ctx.body.appliesToSection !== undefined) data.appliesToSection = str(ctx.body.appliesToSection) ?? null;
    if (ctx.body.targetType !== undefined) {
      const targetType = str(ctx.body.targetType);
      if (targetType && !VALID_TARGETS.includes(targetType as (typeof VALID_TARGETS)[number])) throw new Error("Invalid assessment target type");
      data.targetType = targetType ?? null;
    }
    if (ctx.body.classSubjectId !== undefined) data.classSubjectId = str(ctx.body.classSubjectId) ?? null;
    const event = await prisma.calendarEvent.update({ where: { id: ctx.id }, data });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "calendar.eventUpdated", entityType: "CalendarEvent", entityId: ctx.id });
    return event;
  },

  async remove(ctx) {
    can(ctx, "calendar:manage");
    const schoolId = ctx.session.user.schoolId;
    const existing = await prisma.calendarEvent.findFirst({ where: { id: ctx.id, schoolId } });
    if (!existing) throw new Error("Calendar event not found");
    await prisma.calendarEvent.delete({ where: { id: ctx.id } });
    await logAudit({ schoolId, userId: ctx.session.user.id, action: "calendar.eventDeleted", entityType: "CalendarEvent", entityId: ctx.id });
    return { ok: true };
  },
};
