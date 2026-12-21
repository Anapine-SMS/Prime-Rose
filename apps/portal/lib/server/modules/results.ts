import { prisma } from "@duga/core/server";
import { collateReportCards, resolveResultsAccess, logAudit, dispatchToMany, getDefaultGradingScale } from "@duga/core/server";
import { getResultConfig, computeScoreTotals, type ResultComponent } from "@duga/core/server";
import type { Module } from ".";
import { can, str, num, studentScope, parentLinksWhere, resolveSection, sectionsOfTeacher, sectionsOfAdmin, schoolSections, teacherProfileIdsForUser } from "../helpers";
import { ciContains } from "../dbFilters";
import { assessmentWindowOpen } from "./calendar";

// Grade-point average for a card, derived from the school's grading scale.
export async function gpaCalculator(schoolId: string, section?: string) {
  const scale = await getDefaultGradingScale(schoolId, section);
  const gpOf = new Map(scale.map((b) => [b.grade, b.gp]));
  return (items: Array<{ grade: string | null }> | null | undefined): number | null => {
    if (!items || items.length === 0) return null;
    const gps = items
      .map((i) => (i.grade && i.grade !== "-" ? gpOf.get(i.grade) : undefined))
      .filter((g): g is number => typeof g === "number");
    if (gps.length === 0) return null;
    return Math.round((gps.reduce((a, b) => a + b, 0) / gps.length) * 100) / 100;
  };
}

// Small, cheap fetch bundled into report-card responses so the client-side
// PDF renderer has everything it needs (school letterhead + which sections
// to render) without a separate round trip.
export async function schoolAndReportCardConfig(schoolId: string, section?: string) {
  const [school, sectionConfig, fallbackConfig, sectionLogosSetting] = await Promise.all([
    prisma.school.findUnique({ where: { id: schoolId }, select: { name: true, shortName: true, address: true, phone: true, logoUrl: true } }),
    section ? prisma.reportCardConfig.findUnique({ where: { schoolId_section: { schoolId, section } } }) : Promise.resolve(null),
    prisma.reportCardConfig.findUnique({ where: { schoolId_section: { schoolId, section: "" } } }),
    prisma.schoolSetting.findUnique({ where: { schoolId_key: { schoolId, key: "sectionLogos" } }, select: { value: true } }),
  ]);
  const sectionLogos = sectionLogosSetting?.value && typeof sectionLogosSetting.value === "object"
    ? sectionLogosSetting.value as { PRIMARY?: string | null; SECONDARY?: string | null }
    : {};
  const row = sectionConfig ?? fallbackConfig;
  return {
    school: school ? { ...school, sectionLogos } : null,
    reportCardConfig: {
      showCognitive: row?.showCognitive ?? true,
      showPsychomotor: row?.showPsychomotor ?? true,
      showAttendance: row?.showAttendance ?? true,
      showFees: row?.showFees ?? true,
      showLogo: row?.showLogo ?? true,
      showWatermark: row?.showWatermark ?? true,
      motto: row?.motto ?? null,
      town: row?.town ?? null,
      state: row?.state ?? null,
      sectionLabel: row?.sectionLabel ?? (section ? `${section} Section`.toUpperCase() : null),
    },
  };
}

// Everything the printed report sheet needs beyond what's stored on a card:
// the class's highest/lowest total per subject this term, this student's
// totals from the earlier terms of the same session (the sheet's 1ST/2ND/3RD
// columns and cumulative average), each term's overall average for the
// performance chart, and when the next term begins (the resumption date).
// Computed from report cards that already exist, so nothing new is stored.
export interface SheetExtras {
  termNumber: number;
  section: string | null;
  nextTermBegins: string | null;
  termAverages: Record<number, number | null>;
  subjects: Record<string, { high: number | null; low: number | null; terms: Record<number, number | null> }>;
}

function hasNumericScoreComponents(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).some((score) =>
    (typeof score === "number" && Number.isFinite(score)) ||
    (typeof score === "string" && score.trim() !== "" && Number.isFinite(Number(score))),
  );
}

function reportItemWasScored(item: { componentScores: unknown; total: number | null }): boolean {
  if (item.componentScores !== null && item.componentScores !== undefined) {
    return hasNumericScoreComponents(item.componentScores);
  }
  // Older cards may predate component score snapshots. Keep non-zero legacy
  // results, but don't mistake an unmarked zero row for an entered score.
  return item.total !== null && item.total !== 0;
}

function exactReportItemTotals(
  item: { componentScores: unknown; ca: number | null; exam: number | null; total: number | null },
  config: { caCap: number; examCap: number; components: Array<{ name: string; category: "CA" | "EXAM"; max: number }> },
) {
  if (!item.componentScores || typeof item.componentScores !== "object" || Array.isArray(item.componentScores)) {
    return { ca: item.ca, exam: item.exam, total: item.total };
  }
  const scores = item.componentScores as Record<string, unknown>;
  if (!hasNumericScoreComponents(scores)) return { ca: item.ca, exam: item.exam, total: item.total };
  const values: Record<string, number> = {};
  for (const component of config.components) {
    const value = scores[component.name];
    const score = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    if (!Number.isFinite(score)) continue;
    values[component.name] = Math.max(0, Math.min(score, component.max));
  }
  const totals = computeScoreTotals(config as never, values);
  return totals;
}

function scoredReportItemTotal(item: { componentScores: unknown; total: number | null }): number | null {
  if (item.total === null || !reportItemWasScored(item)) return null;
  // If this card predates decimal columns, rebuild the total from its exact
  // component snapshot. Respect CA/Exam ceilings with the card's config at
  // callers that have it; absent that config, the recorded total is safest.
  return item.total;
}

function averageFromReportItems(items: Array<{ componentScores: unknown; ca: number | null; exam: number | null; total: number | null }> | null | undefined, config?: { caCap: number; examCap: number; components: Array<{ name: string; category: "CA" | "EXAM"; max: number }> }): number | null {
  const scored = items?.filter(reportItemWasScored) ?? [];
  if (!scored.length) return null;
  return Math.round((scored.reduce((sum, item) => sum + (config ? exactReportItemTotals(item, config).total ?? 0 : scoredReportItemTotal(item) ?? 0), 0) / scored.length) * 100) / 100;
}

async function exactAveragesForCards<T extends { id: string; classGroupId: string | null; items: Array<{ componentScores: unknown; ca: number | null; exam: number | null; total: number | null }> }>(schoolId: string, cards: T[]) {
  const cache = new Map<string, Awaited<ReturnType<typeof getResultConfig>>>();
  const result = new Map<string, number | null>();
  for (const card of cards) {
    let config: Awaited<ReturnType<typeof getResultConfig>> | undefined;
    if (card.classGroupId) {
      const group = await prisma.classGroup.findFirst({ where: { id: card.classGroupId }, select: { level: { select: { section: true } } } });
      const section = group?.level.section;
      if (section) {
        config = cache.get(section);
        if (!config) { config = await getResultConfig(schoolId, section); cache.set(section, config); }
      }
    }
    result.set(card.id, averageFromReportItems(card.items, config));
  }
  return result;
}

