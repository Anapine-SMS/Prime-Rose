// Builds the school's A4 "Academic Report Sheet" — the exact layout of the
// sheet Prime Rose Academy / Unicorn Cosmopolitan College print (logo left,
// school details right, pupil details + passport, the cognitive-domain score
// table with class report and termly columns, comments, grading key,
// averages, resumption date and the termly performance chart). The sheet's
// real HTML/CSS is rendered off-screen and snapshotted with html2canvas into
// a jsPDF page, because hand-drawn jsPDF shapes can't reproduce grid layout
// or exact typography.
//
// The sheet adapts to where the report sits in the session:
//   1st term  -> TERM columns: 1ST
//   2nd term  -> TERM columns: 1ST, 2ND
//   3rd term  -> TERM columns: 1ST, 2ND, 3RD
// and to the section it belongs to (Prime Rose Academy for primary/nursery,
// Unicorn Cosmopolitan College for secondary): name, logo, "Pupil"/"Student"
// and "Head teacher"/"Principal" wording all follow the section.

import type { jsPDF as JsPDFType } from "jspdf";

export interface ReportCardPdfSchool {
  name: string;
  shortName: string;
  address: string | null;
  phone?: string | null;
  logoUrl: string | null;
  sectionLogos?: { PRIMARY?: string | null; SECONDARY?: string | null };
}

export interface ReportCardPdfConfig {
  showCognitive: boolean;
  showPsychomotor: boolean;
  showAttendance: boolean;
  showFees: boolean;
  showLogo: boolean;
  showWatermark: boolean;
  motto: string | null;
  town: string | null;
  state: string | null;
  sectionLabel: string | null;
}

export interface ReportCardPdfComponent {
  name: string;
  category: "CA" | "EXAM";
  max: number;
  order: number;
}

export interface ReportCardPdfGradeBand {
  min: number;
  max: number;
  grade: string;
  remark: string;
}

export interface ReportCardPdfItem {
  subject: { id?: string; name: string };
  subjectId?: string;
  ca: number | null;
  exam: number | null;
  total: number | null;
  grade: string | null;
  remark: string | null;
  teacherRemark?: string | null;
  position: number | null;
  classAverage?: number | null;
  componentScores?: Record<string, number> | null;
}

// Computed server-side (see attachSheetExtras in results.ts).
export interface ReportSheetExtras {
  termNumber: number;
  section: string | null;
  nextTermBegins: string | null;
  termAverages: Record<number, number | null>;
  subjects: Record<string, { high: number | null; low: number | null; terms: Record<number, number | null> }>;
}

export interface ReportCardPdfData {
  student: { firstName: string; lastName: string; admissionNumber?: string; photoUrl?: string | null; gender?: "MALE" | "FEMALE" | null };
  className?: string | null;
  term: { name: string; startDate?: string | null; endDate?: string | null } | null;
  sessionName?: string | null;
  section?: string | null;
  sheet?: ReportSheetExtras | null;
  resultCaps?: { caCap: number; examCap: number } | null;
  average: number | null;
  position: number | null;
  classSize: number | null;
  gpa: number | null;
  items: ReportCardPdfItem[] | null;
  // Behavioral assessment: fixed trait name -> single-letter grade (A-E).
  psychomotor: Record<string, string> | null;
  // Psychomotor & Affective Domain: same shape, separate grid.
  coCurricular?: Record<string, string> | null;
  attendanceRemark: string | null;
  studentAge?: number | null;
  schoolDaysOpened?: number | null;
  daysPresent?: number | null;
  daysRecorded?: number | null;
  feesOwed?: number | null;
  nextTermFees?: number | null;
  feesPayableBy?: string | null;
  remark: string | null;
  formMasterName?: string | null;
  formMasterSignatureUrl?: string | null;
  principalComment?: string | null;
  principalName?: string | null;
  principalDesignation?: string | null;
  principalSignatureUrl?: string | null;
}

// ---------------------------------------------------------------------------
// School identity per section
// ---------------------------------------------------------------------------

interface Brand {
  name: string;
  logo: string;
  learner: "Pupil" | "Student";
  head: string;
  headTitle: string;
}

const PRIME_ROSE: Brand = { name: "PRIME ROSE ACADEMY", logo: "/images/logo-prime-rose.png", learner: "Pupil", head: "Head teacher", headTitle: "Head Teacher" };
const UNICORN: Brand = { name: "UNICORN COSMOPOLITAN COLLEGE", logo: "/images/logo-unicorn.png", learner: "Student", head: "Principal", headTitle: "Principal" };

