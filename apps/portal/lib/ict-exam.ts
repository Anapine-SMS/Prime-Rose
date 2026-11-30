export const ICT_EXAM_PREFIX = "ict.exam.";
export const ICT_ATTEMPT_PREFIX = "ict.attempt.";
export type ObjectiveQuestion = { id: string; text: string; image?: {src:string;alt:string}; options: { label: string; text: string }[]; answer: string };
export type ExamSection = "PRIMARY" | "SECONDARY";
export type PracticalCriterion = { id: string; label: string; kind: "document" | "element" | "text" | "attribute" | "style" | "inline-style" | "count" | "absent"; points: number; selector: string; expected: string; property: string; minCount: number };
export type PracticalMark = { version: "html-rubric-v1"; score: number; maximum: number; markedAt: string; criteria: { id: string; label: string; points: number; earned: number; passed: boolean; detail: string }[] };
export type IctExam = {
  id: string; title: string; instructions: string; durationMinutes: number;
  classIds: string[]; questions: ObjectiveQuestion[]; practicalTask: string;
  practicalMax: number; starterHtml: string; status: "DRAFT" | "PUBLISHED";
  section?: ExamSection; practicalRubric?: PracticalCriterion[];
  opensAt: string | null; closesAt: string | null;
  createdBy: string; createdAt: string; updatedAt: string;
};
export type IctAttempt = {
  id: string; examId: string; userId: string; studentId: string; name: string;
  admissionNumber: string; className: string; startedAt: string; deadline: string;
  submittedAt: string | null; revision: number; answers: Record<string, string>;
  html: string; objectiveScore: number | null; practicalScore: number | null;
  feedback: string; gradedBy: string | null; snapshot: IctExam;
  autoPractical?: PracticalMark;
  practicalOverrides?: { previousScore: number | null; score: number; reason: string; by: string; at: string }[];
};
export type StudentExam = Omit<IctExam, "questions" | "createdBy" | "practicalRubric"> & {
  questionCount: number;
  questions?: Omit<ObjectiveQuestion, "answer">[];
};
export type StudentAttempt = Omit<IctAttempt, "snapshot" | "objectiveScore" | "practicalScore" | "feedback" | "gradedBy" | "autoPractical" | "practicalOverrides">;
export function hasHtmlPractical(exam: Pick<IctExam, "section">): boolean { return exam.section !== "PRIMARY"; }
export function schoolArm(section: string, levelName = ""): ExamSection {
  const value = section.trim().toUpperCase().replace(/[_-]+/g, " ");
  if (/\b(PRIMARY|NURSERY|PREPARATORY|PREP|RECEPTION|KINDERGARTEN|CRECHE)\b/.test(value) || /PRIME\s*ROSE/.test(value)) return "PRIMARY";
  if (/\b(SECONDARY|COLLEGE|JUNIOR|SENIOR|JSS|SSS|UCC)\b/.test(value)) return "SECONDARY";
  return /\b(?:JSS?|SSS?)\s*\d|\b(?:JUNIOR|SENIOR|SECONDARY|COLLEGE)\b/i.test(levelName || value) ? "SECONDARY" : "PRIMARY";
}
export function examClassName(levelName: string, groupName: string): string {
  const level = levelName.trim(), group = groupName.trim();
  return !level || group.toLowerCase().startsWith(level.toLowerCase()) ? group : `${level} ${group}`.trim();
}
export function defaultPracticalRubric(): PracticalCriterion[] {
  const rule = (id: string, label: string, kind: PracticalCriterion["kind"], points: number, selector = "", expected = "", property = "", minCount = 1): PracticalCriterion => ({ id, label, kind, points, selector, expected, property, minCount });
  return [rule("document", "Complete HTML5 document structure", "document", 4), rule("title", "A nonempty page title", "text", 2, "head > title"), rule("heading", "School name in the main heading", "text", 3, "body h1", "Unicorn Cosmopolitan College"), rule("paragraph", "A paragraph about a favourite subject", "text", 3, "body p"), rule("list", "An unordered list with three items", "element", 3, "body ul > li", "", "", 3), rule("colour", "Blue main heading", "style", 3, "body h1", "blue", "color"), rule("spacing", "20px body padding", "style", 2, "body", "20px", "padding")];
}

