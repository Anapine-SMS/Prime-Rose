"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { PageHeader, Card, Badge, Table, Alert, Spinner, EmptyState, Button, Field, Select, Input, Textarea, Modal, ProgressBar, Icon } from "@duga/ui";
import { api } from "@/lib/client/api";
import { useSection } from "@/components/SectionContext";
import "./results-responsive.css";
import {
  downloadClassReportCardsPdf,
  downloadReportCardPdf,
  renderReportCardPreviewUrl,
  sampleReportCard,
  type ReportCardPdfConfig,
  type ReportCardPdfData,
  type ReportCardPdfSchool,
  type ReportCardPdfGradeBand,
  type ReportSheetExtras,
} from "@/lib/client/reportCardPdf";

// The seven traits on the school's printed behavioral-assessment grid,
// graded A-E — mirrors packages/core/src/server/reportCard.ts's
// DEFAULT_BEHAVIORAL_TRAITS (kept as a local copy since that module also
// pulls in Prisma, which client code can't import).
interface ResultComponent {
  name: string;
  category: "CA" | "EXAM";
  max: number;
  order: number;
}

interface ResultConfig {
  id?: string;
  caCap: number;
  examCap: number;
  components: ResultComponent[];
}

interface ReportCard {
  id: string;
  termId?: string;
  classGroupId?: string | null;
  status: string;
  isPublished: boolean;
  teacherSubmittedAt?: string | null;
  average: number | null;
  position: number | null;
  gpa?: number | null;
  classSize?: number | null;
  subjectCount?: number | null;
  term: { name: string; startDate?: string | null; endDate?: string | null; session?: { name: string } | null } | null;
  student: { id: string; photoUrl?: string | null; admissionNumber?: string; gender?: "MALE" | "FEMALE" | null; user: { firstName: string; lastName: string } };
  classGroup: { level: { name: string; section: string }; name: string } | null;
  isFormTeacher?: boolean;
  access?: "granted" | "locked";
  gatedReason?: string | null;
  sheet?: ReportSheetExtras | null;
  items?: Array<{
    id: string;
    subjectId?: string;
    subject: { id?: string; name: string };
    ca: number | null;
    exam: number | null;
    total: number | null;
    grade: string | null;
    remark?: string | null;
    teacherRemark?: string | null;
    position?: number | null;
    classAverage?: number | null;
    componentScores?: Record<string, number> | null;
  }> | null;
  // Behavioral assessment: fixed trait name -> single-letter grade (A-E).
  psychomotor?: Record<string, string> | null;
  // Psychomotor & Affective Domain: same shape, separate grid.
  coCurricular?: Record<string, string> | null;
  attendanceRemark?: string | null;
  remark?: string | null;
  studentAge?: number | null;
  schoolDaysOpened?: number | null;
  daysPresent?: number | null;
  daysRecorded?: number | null;
  feesOwed?: number | string | null;
  nextTermFees?: number | string | null;
  feesPayableBy?: string | null;
  formMasterName?: string | null;
  formMasterSignatureUrl?: string | null;
  principalComment?: string | null;
  principalName?: string | null;
  principalDesignation?: string | null;
  principalSignatureUrl?: string | null;
}

interface TeacherClassSubject {
  id: string;
  subject: { name: string };
  classGroup: { id: string; level: { name: string }; name: string; students: Array<{ id: string; user: { firstName: string; lastName: string } }> };
}

interface TermOption { id: string; name: string; termNumber: number; status: string; session: { id: string; name: string } }
interface ResultClassOption { id: string; name: string; section: string; students?: Array<{ id: string; name: string }> }

interface SubStatus {
  entered: number;
  submitted: number;
  total: number;
  allSubmitted: boolean;
}

interface SubmissionRow {
  classSubjectId: string;
  subjectName: string;
  className: string;
  status: SubStatus;
}

interface EntryRow {
  studentId: string;
  name: string;
  admissionNumber: string | null;
  teacherRemark: string | null;
  scores: Record<string, number | null>;
  caTotal?: number | null;
  examTotal?: number | null;
  total?: number | null;
  submitted?: boolean;
  blocked?: boolean;
  blockedReason?: string | null;
}

interface EntrySheet {
  showTeacherRemarks: boolean;
  termId: string;
  classSubject: { id: string; subject: string; class: string };
  config: ResultConfig;
  submitted: boolean;
  lockedComponents: string[];
  rows: EntryRow[];
}

function studentDisplayName(student: { user: { firstName: string; lastName: string } }) {
  return `${student.user.lastName} ${student.user.firstName}`.trim();
}

function computeTotals(r: EntryRow, config: ResultConfig) {
  let ca = 0;
  let exam = 0;
  for (const c of config.components) {
    const raw = r.scores[c.name];
    const v = raw == null ? 0 : Math.max(0, Math.min(raw, c.max));
    if (c.category === "EXAM") exam += v;
    else ca += v;
  }
  ca = Math.min(ca, config.caCap);
  exam = Math.min(exam, config.examCap);
  return { ca, exam, total: ca + exam };
}

function remarkForScore(score: number, scale: ReportCardPdfGradeBand[]): string {
  return scale.find((band) => score >= band.min && score <= band.max)?.remark ?? "";
}

// Orders class names like "Primary 1 A", "Primary 10 A" the way a human
// would (numerically), rather than the lexicographic sort that would put
// "Primary 10" before "Primary 2".
function classNameCompare(a: string, b: string): number {
  const parts = (s: string) => s.match(/\d+|\D+/g) ?? [s];
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? "";
    const y = pb[i] ?? "";
    const nx = Number(x);
    const ny = Number(y);
    if (!Number.isNaN(nx) && !Number.isNaN(ny) && x !== "" && y !== "") {
      if (nx !== ny) return nx - ny;
    } else if (x !== y) {
      return x.localeCompare(y);
    }
  }
  return 0;
}

// Looks up a score's letter grade from the school's own configured scale
// (already loaded as `gradingScale`) rather than a hardcoded guess — stays
// correct whatever bands/labels this school actually uses.
function gradeFromScale(score: number, scale: ReportCardPdfGradeBand[]): string {
  const band = scale.find((b) => score >= b.min && score <= b.max);
  return band?.grade ?? "";
}

// A 6-step green -> red gradient keyed to a band's rank among the school's
// configured grade bands (best band first) — mirrors reportCardPdf.ts's own
// gradientColorForRank so the on-screen grade badges match the printed card.
function gradeBandColor(score: number | null | undefined, scale: ReportCardPdfGradeBand[]): string | undefined {
  if (score === null || score === undefined || score <= 0 || scale.length === 0) return undefined;
  const rank = scale.findIndex((b) => score >= b.min && score <= b.max);
  if (rank === -1) return undefined;
  const t = scale.length <= 1 ? 0 : rank / (scale.length - 1);
  return `hsl(${120 - 120 * t}, 62%, 88%)`;
}