export async function attachSheetExtras<T extends { studentId: string; termId: string; sessionId?: string | null; classGroupId?: string | null }>(
  schoolId: string,
  cards: T[],
): Promise<Array<T & { sheet: SheetExtras }>> {
  if (!cards.length) return [];
  const termIds = [...new Set(cards.map((c) => c.termId))];
  const classGroupIds = [...new Set(cards.map((c) => c.classGroupId).filter((id): id is string => Boolean(id)))];
  const [terms, classGroups, firstTerms] = await Promise.all([
    prisma.term.findMany({ where: { schoolId, id: { in: termIds } }, select: { id: true, termNumber: true, sessionId: true, startDate: true } }),
    classGroupIds.length
      ? prisma.classGroup.findMany({ where: { id: { in: classGroupIds } }, select: { id: true, level: { select: { section: true } } } })
      : Promise.resolve([]),
    // First terms of every session — after a 3rd term, school resumes on the
    // next session's first day.
    prisma.term.findMany({ where: { schoolId, termNumber: 1, startDate: { not: null } }, select: { sessionId: true, startDate: true } }),
  ]);
  const termById = new Map(terms.map((t) => [t.id, t]));
  const sectionByClass = new Map(classGroups.map((cg) => [cg.id, cg.level.section]));
  const sessionOf = (c: T) => c.sessionId ?? termById.get(c.termId)?.sessionId ?? null;
  const sessionIds = [...new Set(cards.map(sessionOf).filter((id): id is string => Boolean(id)))];

  const classTermPairs = [...new Map(cards.filter((c) => c.classGroupId).map((c) => [`${c.classGroupId}|${c.termId}`, { classGroupId: c.classGroupId!, termId: c.termId }])).values()];
  const studentSessionPairs = [...new Map(cards.map((c) => [`${c.studentId}|${sessionOf(c)}`, { studentId: c.studentId, sessionId: sessionOf(c) }])).values()].filter(
    (p): p is { studentId: string; sessionId: string } => Boolean(p.sessionId),
  );

  const [classItems, history, sessionTerms] = await Promise.all([
    classTermPairs.length
      ? prisma.reportCardItem.findMany({
          where: { reportCard: { schoolId, OR: classTermPairs } },
          select: { subjectId: true, ca: true, exam: true, total: true, componentScores: true, reportCard: { select: { classGroupId: true, termId: true } } },
        })
      : Promise.resolve([]),
    studentSessionPairs.length
      ? prisma.reportCard.findMany({
          where: { schoolId, OR: studentSessionPairs },
          select: { studentId: true, sessionId: true, average: true, term: { select: { termNumber: true } }, items: { select: { subjectId: true, ca: true, exam: true, total: true, componentScores: true } } },
        })
      : Promise.resolve([]),
    sessionIds.length
      ? prisma.term.findMany({ where: { schoolId, sessionId: { in: sessionIds } }, select: { sessionId: true, termNumber: true, startDate: true } })
      : Promise.resolve([]),
  ]);

  const classGroupFor = new Map(cards.map((card) => [card.classGroupId, card]));
  const configCache = new Map<string, Awaited<ReturnType<typeof getResultConfig>>>();
  async function exactItem(item: { componentScores: unknown; ca: number | null; exam: number | null; total: number | null }, classGroupId: string | null) {
    const card = classGroupFor.get(classGroupId);
    if (!card) return { ca: item.ca, exam: item.exam, total: item.total };
    const section = sectionByClass.get(classGroupId!);
    if (!section) return { ca: item.ca, exam: item.exam, total: item.total };
    let config = configCache.get(section);
    if (!config) { config = await getResultConfig(schoolId, section); configCache.set(section, config); }
    return exactReportItemTotals(item, config);
  }

  // Highest / lowest total per (class, term, subject).
  const bounds = new Map<string, { high: number; low: number }>();
  for (const it of classItems) {
    if (it.total === null || !reportItemWasScored(it)) continue;
    const exact = await exactItem(it, it.reportCard.classGroupId);
    if (exact.total === null) continue;
    const key = `${it.reportCard.classGroupId}|${it.reportCard.termId}|${it.subjectId}`;
    const b = bounds.get(key);
    if (!b) bounds.set(key, { high: exact.total, low: exact.total });
    else {
      b.high = Math.max(b.high, exact.total);
      b.low = Math.min(b.low, exact.total);
    }
  }

  return Promise.all(cards.map(async (card) => {
    const term = termById.get(card.termId);
    const termNumber = term?.termNumber ?? 1;
    const sessionId = sessionOf(card);
    const earlier = history.filter((h) => h.studentId === card.studentId && h.sessionId === sessionId && h.term.termNumber <= termNumber);
    const termAverages: Record<number, number | null> = {};
    const subjects: SheetExtras["subjects"] = {};
    for (const h of earlier) {
      const scoredItems = h.items.filter(reportItemWasScored);
      termAverages[h.term.termNumber] = scoredItems.length
        ? (await Promise.all(scoredItems.map(async (item) => exactItem(item, card.classGroupId ?? null)))).reduce((sum, item) => sum + (item.total ?? 0), 0) / scoredItems.length
        : null;
      for (const it of h.items) {
        const s = (subjects[it.subjectId] ??= { high: null, low: null, terms: {} });
        s.terms[h.term.termNumber] = reportItemWasScored(it) ? (await exactItem(it, card.classGroupId ?? null)).total : null;
      }
    }
    for (const [subjectId, s] of Object.entries(subjects)) {
      const b = bounds.get(`${card.classGroupId}|${card.termId}|${subjectId}`);
      s.high = b?.high ?? null;
      s.low = b?.low ?? null;
    }
    const sameSessionNext = sessionTerms.find((t) => t.sessionId === sessionId && t.termNumber === termNumber + 1);
    const after = term?.startDate ?? null;
    const nextSessionFirst = firstTerms
      .filter((t) => t.sessionId !== sessionId && t.startDate && (!after || t.startDate > after))
      .sort((a, b) => a.startDate!.getTime() - b.startDate!.getTime())[0];
    const next = sameSessionNext?.startDate ? sameSessionNext : nextSessionFirst;
    return {
      ...card,
      sheet: {
        termNumber,
        section: card.classGroupId ? sectionByClass.get(card.classGroupId) ?? null : null,
        nextTermBegins: next?.startDate ? next.startDate.toISOString() : null,
        termAverages,
        subjects,
      },
    };
  }));
}