// Secondary classes belong to Unicorn Cosmopolitan College; every other
// section (primary, nursery, kindergarten) is Prime Rose Academy.
function brandFor(section: string | null | undefined): Brand {
  return section && /secondary|jss|sss|senior|junior sec/i.test(section) ? UNICORN : PRIME_ROSE;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function esc(s: string | null | undefined): string {
  if (!s) return "";
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function fmt1(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "";
  return Number(v.toFixed(2)).toString();
}

function scoreComponents(item: ReportCardPdfItem, components: ReportCardPdfComponent[] | undefined, caps?: { caCap: number; examCap: number }) {
  if (!item.componentScores || !components?.length) return { ca: item.ca, exam: item.exam, total: item.total };
  let ca = 0;
  let exam = 0;
  let entered = false;
  for (const component of components) {
    const value = item.componentScores[component.name];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    entered = true;
    if (component.category === "EXAM") exam += value;
    else ca += value;
  }
  if (!entered) return { ca: item.ca, exam: item.exam, total: item.total };
  if (caps) {
    ca = Math.min(ca, caps.caCap);
    exam = Math.min(exam, caps.examCap);
  }
  return { ca, exam, total: ca + exam };
}

function ordinal(n: number | null | undefined): string {
  if (n === null || n === undefined || n <= 0) return "";
  const mod100 = n % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
  return `${n}${suffix}`;
}

function fmtLongDate(v: string | null | undefined): string {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function fmtMoney(v: number | null | undefined): string {
  if (v === null || v === undefined) return "";
  return `₦${Math.round(v).toLocaleString()}`;
}

// "53, Road 4, Omolayo Estate, Akobo, Ibadan" -> two lines, the way the
// printed letterhead breaks it: street on the first, town + city on the second.
function addressLines(address: string | null | undefined): [string, string] {
  if (!address) return ["", ""];
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 2) return [`${parts.join(", ")}.`, ""];
  return [`${parts.slice(0, -2).join(", ")},`, `${parts.slice(-2).join(", ")}.`];
}

// "08165703262, 07069676936" -> "+234(0)816-570-3262, +234(0)706-967-6936"
function formatPhones(phone: string | null | undefined): string {
  if (!phone) return "";
  const numbers = phone.match(/(?:\+?234|0)\d{10}/g);
  if (!numbers) return phone;
  return numbers
    .map((n) => {
      const local = n.replace(/^\+?234/, "").replace(/^0/, "");
      return `+234(0)${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
    })
    .join(", ");
}

function termNumberOf(card: ReportCardPdfData): number {
  if (card.sheet?.termNumber) return Math.min(3, Math.max(1, card.sheet.termNumber));
  const name = card.term?.name?.toLowerCase() ?? "";
  if (/third|3rd|\b3\b/.test(name)) return 3;
  if (/second|2nd|\b2\b/.test(name)) return 2;
  return 1;
}

const mean = (values: Array<number | null | undefined>): number | null => {
  const v = values.filter((x): x is number => typeof x === "number" && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

function hasEnteredScore(item: ReportCardPdfItem): boolean {
  if (item.componentScores !== null && item.componentScores !== undefined) {
    return Object.values(item.componentScores).some((score) => typeof score === "number" && Number.isFinite(score));
  }
  // Compatibility for older cards without component snapshots.
  return [item.ca, item.exam, item.total].some((score) => typeof score === "number" && score !== 0);
}

// Grade for a (possibly fractional) score from the school's own scale: the
// best band whose minimum the score reaches. Works for any band layout,
// including gaps like 74 -> 75 where a score of 74.5 must still land in B2.
function gradeBandOf(score: number | null | undefined, bands: ReportCardPdfGradeBand[]): ReportCardPdfGradeBand | undefined {
  if (score === null || score === undefined || Number.isNaN(score)) return undefined;
  const sorted = [...bands].sort((a, b) => b.min - a.min);
  return sorted.find((b) => score >= b.min) ?? sorted[sorted.length - 1];
}

function gradeOf(score: number | null | undefined, bands: ReportCardPdfGradeBand[]): string {
  return gradeBandOf(score, bands)?.grade ?? "";
}

function remarkOf(score: number | null | undefined, bands: ReportCardPdfGradeBand[]): string {
  return gradeBandOf(score, bands)?.remark ?? "";
}

// ---------------------------------------------------------------------------
// Sheet stylesheet — namespaced so it can't leak into the live app while the
// off-screen render is briefly attached to document.body.
// ---------------------------------------------------------------------------

const ROOT = "duga-rc-sheet";
const FONT_HREF = "https://fonts.googleapis.com/css2?family=Lora:wght@600;700&family=Nunito+Sans:ital,wght@0,400;0,600;0,700;0,800;1,600&display=swap";

const SHEET_CSS = `
.${ROOT}, .${ROOT} *{ box-sizing:border-box; }
.${ROOT}{
  --rose:#1F3A6B; --rose-dark:#162C52; --mid:#2E5494; --blush:#EEF3FA; --gold-soft:#DCE6F4; --ink:#1E1E1E; --line:#A9B8CF;
  width:210mm; min-height:297mm; background:#fff; color:var(--ink);
  padding:7mm 10mm; border-top:6px solid var(--rose); border-bottom:6px solid var(--rose);
  font-family:"Nunito Sans", Arial, sans-serif; font-size:12px; font-weight:600; position:relative;
}
.${ROOT} .frame{ border:1px dashed var(--line); padding:4mm 5mm; min-height:calc(297mm - 14mm - 12px); position:relative; }
.${ROOT} .serif{ font-family:"Lora", Georgia, serif; }

/* html2canvas draws text a few px lower than the browser lays it out, so
   anything sitting on a rule or cell border gets extra bottom padding (and
   a line-height of 1) to keep text clear of the line in the final image. */

/* Header */
/* Two header rows — logo | school details, then pupil details | report title —
   each laid out independently so a long school name uses all the width
   beside the logo instead of being squeezed into half the page. */
.${ROOT} .head .row{ display:flex; justify-content:space-between; gap:6mm; }
.${ROOT} .head .row1{ align-items:center; }
.${ROOT} .head .row2{ align-items:flex-end; margin-top:3mm; }
.${ROOT} .logo{ flex:none; width:34mm; height:34mm; border-radius:50%; border:2px solid var(--line); background:#fff; overflow:hidden;
  display:flex; align-items:center; justify-content:center; }
.${ROOT} .logo img{ width:88%; height:88%; object-fit:contain; }
.${ROOT} .school{ flex:1; min-width:0; text-align:right; }
.${ROOT} .school h1{ font-family:"Lora", Georgia, serif; font-size:25px; font-weight:700; white-space:nowrap; margin:0 0 4px; color:var(--rose); letter-spacing:0.3px; }
.${ROOT} .school p{ margin:1px 0; font-size:12px; font-weight:600; }
.${ROOT} .school .phone{ color:var(--rose); font-weight:700; margin-top:5px; white-space:nowrap; }

.${ROOT} .student{ flex:0 1 auto; min-width:0; display:flex; gap:3mm; align-items:flex-end; }
.${ROOT} .student table{ border-collapse:collapse; }
.${ROOT} .student td{ padding:1.5px 0; font-weight:800; font-size:12px; white-space:nowrap; vertical-align:bottom; }
.${ROOT} .student td.k{ color:var(--rose); padding-right:5px; }
.${ROOT} .student .v{ display:inline-block; min-width:30mm; border-bottom:1px dotted #8a8a8a; padding:0 2px 4px; line-height:1; text-transform:uppercase; }
.${ROOT} .student .v.sm{ min-width:9mm; text-align:center; }
.${ROOT} .photo{ width:22mm; height:27mm; flex:none; border:2px dashed var(--line); border-radius:4px; overflow:hidden; background:var(--blush);
  display:flex; align-items:center; justify-content:center; color:var(--rose); font-size:9px; font-weight:700; text-align:center; }
.${ROOT} .photo.filled{ border-style:solid; }
.${ROOT} .photo img{ width:100%; height:100%; object-fit:cover; }

.${ROOT} .report-title{ flex:none; text-align:right; border-top:1px dashed var(--line); padding-top:2mm; white-space:nowrap; }
.${ROOT} .report-title h2{ font-family:"Lora", Georgia, serif; font-size:20px; font-weight:700; margin:0; color:var(--rose-dark); letter-spacing:0.3px; }
.${ROOT} .report-title p{ margin:3px 0 0; font-size:12px; font-weight:600; }
.${ROOT} .report-title b{ display:inline-block; min-width:12mm; border-bottom:1px dotted #8a8a8a; text-align:center; font-weight:800; padding-bottom:3px; line-height:1; }

/* Score table */
.${ROOT} table.scores{ width:100%; border-collapse:collapse; margin-top:3mm; table-layout:auto; }
.${ROOT} .scores th, .${ROOT} .scores td{ border:1px solid var(--line); text-align:center; padding:0 2px; height:var(--row-h, 21px); }
.${ROOT} .scores thead th{ background:var(--rose); color:#fff; font-size:9.5px; font-weight:800; padding:2px 2px 5px; line-height:1.1; letter-spacing:0.2px; }
.${ROOT} .scores thead th.cls, .${ROOT} .scores thead th.trm{ background:var(--mid); }
.${ROOT} .scores thead tr.max th{ background:var(--gold-soft); color:var(--rose-dark); font-size:10.5px; }
.${ROOT} .scores tbody td{ font-weight:700; font-size:var(--row-fs, 12px); line-height:1; padding-bottom:4px; vertical-align:middle; }
.${ROOT} .scores tbody tr:nth-child(even) td{ background:var(--blush); }
.${ROOT} .scores td.sn{ font-weight:700; color:var(--rose); width:24px; }
.${ROOT} .scores td.subj{ text-align:left; padding-left:5px; text-transform:uppercase; font-size:calc(var(--row-fs, 12px) - 1px); font-weight:700; white-space:nowrap; }
.${ROOT} .scores td.calc{ font-weight:800; color:var(--rose-dark); }
.${ROOT} .scores td.muted{ color:#9aa6b8; }

/* Comments */
.${ROOT} .comment{ display:flex; align-items:baseline; gap:8px; margin-top:3mm; border-bottom:1px solid var(--line); padding-bottom:6px; }
.${ROOT} .comment label{ font-style:italic; font-weight:800; color:var(--rose); white-space:nowrap; width:42mm; flex:none; }
.${ROOT} .comment span{ flex:1; font-style:italic; font-weight:700; font-size:12.5px; min-height:16px; }

.${ROOT} .traits{ display:flex; flex-wrap:wrap; gap:3px 12px; margin-top:2.5mm; font-size:10.5px; }
.${ROOT} .traits strong{ color:var(--rose); font-weight:800; margin-right:4px; }
.${ROOT} .traits span b{ color:var(--rose-dark); }

/* Lower section: grading | signatures | averages */
.${ROOT} .lower{ display:grid; grid-template-columns:1.15fr 1fr 1.15fr; gap:4mm; margin-top:4mm; align-items:start; }
.${ROOT} table.grading{ border-collapse:collapse; width:100%; }
.${ROOT} .grading caption{ font-weight:800; color:#fff; background:var(--rose); padding:3px 4px 7px; line-height:1; font-size:10.5px; letter-spacing:0.2px; }
.${ROOT} .grading td{ padding:1px 5px 4px; line-height:1; font-size:10.5px; font-weight:600; border-bottom:1px dotted var(--line); }
.${ROOT} .grading td:first-child{ font-weight:800; color:var(--rose); width:24px; }
.${ROOT} .grading td:nth-child(2){ font-style:italic; }
.${ROOT} .grading td:last-child{ text-align:right; white-space:nowrap; }

.${ROOT} .signs{ display:flex; flex-direction:column; justify-content:flex-end; gap:5mm; min-height:30mm; padding-top:2mm; }
.${ROOT} .sign{ text-align:center; font-size:10px; }
.${ROOT} .sign .line{ border-bottom:1px solid var(--line); height:15mm; display:flex; align-items:flex-end; justify-content:center; }
.${ROOT} .sign .line img{ width:48mm; height:14mm; object-fit:contain; }
.${ROOT} .sign .who{ margin-top:2px; font-weight:700; color:var(--rose); }
.${ROOT} .sign .name{ font-size:9.5px; font-weight:600; color:#555; }

.${ROOT} table.averages{ border-collapse:collapse; width:100%; }
.${ROOT} .averages td{ padding:4px 4px 8px; line-height:1; font-style:italic; font-weight:700; text-align:right; font-size:12px; }
.${ROOT} .averages td:last-child{ font-style:normal; font-weight:800; color:var(--rose); width:22mm; font-size:13px; }
.${ROOT} .averages tr:nth-child(odd) td{ background:var(--blush); }
.${ROOT} .averages tr.strong td:first-child{ font-weight:800; color:var(--rose-dark); }

.${ROOT} .resume{ display:flex; justify-content:space-between; align-items:center; gap:10px; margin-top:2mm; border-top:1px solid var(--line); padding-top:4px; }
.${ROOT} .resume label{ font-weight:800; color:var(--rose); font-size:11px; letter-spacing:0.2px; white-space:nowrap; }
.${ROOT} .resume span{ font-style:italic; font-weight:700; font-size:12px; border-bottom:1px dotted #8a8a8a; min-width:60mm; text-align:right; padding:0 2px 4px; line-height:1; }
.${ROOT} .resume .fees{ font-size:10.5px; font-weight:700; color:var(--rose-dark); }

/* Chart */
.${ROOT} .chart-wrap{ margin-top:5mm; }
.${ROOT} .chart-wrap h3{ text-align:center; margin:0 0 3mm; color:var(--rose); font-size:12.5px; font-weight:800; letter-spacing:0.3px; }
.${ROOT} .chart{ display:grid; grid-template-columns:14mm 1fr; }
.${ROOT} .yaxis{ display:flex; flex-direction:column; justify-content:space-between; height:var(--chart-h, 40mm); font-size:9.5px; font-weight:600; text-align:right; padding-right:4px; color:#555; transform:translateY(-5px); }
.${ROOT} .plot{ position:relative; height:var(--chart-h, 40mm); border-left:1px solid #999; border-bottom:1px solid #999; display:flex; justify-content:space-around; align-items:flex-end; }
.${ROOT} .plot .grid{ position:absolute; left:0; right:0; border-top:1px dotted #d6d6d6; }
.${ROOT} .col{ height:100%; display:flex; flex-direction:column; justify-content:flex-end; align-items:center; position:relative; z-index:1; }
.${ROOT} .bar{ width:15mm; }
.${ROOT} .val{ font-size:10.5px; font-weight:800; margin-bottom:5px; color:var(--rose-dark); line-height:1; }
.${ROOT} .b1{ background:#8FA8CE; } .${ROOT} .b2{ background:#5B7DB5; } .${ROOT} .b3{ background:#2E5494; } .${ROOT} .bc{ background:#162C52; }
.${ROOT} .xrow{ display:grid; grid-template-columns:14mm 1fr; margin-top:4px; }
.${ROOT} .xrow .cells{ display:flex; justify-content:space-around; }
.${ROOT} .xrow .cells span{ text-align:center; font-size:9.5px; font-weight:800; color:var(--rose-dark); letter-spacing:0.2px; }

.${ROOT} .watermark{ position:absolute; inset:0; display:flex; align-items:center; justify-content:center; overflow:hidden; pointer-events:none; }
.${ROOT} .watermark img{ width:112mm; height:112mm; object-fit:contain; opacity:0.08; }
`;

// ---------------------------------------------------------------------------
// Sheet HTML
// ---------------------------------------------------------------------------

const TERM_LABELS = ["1ST", "2ND", "3RD"];

interface Assets {
  watermark?: string | null;
  logo: string | null;
  photo: string | null;
  formSig: string | null;
  headSig: string | null;
}

function buildSheetHtml(
  school: ReportCardPdfSchool,
  config: ReportCardPdfConfig,
  card: ReportCardPdfData,
  components: ReportCardPdfComponent[],
  bands: ReportCardPdfGradeBand[],
  assets: Assets,
): string {
  const section = card.section ?? card.sheet?.section ?? config.sectionLabel;
  const brand = brandFor(section);
  const showRemark = brand === UNICORN;
  const termNumber = termNumberOf(card);
  const shownTerms = Array.from({ length: termNumber }, (_, i) => i + 1);
  // A steady subject order on every sheet: English and Mathematics first
  // (as on the printed sheet), then the rest alphabetically.
  const priority = (name: string) => (/^english/i.test(name) ? 0 : /^math/i.test(name) ? 1 : 2);
  const items = [...(card.items ?? [])].map((item) => ({
    ...item,
    ...scoreComponents(item, components, card.resultCaps ?? undefined),
  })).sort(
    (a, b) => priority(a.subject.name) - priority(b.subject.name) || a.subject.name.localeCompare(b.subject.name),
  );

  // Header maximums follow the school's own result configuration: each
  // category's components, capped at its ceiling.
  const caSum = components.filter((c) => c.category === "CA").reduce((a, c) => a + c.max, 0);
  const examSum = components.filter((c) => c.category === "EXAM").reduce((a, c) => a + c.max, 0);
  const caMax = card.resultCaps ? Math.min(caSum || card.resultCaps.caCap, card.resultCaps.caCap) : caSum;
  const examMax = card.resultCaps ? Math.min(examSum || card.resultCaps.examCap, card.resultCaps.examCap) : examSum;

  // Per-subject termly totals: earlier terms from the student's previous
  // report cards this session, the current term from this card itself.
  const rows = items.map((item) => {
    const subjectId = item.subject.id ?? item.subjectId ?? "";
    const extra = card.sheet?.subjects[subjectId];
    const terms: Record<number, number | null> = {};
    for (const t of shownTerms) {
      terms[t] = t === termNumber
        ? hasEnteredScore(item) ? item.total : null
        : extra?.terms[t] ?? null;
    }
    const cumulative = mean(shownTerms.map((t) => terms[t]));
    return { item, extra, terms, cumulative };
  });

  // Current report rows were reconstructed from exact component scores;
  // derive the row's grade and remark from that same fractional total.
  for (const row of rows) {
    if (hasEnteredScore(row.item)) {
      const band = gradeBandOf(row.item.total, bands);
      row.item.grade = band?.grade ?? row.item.grade;
      row.item.remark = band?.remark ?? row.item.remark;
    }
  }

  // Recompute from scored subjects rather than trusting a saved aggregate:
  // blank autosaved rows can exist with zero totals but are not exam scores.
  const termAverage = mean(rows.map((row) => row.terms[termNumber]));
  const cumulativeAverage = mean(rows.map((r) => r.cumulative));
  const termBarValues = shownTerms.map((t) => mean(rows.map((r) => r.terms[t])));

  // Row height scales down for long subject lists so the sheet stays on one page.
  const n = Math.max(items.length, 1);
  const rowH = n > 16 ? 15 : n > 13 ? 16.5 : n > 10 ? 18 : n > 9 ? 19.5 : 21;
  const rowFs = n > 16 ? 10 : n > 13 ? 11 : 12;
  const chartH = n > 16 ? 24 : n > 13 ? 27 : n > 10 ? 31 : n > 9 ? 36 : 40;
  const minRows = 9;

  const blank = (v: string, cls = "") => `<td${cls ? ` class="${cls}"` : ""}>${v}</td>`;
  const bodyRows = rows
    .map(({ item, extra, terms, cumulative }, i) => {
      const termCells = shownTerms
        .map((t) => (terms[t] === null || terms[t] === undefined ? blank("—", "muted") : blank(fmt1(terms[t]))))
        .join("");
      return `<tr>
        <td class="sn">${i + 1}</td>
        <td class="subj">${esc(item.subject.name)}</td>
        ${blank(fmt1(item.ca))}${blank(fmt1(item.exam))}${blank(fmt1(item.total), "calc")}
        ${blank(fmt1(extra?.high))}${blank(fmt1(extra?.low))}${blank(fmt1(item.classAverage))}
        ${blank(esc(item.grade || gradeOf(item.total, bands)), "calc")}${blank(ordinal(item.position))}
        ${termCells}
        ${blank(fmt1(cumulative), "calc")}${blank(esc(gradeOf(cumulative, bands)), "calc")}
        ${showRemark ? blank(esc(item.remark || remarkOf(item.total, bands))) : ""}
      </tr>`;
    })
    .join("");
  const colCount = 12 + shownTerms.length + Number(showRemark);
  const padRows = Array.from({ length: Math.max(0, minRows - rows.length) }, () => `<tr>${"<td></td>".repeat(colCount)}</tr>`).join("");

  const learner = brand.learner;
  const genderLabel = card.student.gender === "MALE" ? "Male" : card.student.gender === "FEMALE" ? "Female" : "";
  const showAttendance = config.showAttendance && !!card.daysRecorded;
  const [addr1, addr2] = addressLines(school.address);

  // Grading key: from the school's own scale, best band first, with each
  // band's upper bound shown the way the printed key does (74.9% - 70.0%).
  const sortedBands = [...bands].sort((a, b) => b.min - a.min);
  const isWaec = sortedBands.length > 0 && sortedBands.every((b) => /^[A-F]\d$/.test(b.grade));
  const gradingRows = sortedBands
    .map((b, i) => {
      const upper = i === 0 ? b.max : sortedBands[i - 1]!.min - 0.1;
      return `<tr><td>${esc(b.grade)}</td><td>${esc(b.remark)}</td><td>${fmt1(upper)}% - ${fmt1(b.min)}%</td></tr>`;
    })
    .join("");

  const traits = config.showPsychomotor
    ? [...Object.entries(card.coCurricular ?? {}), ...Object.entries(card.psychomotor ?? {})].filter(([, g]) => g)
    : [];
  const traitsHtml = traits.length
    ? `<div class="traits"><strong>Affective &amp; psychomotor:</strong>${traits.map(([t, g]) => `<span>${esc(t)} <b>${esc(g)}</b></span>`).join("")}</div>`
    : "";

  // A date the admin set on the card wins; otherwise the next term's start.
  const resumption = fmtLongDate(card.feesPayableBy ?? card.sheet?.nextTermBegins);
  const feesBits = config.showFees
    ? [card.feesOwed ? `OUTSTANDING: ${fmtMoney(card.feesOwed)}` : "", card.nextTermFees ? `NEXT TERM FEES: ${fmtMoney(card.nextTermFees)}` : ""].filter(Boolean)
    : [];

  const chartCols = [...shownTerms.map((t, i) => ({ label: `${TERM_LABELS[t - 1]} TERM`, value: termBarValues[i] ?? null, cls: `b${t}` })), { label: "CUMULATIVE AVERAGE", value: cumulativeAverage, cls: "bc" }];
  const colWidth = `${Math.floor(100 / chartCols.length)}%`;
  const chartBars = chartCols
    .map(
      (c) => `<div class="col" style="width:${colWidth}">
        <div class="val">${c.value === null ? "" : `${fmt1(c.value)}%`}</div>
        <div class="bar ${c.cls}" style="height:${c.value === null ? 0 : Math.max(0.5, Math.min(100, c.value))}%"></div>
      </div>`,
    )
    .join("");
  const chartLabels = chartCols.map((c) => `<span style="width:${colWidth}">${c.label}</span>`).join("");

  const termHeaderCells = shownTerms.map((t) => `<th class="trm">${TERM_LABELS[t - 1]}</th>`).join("");
  const termMaxCells = shownTerms.map(() => "<th>100.0</th>").join("");

  return `<div class="${ROOT}" style="--row-h:${rowH}px; --row-fs:${rowFs}px; --chart-h:${chartH}mm;"><div class="frame">
    ${config.showWatermark && assets.watermark ? `<div class="watermark" aria-hidden="true"><img src="${assets.watermark}" alt=""></div>` : ""}
    <div class="head">
     <div class="row row1">
      ${config.showLogo && assets.logo ? `<div class="logo"><img src="${assets.logo}" alt=""></div>` : "<div></div>"}
      <div class="school">
        <h1>${esc(brand.name)}</h1>
        ${addr1 ? `<p>${esc(addr1)}</p>` : ""}${addr2 ? `<p>${esc(addr2)}</p>` : ""}
        ${school.phone ? `<p class="phone">${esc(formatPhones(school.phone))}</p>` : ""}
      </div>
     </div>

     <div class="row row2">
      <div class="student">
        <table>
          <tr><td class="k">NAME:</td><td><span class="v">${esc(`${card.student.lastName} ${card.student.firstName}`.trim())}</span></td></tr>
          <tr><td class="k">CLASS:</td><td><span class="v">${esc(card.className ?? "")}</span></td></tr>
          <tr><td class="k">SEX:</td><td><span class="v">${esc(genderLabel)}</span></td></tr>
          <tr><td class="k">NUMBER IN CLASS:</td><td><span class="v sm">${esc(ordinal(card.position))}</span>&nbsp;of&nbsp;<span class="v sm">${card.classSize ?? ""}</span></td></tr>
          ${card.student.admissionNumber ? `<tr><td class="k">ADMISSION NO.:</td><td><span class="v">${esc(card.student.admissionNumber)}</span></td></tr>` : ""}
          ${showAttendance ? `<tr><td class="k">ATTENDANCE:</td><td><span class="v sm">${card.daysPresent ?? 0}</span>&nbsp;of&nbsp;<span class="v sm">${card.daysRecorded}</span>&nbsp;days</td></tr>` : ""}
        </table>
        <div class="photo${assets.photo ? " filled" : ""}">${assets.photo ? `<img src="${assets.photo}" alt="">` : `${learner}'s<br>photo`}</div>
      </div>
      <div class="report-title">
        <h2>ACADEMIC REPORT SHEET</h2>
        <p>Term <b>${ordinal(termNumber)}</b> of <b style="min-width:22mm">${esc(card.sessionName ?? "")}</b> Academic Session</p>
        <p>Assessment of Cognitive Domain</p>
      </div>
     </div>
    </div>

    ${config.showCognitive ? `<table class="scores">
      <thead>
        <tr>
          <th rowspan="3">S/N</th>
          <th rowspan="3" style="min-width:32mm">SUBJECT</th>
          <th rowspan="2">CA</th>
          <th rowspan="2">EXAM.</th>
          <th rowspan="2">TOTAL</th>
          <th colspan="3" class="cls">CLASS REPORT</th>
          <th rowspan="3">SUBJECT<br>GRADE</th>
          <th rowspan="3">POS.</th>
          <th colspan="${shownTerms.length}" class="trm">TERM</th>
          <th rowspan="2">AVG</th>
          <th rowspan="3">CUMUL.<br>SUBJECT<br>GRADE</th>
          ${showRemark ? '<th rowspan="3">REMARK</th>' : ""}
        </tr>
        <tr>
          <th class="cls">HIGH.</th><th class="cls">LOW.</th><th class="cls">AVG</th>
          ${termHeaderCells}
        </tr>
        <tr class="max">
          <th>${fmt1(caMax)}</th><th>${fmt1(examMax)}</th><th>${fmt1(caMax + examMax)}</th>
          <th>100.0</th><th>100.0</th><th>100.0</th>
          ${termMaxCells}
          <th>100.0</th>
        </tr>
      </thead>
      <tbody>${bodyRows}${padRows}</tbody>
    </table>` : ""}

    <div class="comment"><label>Class teacher's comment:</label><span>${esc(card.remark)}</span></div>
    <div class="comment"><label>${esc(brand.head)}'s comment:</label><span>${esc(card.principalComment)}</span></div>
    ${traitsHtml}

    <div class="lower">
      <table class="grading">
        <caption>${isWaec ? "WAEC OFFICIAL GRADING SYSTEM" : "GRADING SYSTEM"}</caption>
        ${gradingRows}
      </table>

      <div class="signs">
        <div class="sign">
          <div class="line">${assets.formSig ? `<img src="${assets.formSig}" alt="">` : ""}</div>
          <div class="who">Class Teacher</div>
          ${card.formMasterName ? `<div class="name">${esc(card.formMasterName)}</div>` : ""}
        </div>
        <div class="sign">
          <div class="line">${assets.headSig ? `<img src="${assets.headSig}" alt="">` : ""}</div>
          <div class="who">${esc(brand.headTitle)}</div>
          ${card.principalName ? `<div class="name">${esc(card.principalName)}</div>` : ""}
        </div>
      </div>

      <div>
        <table class="averages">
          <tr><td>Term Average:</td><td>${termAverage === null ? "" : `${fmt1(termAverage)}%`}</td></tr>
          <tr class="strong"><td>Cumulative Average:</td><td>${cumulativeAverage === null ? "" : `${fmt1(cumulativeAverage)}%`}</td></tr>
          <tr><td>Term Grade:</td><td>${esc(gradeOf(termAverage, bands))}</td></tr>
          <tr class="strong"><td>Cumulative Grade:</td><td>${esc(gradeOf(cumulativeAverage, bands))}</td></tr>
        </table>
      </div>
    </div>

    <div class="resume">
      <label>RESUMPTION DATE:</label>
      ${feesBits.length ? `<div class="fees">${feesBits.map(esc).join("&nbsp;&nbsp;·&nbsp;&nbsp;")}</div>` : ""}
      <span>${esc(resumption)}</span>
    </div>

    <div class="chart-wrap">
      <h3>${learner.toUpperCase()}'S TERMLY PERFORMANCE CHART</h3>
      <div class="chart">
        <div class="yaxis"><span>100.0%</span><span>80.0%</span><span>60.0%</span><span>40.0%</span><span>20.0%</span><span>0.0%</span></div>
        <div class="plot">
          <div class="grid" style="top:0"></div><div class="grid" style="top:20%"></div><div class="grid" style="top:40%"></div>
          <div class="grid" style="top:60%"></div><div class="grid" style="top:80%"></div>
          ${chartBars}
        </div>
      </div>
      <div class="xrow"><span></span><div class="cells">${chartLabels}</div></div>
    </div>
  </div></div>`;
}

// ---------------------------------------------------------------------------
// Rendering pipeline
// ---------------------------------------------------------------------------

async function toDataUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// Reprocess legacy signature uploads at render time too, so signatures saved
// before upload-time background cleanup are cleaned and enlarged in PDFs.
async function signatureToDataUrl(url: string | null | undefined): Promise<string | null> {
  const source = await toDataUrl(url);
  if (!source) return null;
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const loaded = new Image();
      loaded.onload = () => resolve(loaded);
      loaded.onerror = reject;
      loaded.src = source;
    });
    const scale = Math.min(1, 1400 / image.naturalWidth, 700 / image.naturalHeight);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const originalCanvas = document.createElement("canvas");
    originalCanvas.width = width;
    originalCanvas.height = height;
    const originalContext = originalCanvas.getContext("2d", { willReadFrequently: true });
    if (!originalContext) return source;
    originalContext.drawImage(image, 0, 0, width, height);
    const original = originalContext.getImageData(0, 0, width, height);
    let translucentPixels = 0;
    for (let i = 3; i < original.data.length; i += 4) if (original.data[i]! < 248) translucentPixels++;
    const alreadyTransparent = translucentPixels > width * height * 0.02;

    const backgroundCanvas = document.createElement("canvas");
    backgroundCanvas.width = width;
    backgroundCanvas.height = height;
    const backgroundContext = backgroundCanvas.getContext("2d", { willReadFrequently: true });
    if (!backgroundContext) return source;
    backgroundContext.filter = `blur(${Math.max(5, Math.min(width, height) * 0.025)}px)`;
    backgroundContext.drawImage(image, 0, 0, width, height);
    backgroundContext.filter = "none";
    const background = backgroundContext.getImageData(0, 0, width, height);

    const output = originalContext.createImageData(width, height);
    const columns = new Uint32Array(width);
    const rows = new Uint32Array(height);
    for (let i = 0; i < original.data.length; i += 4) {
      const contrast = Math.max(
        Math.abs(original.data[i]! - background.data[i]!),
        Math.abs(original.data[i + 1]! - background.data[i + 1]!),
        Math.abs(original.data[i + 2]! - background.data[i + 2]!),
      );
      // Uploaded signatures are already transparent PNGs. Preserve their
      // alpha directly instead of comparing black strokes against a blurred
      // transparent canvas, which can erase the handwriting.
      const inkAlpha = alreadyTransparent ? 255 : Math.max(0, Math.min(255, Math.round(((contrast - 18) / 48) * 255)));
      const alpha = Math.round(original.data[i + 3]! * inkAlpha / 255);
      output.data[i] = 0;
      output.data[i + 1] = 0;
      output.data[i + 2] = 0;
      output.data[i + 3] = alpha < 28 ? 0 : alpha;
      if (output.data[i + 3]! >= 52) {
        const pixel = i / 4;
        columns[pixel % width] = columns[pixel % width]! + 1;
        rows[Math.floor(pixel / width)] = rows[Math.floor(pixel / width)]! + 1;
      }
    }
    const contentRange = (counts: Uint32Array): [number, number] | null => {
      const max = Math.max(...counts);
      if (!max) return null;
      const threshold = Math.max(2, Math.floor(max * 0.01));
      const strengthAt = (index: number) => (counts[index - 1] ?? 0) + counts[index]! + (counts[index + 1] ?? 0);
      let start = -1;
      let end = -1;
      for (let index = 0; index < counts.length; index++) {
        if (strengthAt(index) >= threshold) {
          if (start < 0) start = index;
          end = index;
        }
      }
      return start < 0 ? null : [start, end];
    };
    const horizontal = contentRange(columns);
    const vertical = contentRange(rows);
    // If the source cannot be separated into handwriting and paper, never
    // render the untouched photo: that leaves the uploaded paper/background
    // visible in the parent's and student's report card. The upload endpoint
    // applies the same cleanup and can be used to replace an unclear image.
    if (!horizontal || !vertical) return null;
    const padX = Math.max(8, Math.round((horizontal[1] - horizontal[0] + 1) * 0.06));
    const padY = Math.max(8, Math.round((vertical[1] - vertical[0] + 1) * 0.08));
    const left = Math.max(0, horizontal[0] - padX);
    const top = Math.max(0, vertical[0] - padY);
    const right = Math.min(width - 1, horizontal[1] + padX);
    const bottom = Math.min(height - 1, vertical[1] + padY);
    originalContext.putImageData(output, 0, 0);

    const cropWidth = right - left + 1;
    const cropHeight = bottom - top + 1;
    const cleaned = document.createElement("canvas");
    cleaned.width = cropWidth;
    cleaned.height = cropHeight;
    cleaned.getContext("2d")?.drawImage(originalCanvas, left, top, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
    return cleaned.toDataURL("image/png");
  } catch {
    // Do not fall back to the original image. That would put the background
    // back into report cards whenever canvas cleanup fails.
    return null;
  }
}

// The sheet's typefaces (Lora for headings, Nunito Sans for body) are loaded
// once, on first render; html2canvas draws with whatever the page has loaded,
// so we wait for them — but never more than a few seconds, falling back to
// Georgia/Arial if the network is slow.
let fontsReady: Promise<void> | null = null;
function ensureSheetFonts(): Promise<void> {
  if (fontsReady) return fontsReady;
  fontsReady = (async () => {
    if (!document.querySelector(`link[data-rc-fonts]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = FONT_HREF;
      link.setAttribute("data-rc-fonts", "");
      document.head.appendChild(link);
      await new Promise<void>((resolve) => {
        link.onload = () => resolve();
        link.onerror = () => resolve();
        setTimeout(resolve, 3000);
      });
    }
    if (document.fonts?.load) {
      await Promise.race([
        Promise.all([
          document.fonts.load('700 25px "Lora"'),
          document.fonts.load('600 12px "Nunito Sans"'),
          document.fonts.load('800 12px "Nunito Sans"'),
          document.fonts.load('italic 600 12px "Nunito Sans"'),
        ]).catch(() => undefined),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
    }
  })();
  return fontsReady;
}

// Renders the sheet off-screen (attached to document.body so it lays out,
// positioned far outside the viewport) and snapshots it. scale:2 keeps the
// raster crisp for print without ballooning the file size.
async function renderSheetCanvas(html: string): Promise<HTMLCanvasElement> {
  await ensureSheetFonts();
  const html2canvas = (await import("html2canvas")).default;
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-10000px";
  container.style.top = "0";
  container.innerHTML = `<style>${SHEET_CSS}</style>${html}`;
  document.body.appendChild(container);
  try {
    const target = container.querySelector<HTMLElement>(`.${ROOT}`)!;
    const imgs = Array.from(target.querySelectorAll("img"));
    // Never let one slow image hold up the whole sheet.
    await Promise.race([
      Promise.all(imgs.map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()))),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    return await html2canvas(target, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
  } finally {
    document.body.removeChild(container);
  }
}

// Places the snapshot on A4. A sheet that fits is drawn full-page; an
// unusually long one (many subjects) is scaled down to fit the single page
// rather than being sliced across two.
async function canvasToPdf(canvas: HTMLCanvasElement): Promise<JsPDFType> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageWidth = 210;
  const pageHeight = 297;
  const imgData = canvas.toDataURL("image/jpeg", 0.95);
  const imgHeight = (canvas.height * pageWidth) / canvas.width;
  if (imgHeight <= pageHeight + 0.5) {
    doc.addImage(imgData, "JPEG", 0, 0, pageWidth, imgHeight);
  } else {
    const scale = pageHeight / imgHeight;
    const w = pageWidth * scale;
    doc.addImage(imgData, "JPEG", (pageWidth - w) / 2, 0, w, pageHeight);
  }
  return doc;
}

// ---------------------------------------------------------------------------
// Sample data for the report-card builder's live preview
// ---------------------------------------------------------------------------

export const SAMPLE_REPORT_COMPONENTS: ReportCardPdfComponent[] = [
  { name: "CA", category: "CA", max: 30, order: 0 },
  { name: "Exam", category: "EXAM", max: 70, order: 1 },
];

export const SAMPLE_GRADE_BANDS: ReportCardPdfGradeBand[] = [
  { min: 75, max: 100, grade: "A1", remark: "Excellent" },
  { min: 70, max: 74, grade: "B2", remark: "Very Good" },
  { min: 65, max: 69, grade: "B3", remark: "Good" },
  { min: 60, max: 64, grade: "C4", remark: "Credit" },
  { min: 55, max: 59, grade: "C5", remark: "Credit" },
  { min: 50, max: 54, grade: "C6", remark: "Credit" },
  { min: 45, max: 49, grade: "D7", remark: "Pass" },
  { min: 40, max: 44, grade: "E8", remark: "Pass" },
  { min: 0, max: 39, grade: "F9", remark: "Fail" },
];

// A clearly-labelled sample card (no real pupil) for the builder preview —
// shows every column the sheet can have, for either school and any term.
export function sampleReportCard(section: string | null | undefined, termNumber = 3): ReportCardPdfData {
  const secondary = brandFor(section) === UNICORN;
  const subjects = secondary
    ? ["English Language", "Mathematics", "Basic Science", "Basic Technology", "Social Studies", "Civic Education", "Computer Studies", "Christian Religious Studies", "Agricultural Science", "French"]
    : ["English Language", "Mathematics", "Basic Science & Technology", "Social Studies", "Verbal Reasoning", "Quantitative Reasoning", "Creative Arts", "Christian Religious Studies", "Computer Studies"];
  const base = [82, 74, 68, 77, 63, 71, 88, 79, 58, 66];
  const t = Math.min(3, Math.max(1, termNumber));
  const items: ReportCardPdfItem[] = subjects.map((name, i) => {
    const total = base[i % base.length]!;
    const ca = Math.round(total * 0.3);
    return { subject: { id: `s${i}`, name }, ca, exam: total - ca, total, grade: null, remark: null, position: (i % 6) + 1, classAverage: total - 9 };
  });
  const subjectsExtra: ReportSheetExtras["subjects"] = {};
  items.forEach((it, i) => {
    const total = it.total ?? 0;
    subjectsExtra[`s${i}`] = { high: Math.min(100, total + 8), low: Math.max(0, total - 31), terms: { 1: total - 4, 2: total - 2, 3: total } };
  });
  return {
    student: { firstName: "Sample", lastName: secondary ? "Student" : "Pupil", admissionNumber: "SAMPLE/0001", gender: "FEMALE" },
    className: secondary ? "JSS 2 A" : "Primary 4 A",
    term: { name: ["First Term", "Second Term", "Third Term"][t - 1]! },
    sessionName: "2026/2027",
    section: secondary ? "SECONDARY" : "PRIMARY",
    sheet: { termNumber: t, section: secondary ? "SECONDARY" : "PRIMARY", nextTermBegins: null, termAverages: { 1: 70.1, 2: 72.3 }, subjects: subjectsExtra },
    resultCaps: { caCap: 30, examCap: 70 },
    average: 72.6,
    position: 3,
    classSize: 28,
    gpa: null,
    items,
    psychomotor: null,
    coCurricular: null,
    attendanceRemark: null,
    feesPayableBy: "2027-01-11",
    remark: "A diligent learner with a bright attitude. Keep it up!",
    principalComment: "An impressive result. Well done.",
  };
}

export const SAMPLE_REPORT_CARD: ReportCardPdfData = sampleReportCard("PRIMARY", 3);

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

async function buildReportCardCanvas(
  school: ReportCardPdfSchool,
  config: ReportCardPdfConfig,
  card: ReportCardPdfData,
  components: ReportCardPdfComponent[],
  gradeBands: ReportCardPdfGradeBand[],
): Promise<HTMLCanvasElement> {
  const brand = brandFor(card.section ?? card.sheet?.section ?? config.sectionLabel);
  const sectionKey = brand === UNICORN ? "SECONDARY" : "PRIMARY";
  const [logo, photo, formSig, headSig, watermark] = await Promise.all([
    config.showLogo ? toDataUrl(school.sectionLogos?.[sectionKey] ?? school.logoUrl ?? brand.logo) : Promise.resolve(null),
    toDataUrl(card.student.photoUrl ?? null),
    signatureToDataUrl(card.formMasterSignatureUrl ?? null),
    signatureToDataUrl(card.principalSignatureUrl ?? null),
    config.showWatermark ? toDataUrl(school.sectionLogos?.[sectionKey] ?? brand.logo).then((image) => image ?? toDataUrl(brand.logo)) : Promise.resolve(null),
  ]);
  const html = buildSheetHtml(school, config, card, components, gradeBands, { logo, photo, formSig, headSig, watermark });
  return renderSheetCanvas(html);
}

async function buildReportCardDoc(
  school: ReportCardPdfSchool,
  config: ReportCardPdfConfig,
  card: ReportCardPdfData,
  components: ReportCardPdfComponent[],
  gradeBands: ReportCardPdfGradeBand[],
) {
  const canvas = await buildReportCardCanvas(school, config, card, components, gradeBands);
  const doc = await canvasToPdf(canvas);
  const name = `${card.student.lastName} ${card.student.firstName}`.trim();
  return { doc, name };
}

export async function downloadReportCardPdf(
  school: ReportCardPdfSchool,
  config: ReportCardPdfConfig,
  card: ReportCardPdfData,
  components: ReportCardPdfComponent[] = SAMPLE_REPORT_COMPONENTS,
  gradeBands: ReportCardPdfGradeBand[] = SAMPLE_GRADE_BANDS,
): Promise<void> {
  const { doc, name } = await buildReportCardDoc(school, config, card, components, gradeBands);
  doc.save(`report-sheet-${(card.student.admissionNumber ?? name).replace(/[\s/]+/g, "-")}-${(card.term?.name ?? "term").replace(/\s+/g, "-")}.pdf`);
}

export async function downloadClassReportCardsPdf(
  school: ReportCardPdfSchool,
  config: ReportCardPdfConfig,
  cards: ReportCardPdfData[],
  filename: string,
  components: ReportCardPdfComponent[] = SAMPLE_REPORT_COMPONENTS,
  gradeBands: ReportCardPdfGradeBand[] = SAMPLE_GRADE_BANDS,
): Promise<void> {
  if (!cards.length) throw new Error("There are no report cards to download for this class.");
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  for (let index = 0; index < cards.length; index++) {
    const canvas = await buildReportCardCanvas(school, config, cards[index]!, components, gradeBands);
    if (index > 0) doc.addPage("a4", "portrait");
    const pageWidth = 210;
    const pageHeight = 297;
    const imgData = canvas.toDataURL("image/jpeg", 0.95);
    const imgHeight = (canvas.height * pageWidth) / canvas.width;
    if (imgHeight <= pageHeight + 0.5) {
      doc.addImage(imgData, "JPEG", 0, 0, pageWidth, imgHeight);
    } else {
      const scale = pageHeight / imgHeight;
      const width = pageWidth * scale;
      doc.addImage(imgData, "JPEG", (pageWidth - width) / 2, 0, width, pageHeight);
    }
  }
  doc.save(`${filename.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "")}.pdf`);
}

// Renders the sheet and returns an object URL for a high-resolution PNG of
// it, for on-screen viewing in an <img>. An image (rather than an embedded
// PDF) displays on every device — phone browsers commonly refuse to show a
// PDF inside a page. The Download button still produces the real PDF.
// Callers revoke the previous URL before asking for a new one.
export async function renderReportCardPreviewUrl(
  school: ReportCardPdfSchool,
  config: ReportCardPdfConfig,
  card: ReportCardPdfData = SAMPLE_REPORT_CARD,
  components: ReportCardPdfComponent[] = SAMPLE_REPORT_COMPONENTS,
  gradeBands: ReportCardPdfGradeBand[] = SAMPLE_GRADE_BANDS,
): Promise<string> {
  const canvas = await buildReportCardCanvas(school, config, card, components, gradeBands);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not render the report sheet");
  return URL.createObjectURL(blob);
}