/** Plain text import: numbered questions, A-D (or A-F) options, Answer: B. */
export function parseObjectiveQuestions(input: string): ObjectiveQuestion[] {
  const blocks = input.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "").trim().split(/\n(?=[\t ]*\d+[\t ]*[.)][\t ]+)/);
  if (!input.trim()) throw new Error("Paste at least one numbered question.");
  if (blocks.length > 200) throw new Error("Import up to 200 questions at a time.");
  return blocks.map((block, index) => {
    const lines = block.split("\n").map(s => s.trim()).filter(Boolean);
    const heading = lines.shift()?.match(/^\d+\s*[.)]\s+(.+)$/);
    if (!heading) throw new Error(`Question ${index + 1}: start with a number, for example 1. What is HTML?`);
    let text = heading[1]!;
    const options: ObjectiveQuestion["options"] = [];
    let answer: string | undefined;
    let image: ObjectiveQuestion["image"];
    for (const line of lines) {
      if (line.startsWith("[Image:")) {
        const match = line.match(/^\[Image: (\/ict-assets\/pictoblox\/[a-z0-9-]+\.svg) \| (.{1,500})\]$/);
        if (!match || image || options.length || answer) throw new Error(`Question ${index + 1}: place one valid local block image directly after the question text.`);
        image = {src:match[1]!,alt:match[2]!}; continue;
      }
      const key = line.match(/^(?:correct\s+answer|answer|ans(?:wer)?\.?|correct)\s*[:=\-]\s*([A-F])(?:\s*[.)])?\s*$/i);
      const option = line.match(/^([A-F])\s*[.)]\s*(.+)$/i);
      if (key) {
        if (answer) throw new Error(`Question ${index + 1}: include only one answer line.`);
        answer = key[1]!.toUpperCase();
      } else if (option) {
        if (answer) throw new Error(`Question ${index + 1}: put the answer after the options.`);
        options.push({ label: option[1]!.toUpperCase(), text: option[2]! });
      } else if (answer) {
        throw new Error(`Question ${index + 1}: unexpected text after the answer.`);
      } else if (options.length) {
        options[options.length - 1]!.text += "\n" + line;
      } else text += "\n" + line;
    }
    if (options.length < 2 || options.length > 6 || options.some((o, i) => o.label !== String.fromCharCode(65 + i))) {
      throw new Error(`Question ${index + 1}: use consecutive options A, B, C, D (two to six choices).`);
    }
    if (!answer || !options.some(o => o.label === answer)) throw new Error(`Question ${index + 1}: add a valid answer line, for example Answer: B.`);
    return { id: `q${index + 1}`, text, options, answer, ...(image?{image}:{}) };
  });
}

export function objectiveQuestionsToText(questions: ObjectiveQuestion[]): string {
  return questions.map((q,i)=>`${i+1}. ${q.text}${q.image?`\n[Image: ${q.image.src} | ${q.image.alt}]`:""}\n${q.options.map(o=>`${o.label}. ${o.text}`).join("\n")}\nAnswer: ${q.answer}`).join("\n\n");
}

export function publicExam(exam: IctExam, includeQuestions = false): StudentExam {
  const { questions, createdBy: _createdBy, practicalRubric: _rubric, ...rest } = exam;
  return { ...rest, questionCount: questions.length, ...(includeQuestions ? { questions: questions.map(({ answer: _answer, ...q }) => q) } : {}) };
}

export function publicAttempt(attempt: IctAttempt): StudentAttempt {
  const { snapshot: _snapshot, objectiveScore: _objectiveScore, practicalScore: _practicalScore, feedback: _feedback, gradedBy: _gradedBy, autoPractical: _auto, practicalOverrides: _overrides, ...rest } = attempt;
  return rest;
}

export function markObjectives(exam: IctExam, answers: Record<string, string>): number {
  return exam.questions.reduce((score, q) => score + Number(answers[q.id] === q.answer), 0);
}

export function examWindowOpen(exam: Pick<IctExam, "status" | "opensAt" | "closesAt">, now = Date.now()): boolean {
  return exam.status === "PUBLISHED" && (!exam.opensAt || now >= Date.parse(exam.opensAt)) && (!exam.closesAt || now < Date.parse(exam.closesAt));
}

export function examDeadline(exam: IctExam, now: number): string {
  return new Date(Math.min(now + exam.durationMinutes * 60000, exam.closesAt ? Date.parse(exam.closesAt) : Infinity)).toISOString();
}

export function validateAttemptInput(exam: IctExam, input: Record<string, unknown>): { answers: Record<string, string>; html: string } {
  if (!input.answers || typeof input.answers !== "object" || Array.isArray(input.answers)) throw new Error("Answers must be an object.");
  if (typeof input.html !== "string" || input.html.length > 200000) throw new Error("HTML must be text, up to 200,000 characters.");
  const answers: Record<string, string> = {};
  for (const [id, value] of Object.entries(input.answers)) {
    const q = exam.questions.find(q => q.id === id);
    if (!q || typeof value !== "string" || !q.options.some(o => o.label === value)) throw new Error("An answer does not match this exam's questions.");
    answers[id] = value;
  }
  return { answers, html: hasHtmlPractical(exam) ? input.html : "" };
}

export const QUESTION_FORMAT_EXAMPLE = `1. What does HTML stand for?
A. HyperText Markup Language
B. High Transfer Machine Language
C. Home Tool Markup Language
D. Hyperlink Text Management Language
Answer: A

2. Which tag creates a paragraph?
A. <h1>
B. <p>
C. <img>
D. <title>
Answer: B`;

export const HTML_BLUEPRINT = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>My webpage</title>
</head>
<body>
  $0
</body>
</html>`;

/** Preview is also sandboxed without script, form, or same-origin permissions. */
export function previewDocument(html: string): string {
  const safe = html.replace(/<\s*(?:meta|base)\b[^>]*>/gi, "");
  const origin = typeof window !== "undefined" ? window.location.origin : "https://ict.primeroseandunicorn.com";
  return `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob: ${origin}/ict-assets/social-club.svg; font-src data:; form-action 'none'; base-uri 'none';">${safe}`;
}