export default function ResultsPage() {
  const pathname = usePathname();
  const teachingView = pathname === "/portal/teacher/results" || pathname.startsWith("/portal/teacher/results/");
  const resultsPath = teachingView ? "results?view=teaching" : "results";
  const [role, setRole] = useState<string>("");
  const [cards, setCards] = useState<ReportCard[]>([]);
  const [classSubjects, setClassSubjects] = useState<TeacherClassSubject[]>([]);
  const [terms, setTerms] = useState<TermOption[]>([]);
  const [resultClasses, setResultClasses] = useState<ResultClassOption[]>([]);
  const [publishClasses, setPublishClasses] = useState<ResultClassOption[]>([]);
  const [activeTermId, setActiveTermId] = useState<string>("");
  const [submissions, setSubmissions] = useState<Record<string, SubStatus>>({});
  const [config, setConfig] = useState<ResultConfig | null>(null);
  const [gradingScale, setGradingScale] = useState<ReportCardPdfGradeBand[]>([]);
  const [sheet, setSheet] = useState<EntrySheet | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rankMsg, setRankMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [remarkNotice, setRemarkNotice] = useState<string | null>(null);
  const [printClassId, setPrintClassId] = useState("");
  const [printTermId, setPrintTermId] = useState("");
  const [collateClassId, setCollateClassId] = useState("");
  const [collateTermId, setCollateTermId] = useState("");
  const [collating, setCollating] = useState(false);
  const [publishScope, setPublishScope] = useState<"CLASS" | "SECTION" | "SESSION">("CLASS");
  const [publishClassId, setPublishClassId] = useState("");
  const [publishSection, setPublishSection] = useState("");
  const [publishTermId, setPublishTermId] = useState("");
  const [publishSessionId, setPublishSessionId] = useState("");
  const [excludedStudentIds, setExcludedStudentIds] = useState<string[]>([]);
  const [bulkPublishing, setBulkPublishing] = useState(false);
  const [isHeadTeacher, setIsHeadTeacher] = useState(false);
  const { section } = useSection();

  // Report card details editor: class-teacher comment and admin-only details.
  const [detailsTarget, setDetailsTarget] = useState<ReportCard | null>(null);
  const [detailsForm, setDetailsForm] = useState<{
    remark: string;
    principalComment: string;
    feesOwed: string;
    nextTermFees: string;
    feesPayableBy: string;
  }>({ remark: "", principalComment: "", feesOwed: "", nextTermFees: "", feesPayableBy: "" });
  const [detailsSaving, setDetailsSaving] = useState(false);
  const [submittingCardId, setSubmittingCardId] = useState<string | null>(null);

  // Admin: mark all draft report cards ready (flag to show publish buttons)
  const [configOpen, setConfigOpen] = useState(false);
  const [draft, setDraft] = useState<{ caCap: number; examCap: number; components: ResultComponent[] }>({ caCap: 40, examCap: 60, components: [] });

  // Report card builder: which sections render on the downloaded PDF, plus
  // the school letterhead needed to render it.
  const [school, setSchool] = useState<ReportCardPdfSchool | null>(null);
  const [reportCardConfig, setReportCardConfig] = useState<ReportCardPdfConfig | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderDraft, setBuilderDraft] = useState<ReportCardPdfConfig | null>(null);
  const [builderSaving, setBuilderSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingClass, setDownloadingClass] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ rc: ReportCard; url: string | null } | null>(null);
  const [previewTerm, setPreviewTerm] = useState(3);

  // Auto-save drafts while a teacher is entering scores — the entry grid
  // previously only held edits in local state with no save path at all
  // until "Submit to admin" (which just flips a lock flag on rows that,
  // without this, were never created). A short debounce after the last
  // keystroke persists the draft via the same saveScores action, independent
  // of the explicit submit step.
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const lastSavedSheet = useRef<EntrySheet | null>(null);

  async function persistScores(snapshot: EntrySheet, rows: Array<{ studentId: string; scores: EntryRow["scores"] }>, patch = false) {
    const response = await api<{ progress: SubStatus; skipped: string[] }>(teachingView ? "results/saveScores?view=teaching" : "results/saveScores", {
      method: "POST", loading: false,
      body: { classSubjectId: snapshot.classSubject.id, termId: snapshot.termId, rows, patch },
    });
    setSubmissions((current) => ({ ...current, [snapshot.classSubject.id]: response.progress }));
    if (role === "TEACHER") void loadData();
    return response;
  }

  function queueScoreSave(snapshot: EntrySheet): Promise<void> {
    const save = () => persistScores(snapshot, snapshot.rows.map(({ studentId, scores }) => ({ studentId, scores })))
      .then(() => { lastSavedSheet.current = snapshot; });
    const next = saveQueue.current.catch(() => undefined).then(save);
    saveQueue.current = next;
    return next;
  }

  async function saveDraft(snapshot = sheet) {
    if (!snapshot || snapshot.submitted) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    setAutoSaveStatus("saving");
    try {
      await queueScoreSave(snapshot);
      setAutoSaveStatus("saved");
    } catch (e) {
      setAutoSaveStatus("error");
      setError((e as Error).message || "Scores could not be saved. Try again.");
      throw e;
    }
  }

  async function changeEntrySheet(next: () => Promise<void> | void) {
    if (sheetLoading) return;
    setSheetLoading(true);
    setError(null);
    try {
      await saveCurrentSheet();
      await next();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSheetLoading(false);
    }
  }

  async function saveCurrentSheet() {
    if (role !== "ADMIN" && sheet && sheet.rows !== lastSavedSheet.current?.rows && !sheet.submitted) {
      await saveDraft(sheet);
    }
  }

  function downloadScoreFile(snapshot: EntrySheet) {
    const encode = (value: string | number | null | undefined) => {
      const text = String(value ?? "");
      const safe = typeof value === "string" && /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
      return '"' + safe.replaceAll('"', '""') + '"';
    };
    const rows = [
      ["School score sheet v1", snapshot.classSubject.id, snapshot.termId, snapshot.classSubject.subject, snapshot.classSubject.class],
      ["Student ID", "Admission number", "Student name", ...snapshot.config.components.map((component) => component.name)],
      ...snapshot.rows.map((row) => [row.studentId, row.admissionNumber, row.name, ...snapshot.config.components.map(() => "")]),
    ];
    const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map((row) => row.map(encode).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = (snapshot.classSubject.class + " - " + snapshot.classSubject.subject).replace(/[\\/:*?"<>|]/g, "-") + " - scores.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Everything the report sheet renderer needs for one card. The section
  // comes from the student's own class (never the admin's section filter),
  // so a Unicorn card always prints as Unicorn and a Prime Rose card as
  // Prime Rose, whatever "All sections" / section pill is selected.
  function sheetData(rc: ReportCard): ReportCardPdfData {
    return {
          student: { ...rc.student.user, admissionNumber: rc.student.admissionNumber, photoUrl: rc.student.photoUrl, gender: rc.student.gender },
          className: rc.classGroup ? `${rc.classGroup.level.name} ${rc.classGroup.name}` : null,
          term: rc.term,
          sessionName: rc.term?.session?.name ?? null,
          section: rc.classGroup?.level.section ?? rc.sheet?.section ?? null,
          sheet: rc.sheet ?? null,
          resultCaps: config ? { caCap: config.caCap, examCap: config.examCap } : null,
          average: rc.average,
          position: rc.position,
          classSize: rc.classSize ?? null,
          gpa: rc.gpa ?? null,
          items: rc.items ? rc.items.map((i) => ({ ...i, remark: i.remark ?? null, position: i.position ?? null })) : null,
          psychomotor: rc.psychomotor ?? null,
          coCurricular: rc.coCurricular ?? null,
          attendanceRemark: rc.attendanceRemark ?? null,
          studentAge: rc.studentAge ?? null,
          schoolDaysOpened: rc.schoolDaysOpened ?? null,
          daysPresent: rc.daysPresent ?? null,
          daysRecorded: rc.daysRecorded ?? null,
          // Fee fields were requested removed from the report card. Keep
          // them out of the data sent to the PDF renderer so they cannot
          // display stale or unexpected account-holder names/labels there.
          feesOwed: null,
          nextTermFees: null,
          // Keep the resumption date while suppressing the fee labels and
          // amounts that should no longer print on the report card.
          feesPayableBy: rc.feesPayableBy ?? rc.sheet?.nextTermBegins ?? null,
          remark: rc.remark ?? null,
          formMasterName: rc.formMasterName ?? null,
          formMasterSignatureUrl: rc.formMasterSignatureUrl ?? null,
          principalComment: rc.principalComment ?? null,
          principalName: rc.principalName ?? null,
          principalDesignation: rc.principalDesignation ?? null,
          principalSignatureUrl: rc.principalSignatureUrl ?? null,
    };
  }

  async function downloadPdf(rc: ReportCard) {
    if (!school || !reportCardConfig) return alert("Report card settings are still loading — try again in a moment.");
    setDownloadingId(rc.id);
    try {
      await downloadReportCardPdf(school, reportCardConfig, sheetData(rc), config?.components, gradingScale.length ? gradingScale : undefined);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setDownloadingId(null);
    }
  }

  async function downloadClassPdf(className: string, rows: ReportCard[]) {
    if (!school || !reportCardConfig) return alert("Report card settings are still loading — try again in a moment.");
    if (!rows.length) return alert("There are no report cards to download for this class.");
    setDownloadingClass(className);
    try {
      await downloadClassReportCardsPdf(
        school,
        reportCardConfig,
        rows.map((row) => sheetData(row)),
        `${className}-${printTermId ? rows[0]?.term?.name ?? "term" : "all-terms"}-report-cards`,
        config?.components,
        gradingScale.length ? gradingScale : undefined,
      );
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setDownloadingClass(null);
    }
  }

  // Opens the finished report sheet inside the portal — the exact page
  // that downloads/prints, without having to download it first.
  async function viewSheet(rc: ReportCard) {
    if (!school || !reportCardConfig) return alert("Report card settings are still loading — try again in a moment.");
    setViewing({ rc, url: null });
    try {
      const url = await renderReportCardPreviewUrl(school, reportCardConfig, sheetData(rc), config?.components, gradingScale.length ? gradingScale : undefined);
      setViewing((v) => (v && v.rc.id === rc.id ? { rc, url } : v));
    } catch (e) {
      setViewing(null);
      alert((e as Error).message);
    }
  }

  function closeViewer() {
    if (viewing?.url) URL.revokeObjectURL(viewing.url);
    setViewing(null);
  }

  function closePreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  }

  function openBuilder() {
    setBuilderDraft(
      reportCardConfig ?? {
        showCognitive: true,
        showPsychomotor: true,
        showAttendance: true,
        showFees: true,
        showLogo: true,
        showWatermark: true,
        motto: null,
        town: null,
        state: null,
        sectionLabel: null,
      },
    );
    closePreview();
    setBuilderOpen(true);
  }

  async function saveBuilder() {
    if (!builderDraft) return;
    setBuilderSaving(true);
    try {
      await api("results/saveReportCardConfig", { method: "POST", body: { ...builderDraft, section: section ?? "" } });
      setReportCardConfig(builderDraft);
      setBuilderOpen(false);
      closePreview();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBuilderSaving(false);
    }
  }

  // Preview the current (possibly unsaved) toggle state on a sample report
  // card, rendered inline in the panel rather than a new tab/window — a
  // popup opened after the async PDF build loses the browser's "user
  // gesture" and gets silently blocked by most browsers regardless of how
  // it's opened, so an embedded <iframe> is the reliable option here.
  async function previewBuilder() {
    if (!builderDraft || !school) return;
    setPreviewing(true);
    try {
      const url = await renderReportCardPreviewUrl(
        school,
        builderDraft,
        { ...sampleReportCard(section, previewTerm), resultCaps: config ? { caCap: config.caCap, examCap: config.examCap } : null },
        config?.components,
        gradingScale.length ? gradingScale : undefined,
      );
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setPreviewing(false);
    }
  }

  function detailsFormFrom(rc: ReportCard, remarkOverride?: string) {
    return {
      remark: remarkOverride ?? rc.remark ?? "",
      principalComment: rc.principalComment ?? "",
      feesOwed: "",
      nextTermFees: "",
      feesPayableBy: (rc.feesPayableBy ?? rc.sheet?.nextTermBegins)?.slice(0, 10) ?? "",
    };
  }

  function openDetails(rc: ReportCard) {
    setRemarkNotice(null);
    setDetailsForm(detailsFormFrom(rc));
    setDetailsTarget(rc);
  }

  async function saveDetails() {
    if (!detailsTarget) return;
    setDetailsSaving(true);
    try {
      const body = {
        ...(role === "TEACHER" ? {
          remark: detailsForm.remark,
          feesPayableBy: detailsForm.feesPayableBy || undefined,
          ...(isHeadTeacher ? { principalComment: detailsForm.principalComment } : {}),
        } : {
          remark: detailsForm.remark,
          principalComment: detailsForm.principalComment,
          feesOwed: detailsForm.feesOwed === "" ? undefined : Number(detailsForm.feesOwed),
          nextTermFees: detailsForm.nextTermFees === "" ? undefined : Number(detailsForm.nextTermFees),
          feesPayableBy: detailsForm.feesPayableBy || undefined,
        }),
      };
      await api(`${teachingView ? `results/${detailsTarget.id}/updateDetails?view=teaching` : `results/${detailsTarget.id}/updateDetails`}`, { method: "POST", body });
      setCards((old) => old.map((card) => (card.id === detailsTarget.id ? { ...card, ...body } : card)));
      setDetailsTarget(null);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setDetailsSaving(false);
    }
  }

  async function submitCardToAdmin(rc: ReportCard) {
    setSubmittingCardId(rc.id);
    try {
      const result = await api<{ teacherSubmittedAt?: string }>(`${teachingView ? `results/${rc.id}/submitToAdmin?view=teaching` : `results/${rc.id}/submitToAdmin`}`, { method: "POST" });
      const submittedAt = result.teacherSubmittedAt ?? new Date().toISOString();
      setCards((old) => old.map((card) => card.id === rc.id ? { ...card, teacherSubmittedAt: submittedAt } : card));
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSubmittingCardId(null);
    }
  }

  async function returnCardToTeacher(rc: ReportCard) {
    if (!window.confirm(`Return ${studentDisplayName(rc.student)}'s result to the class teacher for correction?`)) return;
    setSubmittingCardId(rc.id);
    try {
      await api(`results/${rc.id}/returnToTeacher`, { method: "POST" });
      setCards((old) => old.map((card) => card.id === rc.id ? { ...card, teacherSubmittedAt: null } : card));
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSubmittingCardId(null);
    }
  }

  function downloadClassResultsCsv(className: string, rows: ReportCard[]) {
    const subjects = Array.from(new Set(rows.flatMap((rc) => rc.items?.map((item) => item.subject.name) ?? []))).sort((a, b) => a.localeCompare(b));
    const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const header = ["School class", "Term", "Student", "Admission number", "Average (%)", "Position", ...subjects.flatMap((name) => [`${name} score`, `${name} grade`])];
    const lines = [header, ...rows.map((rc) => {
      const scoreBySubject = new Map((rc.items ?? []).map((item) => [item.subject.name, item]));
      return [className, rc.term?.name ?? "", studentDisplayName(rc.student), rc.student.admissionNumber ?? "", rc.average ?? "", rc.position ?? "", ...subjects.flatMap((name) => {
        const item = scoreBySubject.get(name);
        return [item?.total ?? "", item?.grade ?? ""];
      })];
    })].map((line) => line.map(quote).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", lines], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${className.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}-results.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function draftRemark(rc: ReportCard) {
    try {
      const d = await api<{ reply: string; source?: string }>("ai/remark", {
        method: "POST",
        body: {
          reportCardId: rc.id,
          studentName: `${rc.student.user.firstName} ${rc.student.user.lastName}`,
          className: rc.classGroup ? `${rc.classGroup.level.name} ${rc.classGroup.name}` : undefined,
          average: rc.average != null ? String(Number(rc.average).toFixed(1)) : undefined,
          grade: rc.average != null ? gradeFromScale(Number(rc.average), gradingScale) : undefined,
        },
      });
      setRemarkNotice(d.source === "score-based" ? "AI is temporarily unavailable. This draft uses the recorded score; please review it before saving." : null);
      // Open the same details editor pre-filled with the AI draft so the
      // reviewer can read/edit it (and everything else) before saving,
      // instead of a blind window.prompt.
      setDetailsForm(detailsFormFrom(rc, d.reply));
      setDetailsTarget(rc);
    } catch (e) {
      alert((e as Error).message);
    }
  }

  // Same idea as draftRemark, but fills the field in place while the
  // details modal is already open, rather than reopening it.
  async function draftClassTeacherComment() {
    if (!detailsTarget) return;
    try {
      const d = await api<{ reply: string; source?: string }>("ai/remark", {
        method: "POST",
        body: {
          reportCardId: detailsTarget.id,
          studentName: `${detailsTarget.student.user.firstName} ${detailsTarget.student.user.lastName}`,
          className: detailsTarget.classGroup ? `${detailsTarget.classGroup.level.name} ${detailsTarget.classGroup.name}` : undefined,
          average: detailsTarget.average != null ? String(Number(detailsTarget.average).toFixed(1)) : undefined,
          grade: detailsTarget.average != null ? gradeFromScale(Number(detailsTarget.average), gradingScale) : undefined,
        },
      });
      setRemarkNotice(d.source === "score-based" ? "AI is temporarily unavailable. This draft uses the recorded score; please review it before saving." : null);
      setDetailsForm((f) => ({ ...f, remark: d.reply.split(/(?<=[.!?])\s+/)[0] ?? d.reply }));
    } catch (e) {
      alert((e as Error).message);
    }
  }

  useEffect(() => {
    void section;
    api<{
      role: string;
      isHeadTeacher?: boolean;
      reportCards?: ReportCard[];
      classSubjects?: TeacherClassSubject[];
      classes?: ResultClassOption[];
      publishClasses?: ResultClassOption[];
      terms?: TermOption[];
      activeTermId?: string;
      config?: ResultConfig;
      submissions?: Record<string, SubStatus>;
      school?: ReportCardPdfSchool;
      reportCardConfig?: ReportCardPdfConfig;
      gradingScale?: ReportCardPdfGradeBand[];
    }>(resultsPath)
      .then((d) => {
        const nextCards = d.reportCards ?? [];
        const nextClasses = d.classes ?? [];
        const nextTerms = d.terms ?? [];
        setRole(d.role);
        setIsHeadTeacher(Boolean(d.isHeadTeacher));
        setCards(nextCards);
        setClassSubjects(d.classSubjects ?? []);
        setResultClasses(nextClasses);
        const nextPublishClasses = d.publishClasses ?? nextClasses;
        setPublishClasses(nextPublishClasses);
        setTerms(nextTerms);
        setActiveTermId(d.activeTermId ?? "");
        // The selected class must belong to the newly loaded section. Keeping
        // a Primary class ID after switching to Secondary leaves the select
        // pointing at a missing option and can prepare/filter the wrong arm.
        setCollateClassId((current) => nextClasses.some((group) => group.id === current) ? current : nextClasses[0]?.id ?? "");
        setCollateTermId((current) => nextTerms.some((term) => term.id === current) ? current : d.activeTermId || nextTerms[0]?.id || "");
        setPublishClassId((current) => nextPublishClasses.some((group) => group.id === current) ? current : nextPublishClasses[0]?.id ?? "");
        setPublishSection((current) => {
          const available = Array.from(new Set(nextPublishClasses.map((group) => group.section)));
          return available.includes(current) ? current : (available.includes(section ?? "") ? section! : available[0] ?? "");
        });
        setPublishTermId((current) => nextTerms.some((term) => term.id === current) ? current : d.activeTermId || nextTerms[0]?.id || "");
        setPublishSessionId((current) => nextTerms.some((term) => term.session.id === current) ? current : nextTerms[0]?.session.id ?? "");
        setPrintClassId((current) => !current || nextCards.some((card) => card.classGroupId === current) ? current : "");
        setPrintTermId((current) => !current || nextCards.some((card) => card.termId === current) ? current : "");
        setConfig(d.config ?? null);
        setSubmissions(d.submissions ?? {});
        setSchool(d.school ?? null);
        setReportCardConfig(d.reportCardConfig ?? null);
        setGradingScale(d.gradingScale ?? []);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [section, resultsPath]);

  async function openSheet(csId: string, termIdOverride?: string) {
    const termId = termIdOverride ?? activeTermId;
    if (!termId) {
      setRankMsg("No active term selected. Ask an admin to set the term in Settings.");
      return;
    }
    await changeEntrySheet(async () => {
      setRankMsg("");
      const response = await api<EntrySheet>("results/entrySheet", {
        method: "POST",
        body: { classSubjectId: csId, termId },
      });
      const data = {
        ...response,
        rows: [...response.rows].sort((a, b) =>
          a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }) ||
          (a.admissionNumber ?? "").localeCompare(b.admissionNumber ?? "", "en", { sensitivity: "base", numeric: true }),
        ),
      };
      lastSavedSheet.current = data;
      setAutoSaveStatus("idle");
      setSheet(data);
      setConfig(data.config);
    });
  }

  // Debounced auto-save: 1.5s after the last edit, persist every row's
  // current scores as a draft (submitted stays false — only the explicit
  // "Submit to admin" button locks them). Skipped for the load that just
  // populated the sheet, and once it's already submitted/locked.
  useEffect(() => {
    if (!sheet || sheet.submitted || sheet.rows === lastSavedSheet.current?.rows) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    const snapshot = sheet;
    autoSaveTimer.current = setTimeout(async () => {
      setAutoSaveStatus("saving");
      try {
        await queueScoreSave(snapshot);
        setAutoSaveStatus("saved");
      } catch (e) {
        setAutoSaveStatus("error");
        setError((e as Error).message || "Scores could not be saved. Try again.");
      }
    }, 1500);
    return () => {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet?.rows]);

  function setRow(r: EntryRow, comp: string, val: string) {
    if (!sheet || sheet.lockedComponents.includes(comp)) return;
    // Clamp to the component's admin-set maximum so what's stored always
    // matches what's displayed — previously only the computed CA/Exam
    // totals were capped server-side, while the raw per-component value
    // (e.g. typing 999 into a 10-mark component) was stored as-is.
    const max = sheet.config.components.find((c) => c.name === comp)?.max;
    const v = val === "" ? null : Math.max(0, Math.min(Number(val), max ?? Number(val)));
    setSheet({
      ...sheet,
      rows: sheet.rows.map((row) => (row.studentId === r.studentId ? { ...row, scores: { ...row.scores, [comp]: v } } : row)),
    });
  }

  async function submitSheet() {
    if (!sheet) return;
    setSaving(true);
    setError(null);
    setRankMsg("");
    try {
      // Flush the latest edits first (admin never enters scores directly, so
      // there's nothing of theirs to flush, and the endpoint rejects an
      // admin's call outright) — locking shouldn't race a teacher's
      // debounced auto-save and lock in stale (or no) scores.
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      if (role !== "ADMIN") {
        await saveQueue.current.catch(() => undefined);
        await queueScoreSave(sheet);
      }
      const res = await api<{ locked: string[]; fullyLocked: boolean }>("results/submitScores", { method: "POST", body: { classSubjectId: sheet.classSubject.id, termId: sheet.termId } });
      setSheet((s) => (s ? { ...s, submitted: res.fullyLocked, lockedComponents: [...new Set([...s.lockedComponents, ...res.locked])], rows: s.rows.map((r) => ({ ...r, submitted: res.fullyLocked })) } : s));
      setRankMsg("Locked.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  // Lock (or, for an admin, reopen) just one assessment component instead of
  // the whole subject — "assignments can be locked independently while tests
  // and exams remain open for progressive entry".
  async function lockComponent(name: string) {
    if (!sheet) return;
    setError(null);
    try {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      if (role !== "ADMIN") {
        await saveQueue.current.catch(() => undefined);
        await queueScoreSave(sheet);
      }
      const res = await api<{ locked: string[]; fullyLocked: boolean }>("results/submitScores", { method: "POST", body: { classSubjectId: sheet.classSubject.id, termId: sheet.termId, component: name } });
      setSheet((s) => (s ? { ...s, submitted: res.fullyLocked, lockedComponents: [...new Set([...s.lockedComponents, ...res.locked])] } : s));
      setRankMsg(`"${name}" locked.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function reopenComponent(name: string) {
    if (!sheet) return;
    setError(null);
    try {
      await api("results/reopenScores", { method: "POST", body: { classSubjectId: sheet.classSubject.id, termId: sheet.termId, component: name } });
      setSheet((s) => (s ? { ...s, submitted: false, lockedComponents: s.lockedComponents.filter((c) => c !== name) } : s));
      setRankMsg(`"${name}" reopened for editing.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // ---- Admin: config editor ----
  function openConfig() {
    if (!config) return;
    setDraft({ caCap: config.caCap, examCap: config.examCap, components: config.components.map((c) => ({ ...c })) });
    setConfigOpen(true);
  }

  async function saveConfig() {
    setSaving(true);
    setError(null);
    try {
      await api("results/saveConfig", {
        method: "POST",
        body: { section: section ?? "", caCap: draft.caCap, examCap: draft.examCap, components: draft.components.map((c, i) => ({ ...c, order: i })) },
      });
      setConfigOpen(false);
      const d = await api<{ config: ResultConfig }>(resultsPath);
      setConfig(d.config);
      setRankMsg("Result contents updated.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function reopenSubject(csId: string) {
    if (!activeTermId && terms.length) setActiveTermId(terms.find((t) => t.status === "ACTIVE")?.id ?? terms[0]?.id ?? "");
    const termId = activeTermId || terms[0]?.id || "";
    if (!termId) return alert("No term selected.");
    try {
      await api("results/reopenScores", { method: "POST", body: { classSubjectId: csId, termId } });
      setSubmissions((prev) => ({ ...prev, [csId]: { entered: prev[csId]?.entered ?? 0, total: prev[csId]?.total ?? 0, submitted: 0, allSubmitted: false } }));
      setRankMsg("Subject reopened — teachers can edit scores again.");
    } catch (e) {
      alert((e as Error).message);
    }
  }

  async function deleteSubjectScores(csId: string, subjectLabel: string) {
    if (!activeTermId && terms.length) setActiveTermId(terms.find((t) => t.status === "ACTIVE")?.id ?? terms[0]?.id ?? "");
    const termId = activeTermId || terms[0]?.id || "";
    if (!termId) return alert("No term selected.");
    if (!confirm(`Permanently delete all entered scores for ${subjectLabel} this term? This cannot be undone.`)) return;
    try {
      await api("results/deleteScores", { method: "POST", body: { classSubjectId: csId, termId } });
      setSubmissions((prev) => ({ ...prev, [csId]: { entered: 0, total: prev[csId]?.total ?? 0, submitted: 0, allSubmitted: false } }));
      setRankMsg("Subject scores deleted.");
    } catch (e) {
      alert((e as Error).message);
    }
  }

  async function publishStudent(rc: ReportCard) {
    if (!rc.termId) return;
    if (!confirm(`Publish the report card for ${studentDisplayName(rc.student)}?`)) return;
    try {
      await api("results/publishStudent", { method: "POST", body: { studentId: rc.student.id, termId: rc.termId } });
      loadData();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  async function collateClassResults() {
    if (!collateClassId || !collateTermId) return alert("Choose a class and term first.");
    setCollating(true);
    try {
      const result = await api<{ count: number }>("results/collate", { method: "POST", body: { classGroupId: collateClassId, termId: collateTermId } });
      setRankMsg(`${result.count} report cards prepared. Teachers can now complete class comments in Results.`);
      await loadData();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setCollating(false);
    }
  }

  async function publishResultsInScope() {
    if (publishScope === "SESSION" ? !publishSessionId : !publishTermId) return alert(publishScope === "SESSION" ? "Choose an academic session first." : "Choose a term first.");
    const targetClasses = publishScope === "CLASS"
      ? publishClasses.filter((group) => group.id === publishClassId)
      : publishScope === "SECTION"
        ? publishClasses.filter((group) => group.section === publishSection)
        : publishClasses;
    const includedCount = targetClasses.reduce((total, group) => total + (group.students ?? []).filter((student) => !excludedStudentIds.includes(student.id)).length, 0);
    if (!targetClasses.length) return alert("There are no classes in this publishing scope.");
    if (!includedCount) return alert("Include at least one student before publishing.");
    const scopeLabel = publishScope === "CLASS" ? targetClasses[0]?.name ?? "selected class" : publishScope === "SECTION" ? `${publishSection} section` : "all assigned sections";
    if (!confirm(`Publish results for ${includedCount} student${includedCount === 1 ? "" : "s"} in ${scopeLabel}?`)) return;
    setBulkPublishing(true);
    try {
      const result = await api<{ published: number; classes: number; students: number }>("results/bulkPublish", {
        method: "POST",
        body: {
          scope: publishScope,
          ...(publishScope === "SESSION" ? { sessionId: publishSessionId } : { termId: publishTermId }),
          ...(publishScope === "CLASS" ? { classGroupId: publishClassId } : {}),
          ...(publishScope === "SECTION" ? { section: publishSection } : {}),
          excludedStudentIds,
        },
      });
      setRankMsg(`Published ${result.published} report card${result.published === 1 ? "" : "s"} for ${result.students} student${result.students === 1 ? "" : "s"} across ${result.classes} class${result.classes === 1 ? "" : "es"}.`);
      await loadData();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBulkPublishing(false);
    }
  }

  async function loadData() {
    try {
      const d = await api<{ reportCards?: ReportCard[]; config?: ResultConfig; submissions?: Record<string, SubStatus> }>(resultsPath);
      setCards(d.reportCards ?? []);
      setConfig(d.config ?? null);
      setSubmissions(d.submissions ?? {});
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (loading) return <Spinner size={28} />;

  const displayedCards = cards.filter((rc) => (!printClassId || rc.classGroupId === printClassId) && (!printTermId || rc.termId === printTermId));
  const printClasses = Array.from(new Map(cards.filter((rc) => rc.classGroupId && rc.classGroup).map((rc) => [rc.classGroupId!, rc.classGroup!])).entries());
  const printTerms = Array.from(new Map(cards.filter((rc) => rc.termId && rc.term).map((rc) => [rc.termId!, rc.term!])).entries());
  const cardsByClass = Array.from(
    displayedCards.reduce((map, rc) => {
      const className = rc.classGroup ? `${rc.classGroup.level.name} ${rc.classGroup.name}` : "Unassigned";
      const list = map.get(className) ?? [];
      list.push(rc);
      map.set(className, list);
      return map;
    }, new Map<string, ReportCard[]>()),
  ).sort(([a], [b]) => classNameCompare(a, b));

  const submissionRows: SubmissionRow[] = [];
  for (const cs of classSubjects) {
    const status = submissions[cs.id] ?? { entered: 0, submitted: 0, total: cs.classGroup.students.length, allSubmitted: false };
    submissionRows.push({ classSubjectId: cs.id, subjectName: cs.subject.name, className: `${cs.classGroup.level.name} ${cs.classGroup.name}`, status });
  }
  const submissionsByClass = Array.from(
    submissionRows.reduce((map, row) => {
      const list = map.get(row.className) ?? [];
      list.push(row);
      map.set(row.className, list);
      return map;
    }, new Map<string, SubmissionRow[]>()),
  ).sort(([a], [b]) => classNameCompare(a, b));

  const publicationClasses = publishScope === "CLASS"
    ? publishClasses.filter((group) => group.id === publishClassId)
    : publishScope === "SECTION"
      ? publishClasses.filter((group) => group.section === publishSection)
      : publishClasses;
  const publicationStudents = publicationClasses.flatMap((group) => (group.students ?? []).map((student) => ({ ...student, className: group.name })));
  const publicationSections = Array.from(new Set(publishClasses.map((group) => group.section)));
  const publicationIncludedCount = publicationStudents.filter((student) => !excludedStudentIds.includes(student.id)).length;
  const publicationSessions = Array.from(new Map(terms.map((term) => [term.session.id, term.session.name])).entries());
  const publicationSessionTerms = terms.filter((term) => term.session.id === publishSessionId);

  return (
    <div className="portal-results">
      <PageHeader
        title={role === "PARENT" ? "Results & Report Cards" : role === "STUDENT" ? "My Results" : "Results"}
        subtitle={
          role === "PARENT"
            ? "Your children's published term report cards."
            : role === "STUDENT"
              ? "Your published term report cards."
              : role === "TEACHER"
                ? "Class teachers: add report-card comments and submit them here. Enter subject scores from My Subjects."
                : "Review, prepare and publish student results."
        }
        actions={
          role === "ADMIN" || role === "OWNER" ? (
            <div style={{ display: "flex", gap: 8 }}>
              <Button variant="outline" onClick={openBuilder}>
                Report card builder
              </Button>
              <Button variant="outline" onClick={openConfig}>
                Configure result contents
              </Button>
            </div>
          ) : undefined
        }
      />

      {(role === "ADMIN" || role === "OWNER") && (
        <Card title="Prepare class report cards" style={{ marginBottom: 24 }}>
          <p style={{ marginTop: 0, color: "var(--duga-muted)" }}>
            Select a class and term, then prepare report cards from the saved subject scores. The class teacher can then add comments and submit them here for admin review.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12, alignItems: "end" }}>
            <Field label="Class">
              <Select value={collateClassId} onChange={(event) => setCollateClassId(event.target.value)}>
                {resultClasses.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.section}</option>)}
              </Select>
            </Field>
            <Field label="Term">
              <Select value={collateTermId} onChange={(event) => setCollateTermId(event.target.value)}>
                {terms.map((term) => <option key={term.id} value={term.id}>{term.name} · {term.session.name}</option>)}
              </Select>
            </Field>
            <Button variant="accent" loading={collating} disabled={!resultClasses.length || !terms.length} onClick={collateClassResults}>
              Prepare class results
            </Button>
          </div>
          {rankMsg && <Alert tone="info">{rankMsg}</Alert>}
        </Card>
      )}

      {(role === "ADMIN" || role === "OWNER") && (
        <Card title="Publish results" style={{ marginBottom: 24 }}>
          <p style={{ marginTop: 0, color: "var(--duga-muted)" }}>
            Publish one class or section for a term, or publish all terms in an academic session. All active students are included by default; uncheck anyone whose result should be held back.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 12, alignItems: "end" }}>
            <Field label="Publish scope">
              <Select value={publishScope} onChange={(event) => setPublishScope(event.target.value as "CLASS" | "SECTION" | "SESSION")}>
                <option value="CLASS">One class</option>
                <option value="SECTION">Entire section</option>
                <option value="SESSION">All assigned sections</option>
              </Select>
            </Field>
            {publishScope === "CLASS" && (
              <Field label="Class">
                <Select value={publishClassId} onChange={(event) => setPublishClassId(event.target.value)}>
                  {publishClasses.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.section}</option>)}
                </Select>
              </Field>
            )}
            {publishScope === "SECTION" && (
              <Field label="Section">
                <Select value={publishSection} onChange={(event) => setPublishSection(event.target.value)}>
                  {publicationSections.map((name) => <option key={name} value={name}>{name}</option>)}
                </Select>
              </Field>
            )}
            {publishScope === "SESSION" ? (
              <Field label="Academic session">
                <Select value={publishSessionId} onChange={(event) => setPublishSessionId(event.target.value)}>
                  {publicationSessions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </Select>
              </Field>
            ) : (
              <Field label="Term">
                <Select value={publishTermId} onChange={(event) => setPublishTermId(event.target.value)}>
                  {terms.map((term) => <option key={term.id} value={term.id}>{term.name} · {term.session.name}</option>)}
                </Select>
              </Field>
            )}
          </div>
          <div style={{ marginTop: 16, border: "1px solid var(--duga-border, #d7dee8)", borderRadius: 10, overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "10px 12px", background: "var(--duga-surface-2, #f4f6f9)", fontWeight: 700 }}>
              <span>Students to publish</span>
              <span>{publicationIncludedCount} of {publicationStudents.length} included</span>
            </div>
            <div style={{ maxHeight: 260, overflowY: "auto", padding: "4px 12px" }}>
              {publicationStudents.length ? publicationStudents.map((student) => {
                const excluded = excludedStudentIds.includes(student.id);
                const checkedTermIds = publishScope === "SESSION" ? publicationSessionTerms.map((term) => term.id) : [publishTermId];
                const alreadyPublished = cards.some((card) => card.student.id === student.id && checkedTermIds.includes(card.termId ?? "") && card.isPublished);
                return (
                  <label key={student.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 2px", borderBottom: "1px solid var(--duga-border, #e7ebf0)", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={!excluded}
                      onChange={(event) => setExcludedStudentIds((current) => event.target.checked ? current.filter((id) => id !== student.id) : [...current, student.id])}
                    />
                    <span style={{ flex: 1, minWidth: 0 }}>{student.name} <span style={{ color: "var(--duga-muted)", fontSize: 12 }}>· {student.className}</span></span>
                    {alreadyPublished && <Badge tone="success">Already published</Badge>}
                    {excluded && <Badge tone="warning">Excluded</Badge>}
                  </label>
                );
              }) : <p style={{ color: "var(--duga-muted)" }}>No active students in this scope.</p>}
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
            <small style={{ color: "var(--duga-muted)" }}>Previously published results stay visible if a student is excluded from a later publish.</small>
            <Button variant="accent" loading={bulkPublishing} disabled={(publishScope === "SESSION" ? !publishSessionId : !publishTermId) || !publicationStudents.length || !publicationIncludedCount} onClick={publishResultsInScope}>
              Publish {publicationIncludedCount} result{publicationIncludedCount === 1 ? "" : "s"}
            </Button>
          </div>
          {rankMsg && <div style={{ marginTop: 12 }}><Alert tone="info">{rankMsg}</Alert></div>}
        </Card>
      )}

      {/* Admin/owner review subject scores from the submissions overview. */}
      {(role === "ADMIN" || role === "OWNER") && sheet && (
        <Card
          title={`${sheet.classSubject.subject} — ${sheet.classSubject.class}`}
          actions={
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {role === "OWNER" && autoSaveStatus === "saving" && <Badge tone="info">Saving scores…</Badge>}
              {role === "OWNER" && autoSaveStatus === "saved" && <Badge tone="success">Saved</Badge>}
              {role === "OWNER" && autoSaveStatus === "error" && <Badge tone="danger">Save failed</Badge>}
              {(role === "ADMIN" || role === "OWNER") && (
                sheet.submitted ? (
                  <Badge tone="success">Fully locked</Badge>
                ) : (
                  <Button variant="accent" size="sm" onClick={submitSheet} disabled={saving || sheetLoading}>
                    {saving ? "Locking…" : "Lock all"}
                  </Button>
                )
              )}
              <Button variant="outline" size="sm" disabled={sheetLoading} onClick={() => downloadScoreFile(sheet)}>Download Excel CSV</Button>
              <Button variant="outline" size="sm" disabled={sheetLoading} onClick={() => { void changeEntrySheet(() => setSheet(null)); }}>Close</Button>
            </div>
          }
          style={{ marginBottom: 24 }}
        >
          {rankMsg && <Alert tone={rankMsg.includes("Saved") || rankMsg.includes("Submitted") || rankMsg.includes("updated") ? "success" : "info"}>{rankMsg}</Alert>}
          {sheetLoading ? (
            <Spinner size={24} />
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="duga-table" style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Student</th>
                    {sheet.config.components.map((c) => {
                      const isLocked = sheet.lockedComponents.includes(c.name);
                      return (
                        <th key={c.name} style={{ width: 84 }} title={`Max ${c.max}`}>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                            <span>{c.name} {c.category === "EXAM" ? `(${c.max})` : ""}</span>
                            {isLocked ? (
                              <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                <span style={{ fontSize: 10, fontWeight: 700, color: "var(--duga-muted)" }}>🔒 Locked</span>
                                {(role === "ADMIN" || role === "OWNER") && (
                                  <button className="duga-btn duga-btn--sm duga-btn--ghost" style={{ fontSize: 10, padding: "0 4px" }} onClick={() => reopenComponent(c.name)}>
                                    Reopen
                                  </button>
                                )}
                              </span>
                            ) : (
                              (role === "ADMIN" || role === "OWNER") && (
                                <button className="duga-btn duga-btn--sm duga-btn--ghost" style={{ fontSize: 10, padding: "0 4px" }} onClick={() => lockComponent(c.name)}>
                                  Lock
                                </button>
                              )
                            )}
                          </div>
                        </th>
                      );
                    })}
                    <th>Total</th>
                    {sheet.showTeacherRemarks && <th style={{ minWidth: 160 }}>Remark</th>}
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows.map((r, i) => {
                    const totals = computeTotals(r, sheet.config);
                    return (
                      <tr key={r.studentId}>
                        <td>{i + 1}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.name}</div>
                          <div style={{ fontSize: 12, color: "var(--duga-muted)" }}>{r.admissionNumber ?? ""}</div>
                          {r.blocked && (
                            <div title={r.blockedReason ?? "Blocked by admin"} style={{ marginTop: 3 }}>
                              <Badge tone="danger">🔒 Result entry blocked</Badge>
                            </div>
                          )}
                        </td>
                        {sheet.config.components.map((c) => (
                          <td key={c.name}>
                            <input
                              type="number"
                              step="any"
                              min={0}
                              max={c.max}
                              disabled={sheet.lockedComponents.includes(c.name) || r.blocked}
                              style={{ width: "100%", padding: "6px 8px", border: "1px solid var(--duga-border)", borderRadius: 8, fontSize: 14 }}
                              value={r.scores[c.name] ?? ""}
                              onChange={(e) => setRow(r, c.name, e.target.value)}
                            />
                          </td>
                        ))}
                        <td style={{ fontWeight: 700 }}>{totals.total || "—"}</td>
                        {sheet.showTeacherRemarks && <td>
                          <span aria-label={`Grade-based remark for ${r.name}`}>
                            {Object.values(r.scores).some((value) => typeof value === "number" && Number.isFinite(value))
                              ? remarkForScore(totals.total, gradingScale) || "—"
                              : "—"}
                          </span>
                        </td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div style={{ marginTop: 10, fontSize: 12.5, color: "var(--duga-muted)" }}>
                CA ties at {sheet.config.caCap} across its components; Exam at {sheet.config.examCap}. Lock a component independently, or reopen one already locked — the rest stay untouched either way.
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Admin submissions overview — grouped by class rather than one long
          flat table of every class×subject combination in the school. */}
      {(role === "ADMIN" || role === "OWNER") && submissionRows.length > 0 && (
        <Card title={`Subject submissions (${submissionsByClass.length} classes)`} style={{ marginBottom: 24 }}>
          {submissionsByClass.map(([className, rows]) => {
            const fullySubmitted = rows.filter((r) => r.status.allSubmitted).length;
            return (
              <details key={className} open={submissionsByClass.length <= 3} style={{ marginBottom: 10 }}>
                <summary
                  style={{
                    cursor: "pointer",
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "var(--duga-surface-2, #f4f6f9)",
                    fontWeight: 700,
                    fontSize: 14,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  {className}
                  <span style={{ fontWeight: 400, fontSize: 12.5, color: "var(--duga-muted)" }}>
                    {rows.length} subject{rows.length === 1 ? "" : "s"}
                  </span>
                  <Badge tone={fullySubmitted === rows.length ? "success" : fullySubmitted > 0 ? "warning" : "neutral"}>
                    {fullySubmitted}/{rows.length} fully submitted
                  </Badge>
                </summary>
                <div style={{ marginTop: 8 }}>
                  <Table headers={["Subject", "Entered", "Submitted", ""]}>
                    {rows.map((row) => {
                      const pct = row.status.total > 0 ? Math.round((row.status.entered / row.status.total) * 100) : 0;
                      return (
                        <tr key={row.classSubjectId}>
                          <td>{row.subjectName}</td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 110 }}>
                              <div style={{ flex: 1 }}><ProgressBar pct={pct} /></div>
                              <span style={{ fontSize: 12, color: "var(--duga-muted)", whiteSpace: "nowrap" }}>{row.status.entered}/{row.status.total}</span>
                            </div>
                          </td>
                          <td>
                            <Badge tone={row.status.allSubmitted ? "success" : row.status.submitted > 0 ? "warning" : "neutral"}>
                              {row.status.allSubmitted ? "All submitted" : `${row.status.submitted}/${row.status.total} submitted`}
                            </Badge>
                          </td>
                          <td>
                            <div style={{ display: "flex", gap: 6 }}>
                              {row.status.entered > 0 && (
                                <Button size="sm" variant="outline" disabled={sheetLoading} onClick={() => openSheet(row.classSubjectId, activeTermId)}>View</Button>
                              )}
                              {row.status.submitted > 0 && (
                                <Button size="sm" variant="ghost" onClick={() => reopenSubject(row.classSubjectId)}>Reopen</Button>
                              )}
                              {row.status.entered > 0 && (
                                <Button size="sm" variant="danger" onClick={() => deleteSubjectScores(row.classSubjectId, row.subjectName)}>Delete</Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </Table>
                </div>
              </details>
            );
          })}
        </Card>
      )}

      {/* Students / parents */}
      {role === "STUDENT" || role === "PARENT" ? (
        cards.length === 0 ? (
          <EmptyState title="No report cards yet" hint="Published report cards will appear here." />
        ) : (
          cards.map((rc) => (
            <Card key={rc.id} title={studentDisplayName(rc.student)} style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", gap: 16, marginBottom: 12 }}>
                {rc.student.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={rc.student.photoUrl} alt={studentDisplayName(rc.student)} style={{ width: 64, height: 64, borderRadius: "50%", objectFit: "cover", border: "2px solid var(--duga-border)", flexShrink: 0 }} />
                ) : (
                  <div style={{ width: 64, height: 64, borderRadius: "50%", background: "linear-gradient(135deg, var(--duga-primary), var(--duga-gold))", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700, flexShrink: 0 }}>
                    {`${(rc.student.user.lastName[0] ?? "")}${(rc.student.user.firstName[0] ?? "")}`.toUpperCase()}
                  </div>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <Badge tone="info">{rc.term?.name}</Badge>
                  <Badge tone={rc.access === "granted" ? "success" : "warning"}>
                    {rc.access === "granted" ? "Unlocked" : "Locked"}
                  </Badge>
                  {rc.average !== null && <Badge tone="accent">Average: {Number(rc.average).toFixed(1)}</Badge>}
                  {rc.position !== null && <Badge tone="neutral">Position: {rc.position}</Badge>}
                </div>
              </div>
              {rc.access === "locked" ? (
                <Alert tone="warning">{rc.gatedReason ?? "Results are locked until fees are cleared."}</Alert>
              ) : (
                <Table headers={["Subject", "CA", "Exam", "Total", "Grade"]}>
                  {(rc.items ?? []).map((i) => (
                    <tr key={i.id}>
                      <td>{i.subject.name}</td>
                      <td>{i.ca ?? "—"}</td>
                      <td>{i.exam ?? "—"}</td>
                      <td>{i.total ?? "—"}</td>
                      <td>
                        <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 999, fontWeight: 700, fontSize: 12.5, background: gradeBandColor(i.total, gradingScale) ?? "var(--duga-chip-bg, #eee)" }}>
                          {i.grade ?? "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              {rc.access === "granted" && (
                <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Button size="sm" onClick={() => viewSheet(rc)}><Icon name="results" size={14} /> View report sheet</Button>
                  <Button size="sm" variant="outline" loading={downloadingId === rc.id} onClick={() => downloadPdf(rc)}>Download PDF</Button>
                </div>
              )}
            </Card>
          ))
        )
      ) : cards.length === 0 ? (
        role === "TEACHER" ? (
          <EmptyState title="Class report cards are not ready yet" hint="Ask the admin to prepare this class and term from the “Prepare class report cards” panel in Results. Once prepared, your students will appear here for comments and submission." />
        ) : (
          <EmptyState title="No report cards prepared yet" hint="Choose a class and term above, then prepare the class results for review." />
        )
      ) : (
        <Card title={role === "TEACHER" ? "My class's results — every student, every term" : undefined}>
          <div className="duga-form-grid" style={{ display: "grid", gap: 10, alignItems: "end", marginBottom: 12 }}>
            <Field label="Filter by class"><Select value={printClassId} onChange={(e) => setPrintClassId(e.target.value)}><option value="">All classes</option>{printClasses.map(([id, group]) => <option key={id} value={id}>{group.level.name} {group.name}</option>)}</Select></Field>
            <Field label="Filter by term"><Select value={printTermId} onChange={(e) => setPrintTermId(e.target.value)}><option value="">All terms</option>{printTerms.map(([id, term]) => <option key={id} value={id}>{term.name}</option>)}</Select></Field>
          </div>
          {cardsByClass.map(([className, rows]) => {
            const publishedCount = rows.filter((rc) => rc.isPublished).length;
            return (
              <details key={className} open={cardsByClass.length <= 3} style={{ marginBottom: 10 }}>
                <summary
                  style={{
                    cursor: "pointer",
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "var(--duga-surface-2, #f4f6f9)",
                    fontWeight: 700,
                    fontSize: 14,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  {className}
                  <span style={{ fontWeight: 400, fontSize: 12.5, color: "var(--duga-muted)" }}>
                    {(() => { const n = new Set(rows.map((r) => r.student.id)).size; return `${n} student${n === 1 ? "" : "s"}${rows.length !== n ? ` · ${rows.length} report cards` : ""}`; })()}
                  </span>
                  <Badge tone={publishedCount === rows.length ? "success" : publishedCount > 0 ? "warning" : "neutral"}>
                    {publishedCount}/{rows.length} published
                  </Badge>
                </summary>
                {(role === "ADMIN" || role === "OWNER") && (
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                    <Button size="sm" variant="outline" onClick={() => downloadClassResultsCsv(className, rows)}>
                      Download class results (CSV)
                    </Button>
                  </div>
                )}
                {(role === "ADMIN" || role === "OWNER") && (
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
                    <Button size="sm" variant="outline" loading={downloadingClass === className} onClick={() => downloadClassPdf(className, rows)}>
                      Download class results (PDF)
                    </Button>
                  </div>
                )}
                <div style={{ marginTop: 8 }}>
                  <Table headers={["Student", "Term", "Average", "Position", "Status", ""]}>
                    {rows.map((rc) => (
                      <tr key={rc.id}>
                        <td>{studentDisplayName(rc.student)}</td>
                        <td>{rc.term?.name}</td>
                        <td>{rc.average !== null ? Number(rc.average).toFixed(1) : "—"}</td>
                        <td>{rc.position ?? "—"}</td>
                        <td>
                          <Badge tone={rc.isPublished ? "success" : rc.teacherSubmittedAt ? "info" : "neutral"}>
                            {rc.isPublished ? "Published" : rc.teacherSubmittedAt ? "Ready for review" : "Draft"}
                          </Badge>
                        </td>
                        <td>
                          <div className="results-row-actions">
                            <Button size="sm" onClick={() => viewSheet(rc)}>View</Button>
                            {role !== "TEACHER" && <Button size="sm" variant="outline" loading={downloadingId === rc.id} onClick={() => downloadPdf(rc)}>PDF</Button>}
                            {!rc.isPublished && (role === "ADMIN" || role === "OWNER") && rc.termId && (
                              <Button size="sm" variant="accent" onClick={() => publishStudent(rc)}>Publish</Button>
                            )}
                            {(role === "ADMIN" || role === "OWNER" || (role === "TEACHER" && (rc.isFormTeacher || isHeadTeacher))) && <Button size="sm" variant="ghost" onClick={() => openDetails(rc)}>{role === "TEACHER" ? "Teacher's comment" : "Comments & fees"}</Button>}
                            {role !== "TEACHER" && <Button size="sm" variant="outline" onClick={() => draftRemark(rc)}>Draft remark</Button>}
                            {role === "TEACHER" && rc.isFormTeacher && (rc.teacherSubmittedAt
                              ? <Badge tone="info">Submitted — locked for editing</Badge>
                              : <Button size="sm" variant="accent" loading={submittingCardId === rc.id} onClick={() => submitCardToAdmin(rc)}>Submit to admin</Button>
                            )}
                            {(role === "ADMIN" || role === "OWNER") && !rc.isPublished && rc.teacherSubmittedAt && (
                              <Button size="sm" variant="outline" loading={submittingCardId === rc.id} onClick={() => returnCardToTeacher(rc)}>Return to teacher</Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </details>
            );
          })}
        </Card>
      )}

      {/* Admin: configure result contents */}
      {configOpen && config && (
        <Card
          title="Configure result contents"
          className="results-config-card"
          style={{ marginTop: 20 }}
          actions={
            <div style={{ display: "flex", gap: 8 }}>
              <Button variant="ghost" size="sm" onClick={() => setConfigOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={saveConfig} loading={saving}>Save</Button>
            </div>
          }
        >
          <p className="results-config-note">{section ? `Editing ${section} results.` : "Editing the school-wide default."}</p>
          <div className="duga-form-grid" style={{ marginTop: 14 }}>
            <Field label="CA ceiling (max)" hint="Maximum CA total.">
              <Input type="number" min={0} value={String(draft.caCap)} onChange={(e) => setDraft({ ...draft, caCap: Number(e.target.valueAsNumber ?? 0) })} />
            </Field>
            <Field label="Exam ceiling (max)" hint="Maximum exam total.">
              <Input type="number" min={0} value={String(draft.examCap)} onChange={(e) => setDraft({ ...draft, examCap: Number(e.target.valueAsNumber ?? 0) })} />
            </Field>
          </div>
          <div style={{ fontWeight: 700, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--duga-muted)", marginTop: 16, marginBottom: 8 }}>
            Components
          </div>
          {draft.components.map((c, idx) => (
            <div key={idx} className="results-component-row">
              <Input aria-label="Component name" value={c.name} placeholder="Name (e.g. CA2)" onChange={(e) => setDraft({ ...draft, components: draft.components.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)) })} />
              <Select value={c.category} onChange={(e) => setDraft({ ...draft, components: draft.components.map((x, i) => (i === idx ? { ...x, category: e.target.value as "CA" | "EXAM" } : x)) })}>
                <option value="CA">CA</option>
                <option value="EXAM">Exam</option>
              </Select>
              <Input aria-label="Component maximum score" type="number" min={0} value={String(c.max)} onChange={(e) => setDraft({ ...draft, components: draft.components.map((x, i) => (i === idx ? { ...x, max: Number(e.target.valueAsNumber ?? 0) } : x)) })} />
              <Button variant="ghost" size="sm" onClick={() => setDraft({ ...draft, components: draft.components.filter((_, i) => i !== idx) })}>Remove</Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDraft({ ...draft, components: [...draft.components, { name: "", category: "CA", max: 10, order: draft.components.length }] })}
          >
            Add component
          </Button>
          {draft.components.some((c) => !c.name) && <Alert tone="warning">Name every component before saving.</Alert>}
        </Card>
      )}

      {/* Admin: report card visual builder — which sections render on the PDF */}
      {builderOpen && builderDraft && (
        <Card
          title="Report card builder"
          className="results-builder-card"
          style={{ marginTop: 20 }}
          actions={
            <div style={{ display: "flex", gap: 8 }}>
              <Button variant="outline" size="sm" onClick={previewBuilder} loading={previewing}>Preview</Button>
              <Button variant="ghost" size="sm" onClick={() => { setBuilderOpen(false); closePreview(); }}>Cancel</Button>
              <Button size="sm" onClick={saveBuilder} loading={builderSaving}>Save</Button>
            </div>
          }
        >
          <p className="results-config-note">School branding, term columns, score limits, and grading scale are applied automatically.</p>
          <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap", marginTop: 14 }}>
            <Field label="Preview as">
              <Select value={String(previewTerm)} onChange={(e) => setPreviewTerm(Number(e.target.value))}>
                <option value="1">1st term (1ST column)</option>
                <option value="2">2nd term (1ST + 2ND)</option>
                <option value="3">3rd term (1ST + 2ND + 3RD)</option>
              </Select>
            </Field>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 10, marginTop: 14 }}>
            {([
              ["showCognitive", "Subjects & scores table"],
              ["showPsychomotor", "Affective & psychomotor grades (when graded)"],
              ["showAttendance", "Attendance (days present)"],
              ["showFees", "Outstanding / next term's fees"],
              ["showLogo", "School logo"],
              ["showWatermark", "Faint school crest watermark"],
            ] as const).map(([key, label]) => (
              <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={builderDraft[key]}
                  onChange={(e) => setBuilderDraft({ ...builderDraft, [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="results-config-note">Signatures come from staff profiles.</p>
          {previewUrl && (
            <div style={{ marginTop: 18 }}>
              <div style={{ fontWeight: 700, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--duga-muted)", marginBottom: 8 }}>
                Preview (sample data)
              </div>
              <div className="rc-sheet-view">
                <a href={previewUrl} target="_blank" rel="noopener noreferrer" title="Open full size">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={previewUrl} alt="Report sheet preview" />
                </a>
              </div>
            </div>
          )}
        </Card>
      )}

      {viewing && (
        <Modal
          open
          onClose={closeViewer}
          title={`Report sheet — ${studentDisplayName(viewing.rc.student)}${viewing.rc.term ? ` · ${viewing.rc.term.name}` : ""}`}
          wide
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button variant="ghost" onClick={closeViewer}>Close</Button>
              {role !== "TEACHER" && <Button loading={downloadingId === viewing.rc.id} onClick={() => downloadPdf(viewing.rc)}>Download PDF</Button>}
            </div>
          }
        >
          {viewing.url ? (
            <div className="rc-sheet-view">
              {role === "TEACHER" ? (
                // Teacher view stays inside the portal with no download/open link.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={viewing.url} alt={`Report sheet for ${studentDisplayName(viewing.rc.student)}`} draggable={false} onContextMenu={(event) => event.preventDefault()} />
              ) : (
                <a href={viewing.url} target="_blank" rel="noopener noreferrer" title="Open full size">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={viewing.url} alt={`Report sheet for ${studentDisplayName(viewing.rc.student)}`} />
                </a>
              )}
            </div>
          ) : (
            <div style={{ display: "grid", placeItems: "center", padding: "60px 0", gap: 12, color: "var(--duga-muted)" }}>
              <Spinner size={26} />
              Preparing the report sheet…
            </div>
          )}
        </Modal>
      )}

      {detailsTarget && (
        <Modal
          open
          onClose={() => setDetailsTarget(null)}
          title={`${role === "TEACHER" ? "Class teacher details" : "Comments & fees"} — ${studentDisplayName(detailsTarget.student)}`}
          wide
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button variant="ghost" onClick={() => setDetailsTarget(null)}>{role === "TEACHER" && detailsTarget.teacherSubmittedAt ? "Close" : "Cancel"}</Button>
              {!(role === "TEACHER" && detailsTarget.teacherSubmittedAt) && <Button onClick={saveDetails} loading={detailsSaving}>Save</Button>}
            </div>
          }
        >
          {remarkNotice && <Alert tone="info">{remarkNotice}</Alert>}
          {role !== "TEACHER" && <>
            {Object.keys(detailsTarget.coCurricular ?? {}).length > 0 && <Field label="Psychomotor & affective domain">
              {Object.entries(detailsTarget.coCurricular ?? {}).map(([trait, grade]) => <div key={trait}>{trait}: {grade}</div>)}
            </Field>}
            {Object.keys(detailsTarget.psychomotor ?? {}).length > 0 && <Field label="Behavioral assessment">
              {Object.entries(detailsTarget.psychomotor ?? {}).map(([trait, grade]) => <div key={trait}>{trait}: {grade}</div>)}
            </Field>}
          </>}
          {(role !== "TEACHER" || detailsTarget.isFormTeacher) && <Field
            label="Class Teacher's Comment"
            hint={detailsTarget.formMasterName ? `Signed by ${detailsTarget.formMasterName}.` : "Assign a form teacher to add their signature."}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <Textarea rows={2} readOnly={role === "TEACHER" && Boolean(detailsTarget.teacherSubmittedAt)} value={detailsForm.remark} onChange={(e) => setDetailsForm({ ...detailsForm, remark: e.target.value })} style={{ flexGrow: 1 }} />
              {!(role === "TEACHER" && detailsTarget.teacherSubmittedAt) && <Button variant="outline" size="sm" onClick={draftClassTeacherComment}>Draft with AI</Button>}
            </div>
          </Field>}
          {(role !== "TEACHER" || isHeadTeacher) && <>
            <Field
              label={`${detailsTarget.principalDesignation || "Head Teacher"}'s Comment`}
              hint={`Automatically updated from the latest scores and grading key.${detailsTarget.principalName ? ` Signed by ${detailsTarget.principalName}.` : " Assign the Principal/Head Teacher duty to a staff member to add the signatory."}`}
            >
              <Textarea rows={2} readOnly value={detailsForm.principalComment} />
            </Field>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 10 }}>
              <Field label="Fees owed (₦)" hint="Auto-computed from this term's invoice; override if needed.">
                <Input type="number" min={0} value={detailsForm.feesOwed} onChange={(e) => setDetailsForm({ ...detailsForm, feesOwed: e.target.value })} />
              </Field>
              <Field label="Next term's fees (₦)" hint="Auto-computed from next term's fee structure.">
                <Input type="number" min={0} value={detailsForm.nextTermFees} onChange={(e) => setDetailsForm({ ...detailsForm, nextTermFees: e.target.value })} />
              </Field>
              <Field label="Resumption date" hint="Pre-filled from the next term when available; enter or correct it here if needed.">
                <Input type="date" value={detailsForm.feesPayableBy} onChange={(e) => setDetailsForm({ ...detailsForm, feesPayableBy: e.target.value })} />
              </Field>
            </div>
          </>}
          {role === "TEACHER" && detailsTarget.isFormTeacher && <Field label="Resumption date" hint="Filled automatically when available. Enter or correct it if the next term date has not been configured yet.">
            <Input type="date" readOnly={Boolean(detailsTarget.teacherSubmittedAt)} value={detailsForm.feesPayableBy} onChange={(e) => setDetailsForm({ ...detailsForm, feesPayableBy: e.target.value })} />
          </Field>}
        </Modal>
      )}
    </div>
  );
}