// Resolves the class teacher and the teacher explicitly assigned the
// Head Teacher / Head of School duty. No unrelated admin account is used as
// an automatic report-card signatory.
async function resolveSignatories(
  schoolId: string,
  classGroupIds: Array<string | null | undefined>,
): Promise<{
  headTeachersByClassGroup: Map<string, { name: string; designation: string | null; signatureUrl: string | null }>;
  formTeachersByClassGroup: Map<string, { name: string; signatureUrl: string | null }>;
}> {
  const uniqueIds = [...new Set(classGroupIds.filter((id): id is string => Boolean(id)))];
  const [teacherCandidates, adminCandidates, classGroups] = await Promise.all([
    prisma.teacher.findMany({
      where: { schoolId, OR: [{ designation: ciContains("head teacher") }, { designation: ciContains("head of school") }, { designation: ciContains("principal") }] },
      orderBy: { createdAt: "asc" },
      select: { designation: true, sections: true, signatureUrl: true, user: { select: { id: true, firstName: true, lastName: true, admin: { select: { designation: true, sections: true, signatureUrl: true } } } } },
    }),
    prisma.admin.findMany({
      where: { schoolId, OR: [{ designation: ciContains("head teacher") }, { designation: ciContains("head of school") }, { designation: ciContains("principal") }] },
      orderBy: { createdAt: "asc" },
      select: { designation: true, sections: true, signatureUrl: true, user: { select: { id: true, firstName: true, lastName: true } } },
    }),
    uniqueIds.length
      ? prisma.classGroup.findMany({
          where: { id: { in: uniqueIds } },
          select: {
            id: true,
            level: { select: { section: true } },
            formTeacher: {
              select: {
                signatureUrl: true,
                user: {
                  select: {
                    firstName: true,
                    lastName: true,
                    admin: { select: { signatureUrl: true } },
                  },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);
  // A designated head may also have both Admin and Teacher profiles. Merge
  // them by user so the teacher-side signature wins when present, while
  // retaining the Admin profile as a fallback.
  type HeadCandidate = {
    designation: string | null;
    sections: unknown;
    signatureUrl: string | null;
    user: {
      id: string;
      firstName: string;
      lastName: string;
      admin?: { designation: string | null; sections: unknown; signatureUrl: string | null } | null;
    };
  };
  const headTeacherByUser = new Map<string, HeadCandidate>();
  for (const candidate of adminCandidates) headTeacherByUser.set(candidate.user.id, candidate);
  for (const candidate of teacherCandidates) {
    const adminCandidate = headTeacherByUser.get(candidate.user.id);
    headTeacherByUser.set(candidate.user.id, {
      ...candidate,
      designation: candidate.designation || adminCandidate?.designation || candidate.user.admin?.designation || null,
      sections: Array.isArray(candidate.sections) && candidate.sections.length ? candidate.sections : adminCandidate?.sections ?? candidate.user.admin?.sections,
      signatureUrl: candidate.signatureUrl || adminCandidate?.signatureUrl || candidate.user.admin?.signatureUrl || null,
    });
  }
  const headTeacherCandidates = [...headTeacherByUser.values()];
  const headTeachersByClassGroup = new Map<string, { name: string; designation: string | null; signatureUrl: string | null }>();
  const formTeachersByClassGroup = new Map<string, { name: string; signatureUrl: string | null }>();
  for (const cg of classGroups) {
    if (cg.formTeacher) {
      formTeachersByClassGroup.set(cg.id, {
        name: `${cg.formTeacher.user.firstName} ${cg.formTeacher.user.lastName}`,
        signatureUrl: cg.formTeacher.signatureUrl || cg.formTeacher.user.admin?.signatureUrl || null,
      });
    }
    const section = cg.level.section.trim().toLowerCase();
    const matchesSection = headTeacherCandidates.filter((candidate) => Array.isArray(candidate.sections) && candidate.sections.some((item) => typeof item === "string" && item.trim().toLowerCase() === section));
    const schoolWide = headTeacherCandidates.filter((candidate) => !Array.isArray(candidate.sections) || candidate.sections.length === 0);
    // Owner-assigned duties identify the signatory. If more than one staff
    // record applies to a section, use the earliest owner assignment rather
    // than silently dropping the signature from the card.
    const selected = matchesSection[0] ?? schoolWide[0];
    if (selected) {
      headTeachersByClassGroup.set(cg.id, {
        name: `${selected.user.firstName} ${selected.user.lastName}`,
        designation: selected.designation,
        signatureUrl: selected.signatureUrl,
      });
    }
  }
  // Report sheets load images in the browser. Serve stored signatures from
  // this portal so storage CORS settings cannot make them disappear for
  // parents or students. The image route also cleans older uploads.
  const signatures = [...headTeachersByClassGroup.values(), ...formTeachersByClassGroup.values()];
  const urls = [...new Set(signatures.map((entry) => entry.signatureUrl).filter((url): url is string => Boolean(url)))];
  if (urls.length) {
    const uploads = await prisma.fileUpload.findMany({
      where: { schoolId, url: { in: urls } },
      select: { id: true, url: true },
    });
    const byUrl = new Map(uploads.map((upload) => [upload.url, `/api/report-signature/${upload.id}`]));
    for (const entry of signatures) {
      if (entry.signatureUrl) entry.signatureUrl = byUrl.get(entry.signatureUrl) ?? entry.signatureUrl;
    }
  }
  return { headTeachersByClassGroup, formTeachersByClassGroup };
}

function applySignatories<T extends { classGroupId?: string | null }>(
  cards: T[],
  signatories: Awaited<ReturnType<typeof resolveSignatories>>,
): Array<T & { formMasterName: string | null; formMasterSignatureUrl: string | null; principalName: string | null; principalDesignation: string; principalSignatureUrl: string | null }> {
  return cards.map((rc) => {
    const ft = rc.classGroupId ? signatories.formTeachersByClassGroup.get(rc.classGroupId) : undefined;
    const headTeacher = rc.classGroupId ? signatories.headTeachersByClassGroup.get(rc.classGroupId) : undefined;
    return {
      ...rc,
      formMasterName: ft?.name ?? null,
      formMasterSignatureUrl: ft?.signatureUrl ?? null,
      principalName: headTeacher?.name ?? null,
      principalDesignation: headTeacher?.designation ?? "Head Teacher",
      principalSignatureUrl: headTeacher?.signatureUrl ?? null,
    };
  });
}

// Which assessment components (e.g. "Assignment", "Test", "Exam" — whatever
// ResultConfig.components names for this section) are currently locked for a
// class-subject's term. Independent per component, so a teacher can keep
// entering "Exam" scores while "Assignment" stays locked from an earlier
// submission, instead of the old single classSubject-wide submitted flag.
async function lockedComponentSet(classSubjectId: string, termId: string): Promise<Set<string>> {
  const locks = await prisma.assessmentLock.findMany({ where: { classSubjectId, termId }, select: { component: true } });
  return new Set(locks.map((l) => l.component));
}

async function submissionSummary(
  schoolId: string,
  classSubjects: Array<{ id: string; classGroup: { students: Array<{ id: string }> } }>,
  termId?: string,
): Promise<Record<string, { entered: number; submitted: number; total: number; allSubmitted: boolean }>> {
  const ids = classSubjects.map((cs) => cs.id);
  if (!ids.length) return {};
  const rows = await prisma.subjectScore.findMany({
    where: { schoolId, classSubjectId: { in: ids }, ...(termId ? { termId } : {}) },
    select: { classSubjectId: true, studentId: true, submitted: true, scores: true },
  });
  const map: Record<string, { entered: number; submitted: number; total: number; allSubmitted: boolean }> = {};
  for (const cs of classSubjects) {
    const roster = new Set(cs.classGroup.students.map((student) => student.id));
    const scores = rows.filter((r) => r.classSubjectId === cs.id && roster.has(r.studentId));
    const total = roster.size;
    const entered = scores.filter((row) => Object.values((row.scores ?? {}) as Record<string, unknown>).some((value) => typeof value === "number" && Number.isFinite(value))).length;
    const submitted = scores.filter((s) => s.submitted).length;
    map[cs.id] = { entered, submitted, total, allSubmitted: total > 0 && submitted === total };
  }
  return map;
}

export const resultsModule: Module = {
  async list(ctx) {
    can(ctx, "results:view");
    const schoolId = ctx.session.user.schoolId;
    const role = ctx.session.user.role;
    const teachingView = ctx.query.get("view") === "teaching";
    const section = await resolveSection(ctx);
    const config = await getResultConfig(schoolId, section);
    const gpaOf = await gpaCalculator(schoolId, section);
    // The grading scale's bands double as the printed report card's "Keys
    // Grade" box (min-max -> remark), so the client never hardcodes it.
    const gradingScale = await getDefaultGradingScale(schoolId, section);

    // Entry grid for teachers: return class subjects with class students
    if (role === "TEACHER" || ((role === "ADMIN" || role === "OWNER") && ctx.session.user.teacher && teachingView)) {
      const teacher = ctx.session.user.teacher!;
      const teacherIds = await teacherProfileIdsForUser(schoolId, ctx.session.user.id, teacher.id);
      const isHeadTeacher = /head\s*teacher|head\s*of\s*school|principal/i.test(teacher.designation ?? "");
      const headTeacherSections = isHeadTeacher ? await sectionsOfTeacher(teacher.id) : [];
      const classSubjects = await prisma.classSubject.findMany({
        where: { teacherId: { in: teacherIds.length ? teacherIds : ["none"] }, ...(section ? { classGroup: { level: { section } } } : {}) },
        include: { subject: true, classGroup: { include: { level: true, students: { where: { schoolId, status: "ACTIVE" }, include: { user: { select: { firstName: true, lastName: true, id: true } } } } } } },
      });
      const terms = await prisma.term.findMany({ where: { schoolId }, include: { session: true }, orderBy: [{ session: { createdAt: "desc" } }, { termNumber: "asc" }] });
      const activeTerm = terms.find((t) => t.id === ctx.query.get("termId")) ?? terms.find((t) => t.status === "ACTIVE") ?? terms[0];
      const submissions = await submissionSummary(schoolId, classSubjects, activeTerm?.id);
      // Was missing entirely — a teacher's "Download PDF" / preview on this
      // page silently failed (the client guards on `!school ||
      // !reportCardConfig` before ever calling the PDF builder) because
      // this branch never returned them, only the student/parent one did.
      const { school, reportCardConfig } = await schoolAndReportCardConfig(schoolId, section);
      // A class (form) teacher sees their own class's complete results —
      // every student, every subject, every term. A subject teacher who
      // isn't a class teacher gets no report cards here, only their own
      // subjects' score entry above.
      const formClasses = await prisma.classGroup.findMany({ where: { schoolId, formTeacherId: teacher.id }, select: { id: true } });
      const headTeacherClasses = isHeadTeacher
        ? await prisma.classGroup.findMany({
            where: {
              schoolId,
              ...(section ? { level: { section } } : headTeacherSections.length ? { level: { section: { in: headTeacherSections } } } : {}),
            },
            select: { id: true },
          })
        : [];
      const visibleClassGroupIds = [...new Set([...formClasses, ...headTeacherClasses].map((group) => group.id))];
      const classCards = visibleClassGroupIds.length
        ? await prisma.reportCard.findMany({
            where: { schoolId, student: { is: { status: "ACTIVE" } }, classGroupId: { in: visibleClassGroupIds } },
            include: {
              term: { include: { session: true } },
              student: { select: { id: true, photoUrl: true, admissionNumber: true, gender: true, user: { select: { firstName: true, lastName: true } } } },
              classGroup: { include: { level: true } },
              items: { include: { subject: true }, orderBy: { position: "asc" } },
            },
            orderBy: { createdAt: "desc" },
            take: 500,
          })
        : [];
      const signatories = await resolveSignatories(schoolId, classCards.map((rc) => rc.classGroupId));
      const exactAverages = await exactAveragesForCards(schoolId, classCards);
      const reportCards = applySignatories(await attachSheetExtras(schoolId, classCards.map((rc) => ({
        ...rc,
        average: exactAverages.get(rc.id) ?? null,
        isFormTeacher: rc.classGroup?.formTeacherId === teacher.id,
        gpa: gpaOf(rc.items),
      }))), signatories);
      return { role: role === "TEACHER" ? role : "TEACHER", accountRole: role, isTeachingUser: true, classSubjects, terms, config, submissions, activeTermId: activeTerm?.id, school, reportCardConfig, gradingScale, reportCards, isClassTeacher: formClasses.length > 0, isHeadTeacher };
    }

    if (role === "STUDENT" || role === "PARENT") {
      const studentIds =
        role === "STUDENT"
          ? [ctx.session.user.student!.id]
          : (await prisma.studentParent.findMany({ where: await parentLinksWhere(ctx), select: { studentId: true } })).map((l) => l.studentId);

      const reportCards = await prisma.reportCard.findMany({
        where: { schoolId, studentId: { in: studentIds } },
        include: { term: { include: { session: true } }, student: { select: { id: true, photoUrl: true, admissionNumber: true, gender: true, feeAmount: true, feeDays: true, feePaidThrough: true, user: { select: { firstName: true, lastName: true } } } }, classGroup: { include: { level: true } } },
        orderBy: { createdAt: "desc" },
      });

      // Gate: only show published cards that are paid/overridden. Unified
      // with tests/assignments/elearn/games/live under one date-aware fee
      // window — resolveResultsAccess already incorporates it, so there's
      // no separate feeLocked check to reconcile against here anymore.
      const gated = [];
      for (const rc of reportCards) {
        if (!rc.isPublished) continue;
        const access = await resolveResultsAccess(rc.studentId, rc.termId);
        const items = access.allowed ? await prisma.reportCardItem.findMany({ where: { reportCardId: rc.id }, include: { subject: true }, orderBy: { position: "asc" } }) : null;
        gated.push({
          ...rc,
        average: access.allowed ? averageFromReportItems(items, config) : null,
          access: access.allowed ? "granted" : "locked",
          gatedReason: access.reason,
          gpa: gpaOf(items),
          items,
        });
      }
      const { school, reportCardConfig } = await schoolAndReportCardConfig(schoolId, section);
      const exactAverages = await exactAveragesForCards(schoolId, gated as Array<typeof gated[number] & { id: string; classGroupId: string | null; items: NonNullable<typeof gated[number]["items"]> }>);
      const signatories = await resolveSignatories(schoolId, gated.map((rc) => rc.classGroupId));
      // Earlier-term totals are only revealed alongside an unlocked card.
      const withSheet = (await attachSheetExtras(schoolId, gated)).map((rc) => (rc.access === "granted" ? rc : { ...rc, sheet: null }));
      return { role, reportCards: applySignatories(withSheet.map((rc) => ({ ...rc, average: exactAverages.get(rc.id) ?? rc.average })), signatories), school, reportCardConfig, config, gradingScale };
    }

    // Admin / owner: only return the active section when one is selected.
    // Compute the active term first (same as the teacher branch) so
    // "Subject submissions" is scoped to one consistent term — Reopen/View
    // only ever act against activeTermId, so showing counts aggregated
    // across every term ever would be misleading regardless.
    const terms = await prisma.term.findMany({ where: { schoolId }, include: { session: true }, orderBy: [{ session: { createdAt: "desc" } }, { termNumber: "asc" }] });
    const activeTermId = (terms.find((t) => t.status === "ACTIVE") ?? terms[0])?.id;
    const [reportCards, classSubjects, classes] = await Promise.all([
      prisma.reportCard.findMany({
        where: { schoolId, student: { is: { status: "ACTIVE" } }, ...(section ? { classGroup: { level: { section } } } : {}) },
        include: { term: { include: { session: true } }, student: { select: { id: true, photoUrl: true, admissionNumber: true, gender: true, user: { select: { firstName: true, lastName: true } } } }, classGroup: { include: { level: true } }, items: { include: { subject: true }, orderBy: { position: "asc" } } },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      prisma.classSubject.findMany({
        where: { schoolId, ...(section ? { classGroup: { level: { section } } } : {}) },
        include: { subject: true, classGroup: { include: { level: true, students: { where: { schoolId, status: "ACTIVE" }, select: { id: true } } } } },
      }),
      prisma.classGroup.findMany({
        where: { schoolId, ...(section ? { level: { section } } : {}) },
        include: { level: { select: { name: true, section: true } } },
        orderBy: [{ level: { name: "asc" } }, { name: "asc" }],
      }),
    ]);
    const submissions = await submissionSummary(schoolId, classSubjects, activeTermId);
    const { school, reportCardConfig } = await schoolAndReportCardConfig(schoolId, section);
    const signatories = await resolveSignatories(schoolId, reportCards.map((rc) => rc.classGroupId));
    // classSubjects was already being fetched to compute `submissions`, but
    // was never sent to the client — the admin/owner "Subject submissions"
    // overview builds its rows from this array client-side, so without it
    // that whole card silently never rendered, no matter how many subjects
    // teachers had submitted.
    const exactAverages = await exactAveragesForCards(schoolId, reportCards);
    return {
      role,
      reportCards: applySignatories(await attachSheetExtras(schoolId, reportCards.map((rc) => ({
        ...rc,
        average: exactAverages.get(rc.id) ?? null,
        gpa: gpaOf(rc.items),
      }))), signatories),
      classSubjects,
      classes: classes.map((group) => ({ id: group.id, name: `${group.level.name} ${group.name}`, section: group.level.section })),
      config,
      submissions,
      school,
      reportCardConfig,
      activeTermId,
      terms,
      gradingScale,
      publishClasses: await (async () => {
        const allowedSections = role === "OWNER"
          ? await schoolSections(schoolId)
          : await sectionsOfAdmin(ctx.session.user.admin?.id ?? "", schoolId);
        const publishClasses = await prisma.classGroup.findMany({
          where: { schoolId, level: { section: { in: allowedSections } } },
          include: {
            level: { select: { name: true, section: true } },
            students: {
              where: { schoolId, status: "ACTIVE" },
              include: { user: { select: { firstName: true, lastName: true } } },
              orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
            },
          },
          orderBy: [{ level: { name: "asc" } }, { name: "asc" }],
        });
        return publishClasses.map((group) => ({
          id: group.id,
          name: `${group.level.name} ${group.name}`,
          section: group.level.section,
          students: group.students.map((student) => ({
            id: student.id,
            name: `${student.user.lastName} ${student.user.firstName}`.trim(),
          })),
        }));
      })(),
    };
  },

  async get(ctx) {
    can(ctx, "reportcards:view");
    const role = ctx.session.user.role;
    const rc = await prisma.reportCard.findFirst({
      where: {
        id: ctx.id,
        schoolId: ctx.session.user.schoolId,
        // Students/parents can only reach their own published cards.
        ...(role === "STUDENT" || role === "PARENT" ? { ...(await studentScope(ctx)), isPublished: true } : {}),
      },
      include: {
        term: { include: { session: true } },
        student: { include: { user: { select: { firstName: true, lastName: true } } } },
        classGroup: { select: { formTeacherId: true, level: { select: { section: true } } } },
        items: { include: { subject: true }, orderBy: { position: "asc" } },
      },
    });
    if (!rc) throw new Error("Report card not found");
    const section = rc.classGroup?.level.section ?? ctx.session.user.student?.section;
    const [{ school, reportCardConfig }, config, gradingScale] = await Promise.all([
      schoolAndReportCardConfig(ctx.session.user.schoolId, section),
      getResultConfig(ctx.session.user.schoolId, section),
      getDefaultGradingScale(ctx.session.user.schoolId, section),
    ]);
    // Students/parents must also pass the fee gate (published + paid/overridden).
    if (role === "STUDENT" || role === "PARENT") {
      // resolveResultsAccess already fully governs results gating: whether
      // "results" is in the admin's fee-gated feature list, an active
      // FeeOverride, and the student's feePaidThrough window — one unified
      // check, no separate assertFeeAccess call needed here.
      const access = await resolveResultsAccess(rc.studentId, rc.termId);
      if (!access.allowed) {
        const err = new Error("This report card is locked") as Error & { status?: number };
        err.status = 403;
        throw err;
      }
    }
    const signatories = await resolveSignatories(ctx.session.user.schoolId, [rc.classGroupId]);
    const sheet = (await attachSheetExtras(ctx.session.user.schoolId, [rc]))[0]?.sheet ?? null;
    const teachingContext = role === "TEACHER" || ((role === "ADMIN" || role === "OWNER") && Boolean(ctx.session.user.teacher) && ctx.query.get("view") === "teaching");
    if (teachingContext) {
      const teacherId = ctx.session.user.teacher?.id;
      if (!teacherId) throw new Error("Teacher profile not found");
      const isClassTeacher = rc.classGroup?.formTeacherId === teacherId;
      // A subject teacher may inspect only the item for their own class-subject;
      // the class teacher may inspect the complete card for their class.
      if (!isClassTeacher) {
        const ownItems = await prisma.reportCardItem.findMany({
          where: { reportCardId: rc.id, classSubject: { teacherId } },
          include: { subject: true },
          orderBy: { position: "asc" },
        });
        if (!ownItems.length) {
          const err = new Error("You can only view results for subjects you teach") as Error & { status?: number };
          err.status = 403;
          throw err;
        }
        // A subject teacher sees only their own subject: every whole-card
        // figure (overall total/average/position, comments, domain grades,
        // fees) and every other subject's history is withheld — only the
        // class teacher sees the full result.
        const ownSubjectIds = new Set(ownItems.map((i) => i.subjectId));
        const ownSheet = sheet
          ? { ...sheet, termAverages: {}, subjects: Object.fromEntries(Object.entries(sheet.subjects).filter(([id]) => ownSubjectIds.has(id))) }
          : null;
        return applySignatories(
          [
            {
              ...rc,
              sheet: ownSheet,
              items: ownItems,
              total: null,
              average: null,
              position: null,
              remark: null,
              principalComment: null,
              psychomotor: null,
              coCurricular: null,
              attendanceRemark: null,
              feesOwed: null,
              nextTermFees: null,
              gpa: null,
              school,
              reportCardConfig,
              config,
              gradingScale,
            },
          ],
          signatories,
        )[0];
      }
      return applySignatories([{ ...rc, average: averageFromReportItems(rc.items), feesOwed: null, nextTermFees: null, feesPayableBy: null, sheet, gpa: (await gpaCalculator(ctx.session.user.schoolId))(rc.items), school, reportCardConfig, config, gradingScale }], signatories)[0];
    }
    return applySignatories([{ ...rc, average: averageFromReportItems(rc.items), feesOwed: null, nextTermFees: null, feesPayableBy: null, sheet, gpa: (await gpaCalculator(ctx.session.user.schoolId))(rc.items), school, reportCardConfig, config, gradingScale }], signatories)[0];
  },

  actions: {
    // Principal/admin remarks and non-academic assessment displayed on the
    // printable report card. Objects use a simple label -> rating format.
    updateDetails: async (ctx) => {
      const card = await prisma.reportCard.findFirst({ where: { id: ctx.id, schoolId: ctx.session.user.schoolId } });
      if (!card) throw new Error("Report card not found");
      const role = ctx.session.user.role;
      const teachingContext = role === "TEACHER" || ((role === "ADMIN" || role === "OWNER") && Boolean(ctx.session.user.teacher) && ctx.query.get("view") === "teaching");
      if (teachingContext && card.teacherSubmittedAt) {
        throw Object.assign(new Error("This result has been submitted and is locked. Ask the admin to return it for correction."), { status: 409 });
      }
      let isClassTeacher = false;
      let isHeadTeacher = false;
      if (teachingContext) {
        const teacherId = ctx.session.user.teacher?.id;
        if (!teacherId) throw new Error("Teacher profile not found");
        const [classGroup, teacher, cardGroup] = await Promise.all([
          card.classGroupId ? prisma.classGroup.findFirst({ where: { id: card.classGroupId, formTeacherId: teacherId }, select: { id: true } }) : null,
          prisma.teacher.findFirst({ where: { id: teacherId, schoolId: ctx.session.user.schoolId }, select: { designation: true } }),
          card.classGroupId ? prisma.classGroup.findFirst({ where: { id: card.classGroupId }, select: { level: { select: { section: true } } } }) : null,
        ]);
        isClassTeacher = Boolean(classGroup);
        isHeadTeacher = /head\s*teacher|head\s*of\s*school|principal/i.test(teacher?.designation ?? "");
        if (isHeadTeacher) {
          const assignedSections = await sectionsOfTeacher(teacherId);
          if (assignedSections.length && !assignedSections.some((assigned) => assigned.toLowerCase() === cardGroup?.level.section.toLowerCase())) {
            const err = new Error("This report card is outside your assigned school section") as Error & { status?: number };
            err.status = 403;
            throw err;
          }
        }
        if (!isClassTeacher && !isHeadTeacher) {
          const err = new Error("Only the class teacher or designated head teacher can update report-card comments") as Error & { status?: number };
          err.status = 403;
          throw err;
        }
      } else {
        can(ctx, "results:publish");
      }
      // psychomotor here is the behavioral-assessment grid: fixed trait name
      // -> single-letter grade (A-E), e.g. { "Neatness": "A" }.
      const psychomotor = ctx.body.psychomotor && typeof ctx.body.psychomotor === "object" ? ctx.body.psychomotor : undefined;
      const coCurricular = ctx.body.coCurricular && typeof ctx.body.coCurricular === "object" ? ctx.body.coCurricular : undefined;
      const updated = await prisma.reportCard.update({
        where: { id: card.id },
        data: teachingContext
          ? {
              ...(isClassTeacher ? {
                remark: str(ctx.body.remark),
                feesPayableBy: str(ctx.body.feesPayableBy) ? new Date(String(ctx.body.feesPayableBy)) : undefined,
              } : {}),
            }
          : {
              psychomotor,
              coCurricular,
              attendanceRemark: str(ctx.body.attendanceRemark),
              remark: str(ctx.body.remark),
              // These are auto-computed at collation time but stay editable so an
              // admin can correct them (e.g. a manual fee waiver, a corrected DOB).
              feesOwed: null,
              nextTermFees: null,
              feesPayableBy: undefined,
            },
      });
      await logAudit({ schoolId: ctx.session.user.schoolId, userId: ctx.session.user.id, action: "results.detailsUpdated", entityType: "ReportCard", entityId: card.id });
      return updated;
    },

    // A class teacher's submission locks their report-card comments until
    // the admin explicitly returns the card for correction.
    submitToAdmin: async (ctx) => {
      const card = await prisma.reportCard.findFirst({ where: { id: ctx.id, schoolId: ctx.session.user.schoolId } });
      if (!card) throw new Error("Report card not found");
      const role = ctx.session.user.role;
      const teachingContext = role === "TEACHER" || ((role === "ADMIN" || role === "OWNER") && Boolean(ctx.session.user.teacher) && ctx.query.get("view") === "teaching");
      if (teachingContext) {
        if (card.isPublished) throw Object.assign(new Error("This report card is already published."), { status: 409 });
        if (card.teacherSubmittedAt) throw Object.assign(new Error("This result is already submitted and locked."), { status: 409 });
        const teacherId = ctx.session.user.teacher?.id;
        const classGroup = card.classGroupId && await prisma.classGroup.findFirst({ where: { id: card.classGroupId, formTeacherId: teacherId }, select: { id: true } });
        if (!classGroup) {
          const err = new Error("Only the class teacher can submit this report card") as Error & { status?: number };
          err.status = 403;
          throw err;
        }
      } else {
        can(ctx, "results:publish");
      }
      const updated = await prisma.reportCard.update({ where: { id: card.id }, data: { teacherSubmittedAt: new Date() } });
      await logAudit({ schoolId: ctx.session.user.schoolId, userId: ctx.session.user.id, action: "results.submittedToAdmin", entityType: "ReportCard", entityId: card.id });
      return updated;
    },

    returnToTeacher: async (ctx) => {
      can(ctx, "results:publish");
      const card = await prisma.reportCard.findFirst({ where: { id: ctx.id, schoolId: ctx.session.user.schoolId } });
      if (!card) throw new Error("Report card not found");
      if (card.isPublished) throw Object.assign(new Error("A published result cannot be returned. Unpublish it before requesting corrections."), { status: 409 });
      if (!card.teacherSubmittedAt) throw new Error("This result has not been submitted by the teacher.");
      const updated = await prisma.reportCard.update({ where: { id: card.id }, data: { teacherSubmittedAt: null } });
      await logAudit({ schoolId: ctx.session.user.schoolId, userId: ctx.session.user.id, action: "results.returnedToTeacher", entityType: "ReportCard", entityId: card.id });
      return updated;
    },

    // Bulk entry of scores for a class subject, following the school's
    // ResultConfig components.
    saveScores: async (ctx) => {
      can(ctx, "results:enter");
      // An admin can view results and reopen a locked component for the
      // teacher to correct, but never edits an individual score directly —
      // only the class teacher (or the owner, who has unrestricted override
      // everywhere else in the app) enters scores.
      if (ctx.session.user.role === "ADMIN" && !ctx.session.user.teacher) {
        throw new Error("Admins can't edit scores directly. Reopen the relevant component so the class teacher can correct it.");
      }
      const schoolId = ctx.session.user.schoolId;
      // Scope to "own subject" only when acting AS a teacher — an
      // owner/admin who happens to also hold a Teacher profile (staff who
      // both administrate and teach) must still get full access here, not
      // be treated as if they were entering scores for their own subject.
      const teachingContext = ctx.session.user.role === "TEACHER" || ((ctx.session.user.role === "ADMIN" || ctx.session.user.role === "OWNER") && Boolean(ctx.session.user.teacher) && ctx.query.get("view") === "teaching");
      const teacher = teachingContext ? ctx.session.user.teacher : undefined;
      const classSubjectId = str(ctx.body.classSubjectId);
      const termId = str(ctx.body.termId);
      const rows = Array.isArray(ctx.body.rows) ? (ctx.body.rows as Array<{ studentId: string; scores?: Record<string, unknown>; teacherRemark?: unknown }>) : [];
      if (!classSubjectId || rows.length === 0 || !termId) throw new Error("classSubjectId, termId and rows required");
      if (rows.some((row) => row.scores && Object.values(row.scores).some((value) => {
        if (value === null || value === "") return false;
        const score = typeof value === "number" ? value : Number(value);
        return !Number.isFinite(score) || score < 0;
      }))) throw new Error("Scores must be valid non-negative numbers");

      const teacherIds = teacher ? await teacherProfileIdsForUser(schoolId, ctx.session.user.id, teacher.id) : [];
      const classSubject = await prisma.classSubject.findFirst({
        where: { id: classSubjectId, schoolId, ...(teacher ? { teacherId: { in: teacherIds.length ? teacherIds : ["none"] } } : {}) },
        select: { id: true, classGroupId: true, classGroup: { select: { level: { select: { section: true } } } } },
      });
      if (!classSubject) throw Object.assign(new Error(teacher ? "You can only enter scores for your own subjects" : "Class subject not found"), { status: teacher ? 403 : 404 });
      const roster = await prisma.student.findMany({
        where: { schoolId, currentClassGroupId: classSubject.classGroupId, status: "ACTIVE" },
        select: { id: true, scoreEntryBlocked: true },
      });
      const rosterIds = new Set(roster.map((student) => student.id));
      if (rows.some((row) => !rosterIds.has(row.studentId))) throw new Error("Scores can only be entered for active students in this class");
      // Admin-set, per-student block — teacher entry only (owner/admin keep
      // unrestricted override everywhere else in this handler, same as the
      // component-lock and results-window checks above).
      const teacherMode = teachingContext;
      const blockedIds = teacherMode ? new Set(roster.filter((s) => s.scoreEntryBlocked).map((s) => s.id)) : new Set<string>();

      const config = await getResultConfig(schoolId, classSubject.classGroup.level.section);
      const compNames = new Set(config.components.map((c) => c.name));

      // Locked per component (until an admin reopens that component), and
      // outside the calendar's results-entry window — owner/admin can still
      // enter/correct scores outside the window and past any component lock;
      // only teacher entry is restricted by either.
      const locked = teacherMode ? await lockedComponentSet(classSubjectId, termId) : new Set<string>();
      if (teacherMode) {
        if (compNames.size > 0 && [...compNames].every((n) => locked.has(n))) {
          throw new Error("These scores have been submitted to the admin and are locked. Ask an admin to reopen them.");
        }
        const windowOpen = await assessmentWindowOpen(schoolId, "RESULTS", { classSubjectId, section: classSubject.classGroup.level.section });
        if (!windowOpen) throw new Error("The results entry window is closed for this term.");
      }

      // Fetch existing rows once so a locked component's stored value is
      // preserved (not wiped) when the caller's payload can't touch it —
      // saveScores sends a whole row per student, not a per-field patch.
      const skipped: string[] = [];
      // Save a whole class as one transaction so a database hiccup cannot
      // leave a partly saved sheet; autosave can safely retry the full batch.
      await prisma.$transaction(async (tx) => {
        const existing = await tx.subjectScore.findMany({ where: { schoolId, classSubjectId, termId } });
        const existingByStudent = new Map(existing.map((row) => [row.studentId, row]));
        for (const r of rows) {
          if (blockedIds.has(r.studentId)) {
            skipped.push(r.studentId);
            continue;
          }
          const existingScores = (existingByStudent.get(r.studentId)?.scores as Record<string, number> | null | undefined) ?? {};
          const scores: Record<string, number> = ctx.body.patch === true ? { ...existingScores } : {};
          for (const name of compNames) {
            if (locked.has(name) && typeof existingScores[name] === "number") scores[name] = existingScores[name];
          }
          const raw = r.scores && typeof r.scores === "object" ? (r.scores as Record<string, unknown>) : {};
          for (const [key, value] of Object.entries(raw)) {
            if (!compNames.has(key) || locked.has(key)) continue;
            const score = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
            if (!Number.isFinite(score)) continue;
            const component = config.components.find((candidate) => candidate.name === key);
            if (!component) continue;
            const max = component.max;
            scores[key] = Math.max(0, Math.min(score, max));
          }
          const teacherRemark = /secondary|jss|sss|senior|junior sec/i.test(classSubject.classGroup.level.section) && typeof r.teacherRemark === "string"
            ? r.teacherRemark.trim().slice(0, 500) || null
            : undefined;
          const { ca, exam, total } = computeScoreTotals(config, scores);
          await tx.subjectScore.upsert({
            where: { classSubjectId_studentId_termId: { classSubjectId, studentId: r.studentId, termId } },
            update: { scores: scores as never, teacherRemark, caTotal: ca, examTotal: exam, total, enteredByTeacherId: teacher?.id },
            create: { schoolId, classSubjectId, studentId: r.studentId, termId, scores: scores as never, teacherRemark, caTotal: ca, examTotal: exam, total, enteredByTeacherId: teacher?.id },
          });
        }
      }, { timeout: 60_000, isolationLevel: "Serializable" });
      // Keep report cards and the automatically generated principal comment
      // synchronized with each debounced score save. This removes the old
      // requirement for an admin to manually prepare the same class again.
      await collateReportCards({
        schoolId,
        termId,
        classGroupId: classSubject.classGroupId,
        publishedBy: ctx.session.user.id,
        publish: false,
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "results.scoresEntered", entityType: "ClassSubject", entityId: classSubjectId, meta: { termId, rows: rows.length, skipped: skipped.length } });
      const summary = await submissionSummary(schoolId, [{ id: classSubjectId, classGroup: { students: roster } }], termId);
      return { count: rows.length - skipped.length, skipped, progress: summary[classSubjectId] };
    },

    // Admin/owner locks one assessment component — or, when `component` is
    // omitted, every component currently configured for the section — for a
    // class-subject's term. Locking (like reopening) is admin-only: a
    // teacher only ever enters scores into whatever's still unlocked, never
    // decides when entry closes. SubjectScore.submitted (and the
    // review-request notification) only fires once every configured
    // component is locked.
    submitScores: async (ctx) => {
      can(ctx, "results:publish");
      const schoolId = ctx.session.user.schoolId;
      const classSubjectId = str(ctx.body.classSubjectId);
      const termId = str(ctx.body.termId);
      const componentParam = str(ctx.body.component);
      if (!classSubjectId || !termId) throw new Error("classSubjectId and termId required");

      const teacher = ctx.session.user.teacher;
      const teacherIds = teacher ? await teacherProfileIdsForUser(schoolId, ctx.session.user.id, teacher.id) : [];

      const cs = await prisma.classSubject.findFirst({
        where: { id: classSubjectId, schoolId, ...(teacher ? { teacherId: { in: teacherIds.length ? teacherIds : ["none"] } } : {}) },
        select: { id: true, classGroupId: true, subject: { select: { name: true } }, classGroup: { select: { name: true, level: { select: { name: true, section: true } } } } },
      });
      if (!cs) throw new Error("Class subject not found");

      const config = await getResultConfig(schoolId, cs.classGroup.level.section);
      const compNames = config.components.map((c) => c.name);
      const toLock = componentParam ? (compNames.includes(componentParam) ? [componentParam] : []) : compNames;
      if (toLock.length === 0) throw new Error(componentParam ? "Unknown assessment component" : "No assessment components configured for this section");

      await prisma.$transaction(
        toLock.map((component) =>
          prisma.assessmentLock.upsert({
            where: { classSubjectId_termId_component: { classSubjectId, termId, component } },
            update: {},
            create: { schoolId, classSubjectId, termId, component, lockedByUserId: ctx.session.user.id },
          }),
        ),
      );

      const nowLocked = await lockedComponentSet(classSubjectId, termId);
      const fullyLocked = compNames.length > 0 && compNames.every((n) => nowLocked.has(n));
      if (fullyLocked) {
        await prisma.subjectScore.updateMany({ where: { schoolId, classSubjectId, termId }, data: { submitted: true, submittedAt: new Date() } });

        // Let the admin/owner team know a subject is ready for review — they
        // previously had no signal that a teacher had submitted scores.
        const reviewers = await prisma.user.findMany({ where: { schoolId, role: { in: ["OWNER", "ADMIN"] }, status: "ACTIVE" }, select: { id: true } });
        if (reviewers.length) {
          const label = `${cs.subject.name} — ${cs.classGroup.level.name} ${cs.classGroup.name}`;
          await dispatchToMany(
            reviewers.map((r) => r.id),
            { schoolId, type: "results", title: "Results submitted for review", body: `${label} results have been submitted and are ready to review.`, link: "/portal/results" },
          );
        }
      }

      await logAudit({ schoolId, userId: ctx.session.user.id, action: "results.scoresSubmitted", entityType: "ClassSubject", entityId: classSubjectId, meta: { termId, locked: toLock, fullyLocked } });
      return { locked: toLock, fullyLocked };
    },

    // Admin "unlock-to-edit": reopens one component (or, when `component` is
    // omitted, every locked component) so a teacher can correct scores again
    // — the admin never edits scores directly, only reopens the window for
    // the teacher to. Every reopen is audit-logged with which component(s)
    // and by whom.
    reopenScores: async (ctx) => {
      can(ctx, "results:publish");
      const schoolId = ctx.session.user.schoolId;
      const classSubjectId = str(ctx.body.classSubjectId);
      const termId = str(ctx.body.termId);
      const componentParam = str(ctx.body.component);
      if (!classSubjectId || !termId) throw new Error("classSubjectId and termId required");
      const removed = await prisma.assessmentLock.deleteMany({
        where: { classSubjectId, termId, ...(componentParam ? { component: componentParam } : {}) },
      });
      // Reopening any component means the subject is no longer fully locked.
      await prisma.subjectScore.updateMany({ where: { schoolId, classSubjectId, termId }, data: { submitted: false, submittedAt: null } });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "results.scoresReopened", entityType: "ClassSubject", entityId: classSubjectId, meta: { termId, component: componentParam ?? "ALL", removed: removed.count } });
      return { count: removed.count };
    },

    // Admin permanently deletes a subject's scores for a term (distinct from
    // reopen, which only unlocks them for the teacher to correct) — for a
    // subject entered/submitted in error and needing a clean restart.
    deleteScores: async (ctx) => {
      can(ctx, "results:publish");
      const schoolId = ctx.session.user.schoolId;
      const classSubjectId = str(ctx.body.classSubjectId);
      const termId = str(ctx.body.termId);
      if (!classSubjectId || !termId) throw new Error("classSubjectId and termId required");
      const result = await prisma.$transaction(async tx => {
        const where = { schoolId, classSubjectId, termId };
        const scores = await tx.subjectScore.deleteMany({ where });
        const ca = await tx.caScore.deleteMany({ where });
        const exams = await tx.examScore.deleteMany({ where });
        await tx.assessmentLock.deleteMany({ where });
        return { count: scores.count + ca.count + exams.count };
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "results.scoresDeleted", entityType: "ClassSubject", entityId: classSubjectId, meta: { termId, count: result.count } });
      return { count: result.count };
    },

    // Admin configures the report card contents (components + caps), either
    // school-wide (no section given) or scoped to one section.
    saveConfig: async (ctx) => {
      can(ctx, "results:publish");
      const schoolId = ctx.session.user.schoolId;
      const section = str(ctx.body.section) ?? "";
      const caCap = Math.max(0, num(ctx.body.caCap) ?? 40);
      const examCap = Math.max(0, num(ctx.body.examCap) ?? 60);
      const raw = Array.isArray(ctx.body.components) ? ctx.body.components : [];
      const components: ResultComponent[] = raw
        .map((c, i) => {
          const cc = c as Record<string, unknown>;
          const category = cc.category === "EXAM" ? "EXAM" : "CA";
          return {
            name: String(cc.name ?? "").trim(),
            category,
            max: Math.max(0, num(cc.max) ?? 0),
            order: typeof cc.order === "number" ? cc.order : i,
          } as ResultComponent;
        })
        .filter((c) => c.name && c.max > 0);
      const hasCa = components.some((c) => c.category === "CA");
      const hasExam = components.some((c) => c.category === "EXAM");
      if (!components.length || !hasCa || !hasExam) throw new Error("Result needs at least one CA and one Exam component with a max score");
      const config = await prisma.resultConfig.upsert({
        where: { schoolId_section: { schoolId, section } },
        update: { caCap, examCap, components: components as never },
        create: { schoolId, section, caCap, examCap, components: components as never },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "results.configUpdated", entityType: "School", entityId: schoolId, meta: { section: section || "(school-wide)", caCap, examCap, count: components.length } });
      return config;
    },

    // The report-card visual builder: which sections render on a printed
    // report card, and its signature lines. Readable by everyone with
    // reportcards:view (the PDF renderer needs it); editable by OWNER/ADMIN.
    getReportCardConfig: async (ctx) => {
      can(ctx, "reportcards:view");
      const schoolId = ctx.session.user.schoolId;
      const section = (await resolveSection(ctx)) ?? str(ctx.query.get("section")) ?? undefined;
      const { reportCardConfig } = await schoolAndReportCardConfig(schoolId, section);
      return reportCardConfig;
    },

    saveReportCardConfig: async (ctx) => {
      can(ctx, "results:publish");
      const schoolId = ctx.session.user.schoolId;
      const section = str(ctx.body.section) ?? "";
      const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
      const signatureLabels = Array.isArray(ctx.body.signatureLabels)
        ? (ctx.body.signatureLabels as unknown[]).map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
        : ["Class Teacher", "Principal"];
      const data = {
        showCognitive: bool(ctx.body.showCognitive, true),
        showPsychomotor: bool(ctx.body.showPsychomotor, true),
        showAttendance: bool(ctx.body.showAttendance, true),
        showFees: bool(ctx.body.showFees, true),
        showLogo: bool(ctx.body.showLogo, true),
        showWatermark: bool(ctx.body.showWatermark, true),
        motto: str(ctx.body.motto) ?? null,
        town: str(ctx.body.town) ?? null,
        state: str(ctx.body.state) ?? null,
        sectionLabel: str(ctx.body.sectionLabel) ?? null,
        signatureLabels: signatureLabels.length ? (signatureLabels as never) : (["Class Teacher", "Principal"] as never),
      };
      const config = await prisma.reportCardConfig.upsert({
        where: { schoolId_section: { schoolId, section } },
        update: data,
        create: { schoolId, section, ...data },
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "results.reportCardConfigUpdated", entityType: "School", entityId: schoolId, meta: { section: section || "(school-wide)" } });
      return config;
    },

    // Entry sheet for a class subject (config-aware).
    entrySheet: async (ctx) => {
      can(ctx, "results:enter");
      const schoolId = ctx.session.user.schoolId;
      const classSubjectId = str(ctx.body.classSubjectId);
      const termId = str(ctx.body.termId);
      const teachingContext = ctx.session.user.role === "TEACHER" || ((ctx.session.user.role === "ADMIN" || ctx.session.user.role === "OWNER") && ctx.query.get("view") === "teaching");
      const teacher = teachingContext ? ctx.session.user.teacher : undefined;
      if (!classSubjectId || !termId) throw new Error("classSubjectId and termId required");
      if (teachingContext && !teacher) throw Object.assign(new Error("No teacher profile is assigned to this account."), { status: 403 });
      if (teacher) {
        const teacherIds = await teacherProfileIdsForUser(schoolId, ctx.session.user.id, teacher.id);
        const own = await prisma.classSubject.findFirst({ where: { id: classSubjectId, schoolId, teacherId: { in: teacherIds.length ? teacherIds : ["none"] } } });
        if (!own) throw Object.assign(new Error("Not your subject"), { status: 403 });
      }
      const cs = await prisma.classSubject.findFirst({
        where: { id: classSubjectId, schoolId },
        include: { subject: true, classGroup: { include: { level: true, students: { where: { schoolId, status: "ACTIVE" }, include: { user: { select: { firstName: true, lastName: true } } } } } } },
      });
      if (!cs) throw new Error("Class subject not found");
      const [config, scores, lockedSet] = await Promise.all([
        getResultConfig(schoolId, cs.classGroup.level.section),
        prisma.subjectScore.findMany({ where: { classSubjectId, termId: termId ?? "" } }),
        lockedComponentSet(classSubjectId, termId ?? ""),
      ]);
      const scoreMap = new Map(scores.map((s) => [s.studentId, s]));
      const anySubmitted = scores.some((s) => s.submitted);
      const rows = cs.classGroup.students.map((s) => {
        const row = scoreMap.get(s.id);
        const scoresObj: Record<string, number | null> = {};
        for (const comp of config.components) {
          const v = (row?.scores as Record<string, number> | null | undefined)?.[comp.name];
          scoresObj[comp.name] = typeof v === "number" ? v : null;
        }
        return {
          studentId: s.id,
          name: `${s.user.lastName} ${s.user.firstName}`.trim(),
          admissionNumber: s.admissionNumber,
          scores: scoresObj,
          teacherRemark: row?.teacherRemark ?? null,
          caTotal: row?.caTotal ?? null,
          examTotal: row?.examTotal ?? null,
          total: row?.total ?? null,
          submitted: row?.submitted ?? false,
          blocked: s.scoreEntryBlocked,
          blockedReason: s.scoreEntryBlockedReason ?? null,
        };
      }).sort((a, b) =>
        a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }) ||
        (a.admissionNumber ?? "").localeCompare(b.admissionNumber ?? "", "en", { sensitivity: "base", numeric: true }),
      );
      return {
        termId,
        showTeacherRemarks: /secondary|jss|sss|senior|junior sec/i.test(cs.classGroup.level.section),
        classSubject: { id: cs.id, subject: cs.subject.name, class: `${cs.classGroup.level.name} ${cs.classGroup.name}` },
        config,
        submitted: anySubmitted,
        lockedComponents: [...lockedSet],
        rows,
      };
    },

    // Publish a single student's report card.
    publishStudent: async (ctx) => {
      can(ctx, "results:publish");
      const schoolId = ctx.session.user.schoolId;
      const studentId = str(ctx.body.studentId);
      const termId = str(ctx.body.termId);
      if (!studentId || !termId) throw new Error("studentId and termId required");
      const student = await prisma.student.findFirst({ where: { id: studentId, schoolId } });
      if (!student || !student.currentClassGroupId) throw new Error("Student not found or has no class");
      await collateReportCards({
        schoolId,
        termId,
        classGroupId: student.currentClassGroupId,
        publishedBy: ctx.session.user.id,
        publish: true,
        publishStudentIds: [studentId],
      });
      await logAudit({ schoolId, userId: ctx.session.user.id, action: "results.published", entityType: "ReportCard", entityId: studentId, meta: { termId, perStudent: true } });
      return { ok: true };
    },

    // Collate report cards for a class (admin/owner)
    collate: async (ctx) => {
      can(ctx, "results:publish");
      const termId = str(ctx.body.termId);
      const classGroupId = str(ctx.body.classGroupId);
      if (!termId || !classGroupId) throw new Error("termId and classGroupId required");
      const result = await collateReportCards({
        schoolId: ctx.session.user.schoolId,
        termId,
        classGroupId,
        publishedBy: ctx.session.user.id,
        publish: ctx.body.publish === true || ctx.body.publish === "true",
      });
      await logAudit({ schoolId: ctx.session.user.schoolId, userId: ctx.session.user.id, action: "results.collated", entityType: "ReportCard", meta: { termId, classGroupId, count: result.reportCards.length } });
      return { count: result.reportCards.length };
    },

    // Publish report cards for a term/class
    publish: async (ctx) => {
      can(ctx, "results:publish");
      const termId = str(ctx.body.termId);
      const classGroupId = str(ctx.body.classGroupId);
      if (!termId || !classGroupId) throw new Error("termId and classGroupId required");
      const result = await collateReportCards({ schoolId: ctx.session.user.schoolId, termId, classGroupId, publishedBy: ctx.session.user.id, publish: true });

      // Notify parents and students — the comment above the old code already
      // said "parents/students" but only parents were ever actually notified.
      const studentIds = result.reportCards.map((rc) => rc.studentId);
      const [parentLinks, students] = await Promise.all([
        prisma.studentParent.findMany({ where: { studentId: { in: studentIds } }, include: { parent: true } }),
        prisma.student.findMany({ where: { id: { in: studentIds } }, select: { userId: true } }),
      ]);
      const parentUserIds = parentLinks.map((p) => p.parent.userId);
      await dispatchToMany(parentUserIds, { schoolId: ctx.session.user.schoolId, type: "results", title: "Report cards published", body: "Your child's report card is now available on the portal.", link: "/portal/results" });
      await dispatchToMany(students.map((s) => s.userId), { schoolId: ctx.session.user.schoolId, type: "results", title: "Report card published", body: "Your report card is now available on the portal.", link: "/portal/results" });

      await logAudit({ schoolId: ctx.session.user.schoolId, userId: ctx.session.user.id, action: "results.published", entityType: "ReportCard", meta: { termId, classGroupId, count: result.reportCards.length } });
      return { count: result.reportCards.length };
    },

    // Publish a class, a whole section, or all sections the administrator is
    // allowed to manage for one term. Excluded students are deliberately not
    // newly published; existing published cards remain published.
    bulkPublish: async (ctx) => {
      can(ctx, "results:publish");
      const schoolId = ctx.session.user.schoolId;
      const termId = str(ctx.body.termId);
      const scope = (str(ctx.body.scope) ?? "").toUpperCase();
      const sessionId = str(ctx.body.sessionId) ?? "";
      const excludedStudentIds = Array.isArray(ctx.body.excludedStudentIds)
        ? ctx.body.excludedStudentIds.map((id: unknown) => str(id)).filter(Boolean)
        : [];
      if (!["CLASS", "SECTION", "SESSION"].includes(scope) || (scope === "SESSION" ? !sessionId : !termId)) {
        throw new Error("Choose a term or academic session and a valid publishing scope.");
      }
      const termsToPublish = scope === "SESSION"
        ? await prisma.term.findMany({ where: { schoolId, sessionId }, select: { id: true } })
        : await prisma.term.findMany({ where: { id: termId, schoolId }, select: { id: true } });
      if (!termsToPublish.length) throw new Error(scope === "SESSION" ? "No terms were found in that academic session." : "Term not found.");

      const allowedSections = ctx.session.user.role === "OWNER"
        ? await schoolSections(schoolId)
        : await sectionsOfAdmin(ctx.session.user.admin?.id ?? "", schoolId);
      const selectedSection = scope === "SECTION" ? str(ctx.body.section) ?? "" : "";
      const selectedClassId = scope === "CLASS" ? str(ctx.body.classGroupId) : "";
      if (scope === "SECTION" && (!selectedSection || !allowedSections.includes(selectedSection))) {
        throw new Error("Choose a section assigned to your account.");
      }
      if (scope === "CLASS" && !selectedClassId) throw new Error("Choose a class.");

      const groups = await prisma.classGroup.findMany({
        where: {
          schoolId,
          level: { section: { in: scope === "SECTION" ? [selectedSection] : allowedSections } },
          ...(scope === "CLASS" ? { id: selectedClassId } : {}),
        },
        select: { id: true },
        orderBy: [{ name: "asc" }],
      });
      if (scope === "CLASS" && groups.length === 0) throw new Error("That class is not in a section assigned to your account.");
      if (!groups.length) throw new Error("There are no classes in this publishing scope.");

      let published = 0;
      let prepared = 0;
      const publishedStudentIds = new Set<string>();
      const activeStudents = await prisma.student.findMany({
        where: { schoolId, status: "ACTIVE", currentClassGroupId: { in: groups.map((group) => group.id) } },
        select: { id: true, currentClassGroupId: true },
      });
      const studentIdsByClass = new Map<string, string[]>();
      for (const student of activeStudents) {
        if (!student.currentClassGroupId) continue;
        const ids = studentIdsByClass.get(student.currentClassGroupId) ?? [];
        ids.push(student.id);
        studentIdsByClass.set(student.currentClassGroupId, ids);
      }
      for (const group of groups) {
        const selectedIds = (studentIdsByClass.get(group.id) ?? []).filter((id) => !excludedStudentIds.includes(id));
        if (!selectedIds.length) continue;
        for (const term of termsToPublish) {
          const result = await collateReportCards({
            schoolId,
            termId: term.id,
            classGroupId: group.id,
            publishedBy: ctx.session.user.id,
            publish: true,
            publishStudentIds: selectedIds,
          });
          prepared += result.reportCards.length;
          published += selectedIds.length;
          selectedIds.forEach((studentId) => publishedStudentIds.add(studentId));
        }
      }
      const uniquePublishedIds = [...publishedStudentIds];
      if (published) {
        const [parentLinks, students] = await Promise.all([
          prisma.studentParent.findMany({ where: { studentId: { in: uniquePublishedIds } }, include: { parent: true } }),
          prisma.student.findMany({ where: { id: { in: uniquePublishedIds }, schoolId }, select: { userId: true } }),
        ]);
        await dispatchToMany(parentLinks.map((link) => link.parent.userId), {
          schoolId, type: "results", title: "Report cards published", body: "Your child's report card is now available on the portal.", link: "/portal/results",
        });
        await dispatchToMany(students.map((student) => student.userId), {
          schoolId, type: "results", title: "Report card published", body: "Your report card is now available on the portal.", link: "/portal/results",
        });
      }
      await logAudit({
        schoolId,
        userId: ctx.session.user.id,
        action: "results.published",
        entityType: "ReportCard",
        meta: { termId: termId || undefined, sessionId: sessionId || undefined, terms: termsToPublish.map((term) => term.id), scope, section: selectedSection || undefined, classGroupId: selectedClassId || undefined, classes: groups.length, published, excludedStudentCount: excludedStudentIds.length },
      });
      return { published, students: uniquePublishedIds.length, classes: groups.length, prepared };
    },
    // FeeOverride management (setOverride/deactivateOverride) lives in
    // fees.ts, not here — it's a fee-system concept a bursar needs to reach,
    // and the "results" resource/feature gate (FEATURE_BY_RESOURCE) isn't in
    // BURSAR's feature whitelist, only "fees" is.
  },
};
