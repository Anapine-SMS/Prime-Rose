import { preparedPapers } from "./ict-prepared-papers";
import { randomUUID } from "node:crypto";
import { prisma, getSession } from "@duga/core/server";
import type { Prisma } from "@prisma/client";
import { sectionsOfAdmin } from "./helpers";
import { ICT_EXAM_PREFIX, ICT_ATTEMPT_PREFIX, parseObjectiveQuestions, publicExam, publicAttempt, markObjectives, examWindowOpen, examDeadline, validateAttemptInput, type IctExam, type IctAttempt, schoolArm, examClassName, hasHtmlPractical } from "../ict-exam";
import { automaticallyMarkPractical, validatePracticalRubric, markHtmlPractical } from "./ict-practical-marking";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;
type Tx = Prisma.TransactionClient;
export class IctError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const examKey = (id: string) => ICT_EXAM_PREFIX + id;
const attemptKey = (examId: string, studentId: string) => `${ICT_ATTEMPT_PREFIX}${examId}.${studentId}`;
const json = (value: object) => value as unknown as Prisma.InputJsonValue;
async function read<T>(tx: Tx, schoolId: string, key: string): Promise<T | null> {
  const row = await tx.schoolSetting.findUnique({ where: { schoolId_key: { schoolId, key } } });
  return row ? row.value as unknown as T : null;
}
async function list<T>(tx: Tx, schoolId: string, prefix: string): Promise<T[]> {
  const rows = await tx.schoolSetting.findMany({ where: { schoolId, key: { startsWith: prefix } }, orderBy: { createdAt: "desc" } });
  return rows.map(row => row.value as unknown as T);
}
async function write(tx: Tx, schoolId: string, key: string, value: object) {
  await tx.schoolSetting.upsert({ where: { schoolId_key: { schoolId, key } }, create: { schoolId, key, value: json(value) }, update: { value: json(value) } });
}
async function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let retry = 0; ; retry++) {
    try { return await prisma.$transaction(fn, { isolationLevel: "Serializable", timeout: 20000 }); }
    catch (e) {
      if (retry < 3 && e && typeof e === "object" && "code" in e && ["P2034", "P2002"].includes(String(e.code))) continue;
      throw e;
    }
  }
}

export async function ictSession(): Promise<Session> {
  const session = await getSession();
  if (!session) throw new IctError("Sign in with your school portal account.", 401);
  if (session.user.mustChangePassword) throw new IctError("Set your personal password before continuing.", 428);
  if (!["STUDENT", "TEACHER", "OWNER", "ADMIN"].includes(session.user.role)) throw new IctError("This exam portal is for students and examiners.", 403);
  if (session.user.role === "ADMIN" && session.user.admin && !(await sectionsOfAdmin(session.user.admin.id, session.user.schoolId)).length) throw new IctError("No school sections are assigned to your account.", 403);
  if (session.user.role === "STUDENT") {
    const student = session.user.student;
    const cls = student?.currentClassGroupId ? await prisma.classGroup.findFirst({ where: { id: student.currentClassGroupId, schoolId: session.user.schoolId }, include: { level: true } }) : null;
    if (!student || student.status === "WITHDRAWN" || !cls) throw new IctError("You need an active class enrolment to take this exam.", 403);
  }
  return session;
}

async function allowedClasses(session: Session) {
  const { user } = session;
  const sections = user.role === "ADMIN" && user.admin ? await sectionsOfAdmin(user.admin.id, user.schoolId) : undefined;
  return prisma.classGroup.findMany({
    where: { schoolId: user.schoolId, ...(sections ? { level: { section: { in: sections } } } : {}), ...(user.role === "TEACHER" ? { OR: [{ classSubjects: { some: { teacherId: user.teacher?.id ?? "__none__" } } }, { formTeacherId: { in: [user.teacher?.id, user.id].filter((id): id is string => !!id) } }] } : {}) },
    select: { id: true, name: true, level: { select: { name: true, section: true } }, session: { select: { name: true } } }, orderBy: { name: "asc" },
  });
}
function canManage(session: Session, exam?: IctExam) {
  if (session.user.role === "STUDENT" || (exam && session.user.role === "TEACHER" && exam.createdBy !== session.user.id)) throw new IctError("You cannot manage this exam.", 403);
}
function canTake(session: Session, exam: IctExam) {
  if (session.user.role !== "STUDENT" || !session.user.student || !exam.classIds.includes(session.user.student.currentClassGroupId ?? "")) throw new IctError("This exam is not assigned to your class.", 403);
}
function expire(attempt: IctAttempt, now: number) {
  if (!attempt.submittedAt && now >= Date.parse(attempt.deadline)) {
    attempt.submittedAt = attempt.deadline;
    attempt.objectiveScore = markObjectives(attempt.snapshot, attempt.answers);
    automaticallyMarkPractical(attempt);
    attempt.revision++;
  }
  return attempt;
}
function studentView(exam: IctExam, attempt: IctAttempt | null) {
  return { exam: publicExam(attempt?.snapshot ?? exam, !!attempt), attempt: attempt ? publicAttempt(attempt) : null, serverTime: new Date().toISOString() };
}

export async function ictBootstrap(session: Session) {
  const { user } = session;
  const exams = await list<IctExam>(prisma, user.schoolId, ICT_EXAM_PREFIX);
  const actor = { id: user.id, name: `${user.firstName} ${user.lastName}`, role: user.role, admissionNumber: user.student?.admissionNumber };
  if (user.role !== "STUDENT") {
    const classes = await allowedClasses(session);
    const allowed = new Set(classes.map(c => c.id));
    return { actor: { ...actor, section: new Set(classes.map(c => schoolArm(c.level.section, c.level.name))).size === 1 ? schoolArm(classes[0]!.level.section, classes[0]!.level.name) : "MIXED" }, classes: classes.map(c => ({ ...c, name: examClassName(c.level.name, c.name), schoolSection: c.level.section, section: schoolArm(c.level.section, c.level.name) })), exams: exams.filter(exam => (user.role !== "TEACHER" || exam.createdBy === user.id) && exam.classIds.every(id => allowed.has(id))), serverTime: new Date().toISOString() };
  }
  const available = exams.filter(exam => exam.status === "PUBLISHED" && exam.classIds.includes(user.student!.currentClassGroupId ?? ""));
  const views = [];
  for (const exam of available) {
    const attempt = await transaction(async tx => {
      const key = attemptKey(exam.id, user.student!.id);
      const attempt = await read<IctAttempt>(tx, user.schoolId, key);
      if (attempt && !attempt.submittedAt && Date.now() >= Date.parse(attempt.deadline)) {
        expire(attempt, Date.now()); await write(tx, user.schoolId, key, attempt);
      }
      return attempt;
    });
    views.push(studentView(exam, attempt));
  }
  const [currentClass, profile] = await Promise.all([
    prisma.classGroup.findFirst({ where: { id: user.student!.currentClassGroupId!, schoolId: user.schoolId }, include: { level: true, session: true } }),
    prisma.student.findFirst({ where: { id: user.student!.id, schoolId: user.schoolId, userId: user.id }, select: { photoUrl: true, admissionNumber: true, user: { select: { firstName: true, lastName: true, avatarUrl: true } } } }),
  ]);
  return { actor: { ...actor,
    name: profile ? `${profile.user.firstName} ${profile.user.lastName}` : actor.name,
    admissionNumber: profile?.admissionNumber ?? actor.admissionNumber,
    photoUrl: profile?.photoUrl || profile?.user.avatarUrl || null,
    className: currentClass ? [...new Set([currentClass.level.name, currentClass.name].filter(Boolean))].join(" ") : null,
    academicSession: currentClass?.session.name ?? null,
    section: schoolArm(currentClass?.level.section ?? user.student!.section, currentClass?.level.name),
  }, classes: [], exams: views, serverTime: new Date().toISOString() };
}

export async function ictAction(session: Session, body: Record<string, unknown>) {
  const { user } = session;
  const action = String(body.action ?? "");
  if (action === "preparedPapers") { canManage(session); return { papers: preparedPapers() }; }
  if (action === "previewPractical") {
    canManage(session);
    const maximum = Number(body.practicalMax);
    if (!Number.isInteger(maximum) || maximum < 1 || maximum > 100 || typeof body.html !== "string" || body.html.length > 200000) throw new IctError("Provide valid practical marks and up to 200,000 characters of model HTML.");
    try { return { mark: markHtmlPractical(body.html, validatePracticalRubric(body.practicalRubric, maximum)) }; } catch(e) { throw new IctError((e as Error).message); }
  }
  if (action === "saveExam") {
    canManage(session);
    const input = body.exam as Record<string, unknown> | undefined;
    if (!input || typeof input !== "object") throw new IctError("Exam details are required.");
    const classes = await allowedClasses(session);
    const classIds = Array.isArray(input.classIds) ? [...new Set(input.classIds.filter((id): id is string => typeof id === "string"))] : [];
    if (!classIds.length || !classIds.every(id => classes.some(c => c.id === id))) throw new IctError("Choose classes you are assigned to teach.", 403);
    const section = input.section === "PRIMARY" ? "PRIMARY" : "SECONDARY";
    if (!classIds.every(id => schoolArm(classes.find(c => c.id === id)!.level.section, classes.find(c => c.id === id)!.level.name) === section)) throw new IctError("Assign only classes from the selected school arm.");
    const title = String(input.title ?? "").trim();
    const durationMinutes = Number(input.durationMinutes);
    const practicalMax = section === "PRIMARY" ? 0 : Number(input.practicalMax);
    if (!title || title.length > 160) throw new IctError("Enter an exam title of up to 160 characters.");
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 240) throw new IctError("Duration must be 1–240 minutes.");
    if (section === "SECONDARY" && (!Number.isInteger(practicalMax) || practicalMax < 1 || practicalMax > 100)) throw new IctError("Practical marks must be 1–100.");
    let questions;
    try { questions = parseObjectiveQuestions(String(input.questionText ?? "")); } catch (e) { throw new IctError((e as Error).message); }
    const instructions = String(input.instructions ?? "").trim();
    const practicalTask = section === "PRIMARY" ? "" : String(input.practicalTask ?? "").trim();
    const starterHtml = section === "PRIMARY" ? "" : String(input.starterHtml ?? "");
    let practicalRubric;
    try { practicalRubric = section === "PRIMARY" ? [] : validatePracticalRubric(input.practicalRubric, practicalMax); } catch (e) { throw new IctError((e as Error).message); }
    if (!instructions || (section === "SECONDARY" && !practicalTask) || instructions.length > 10000 || practicalTask.length > 20000 || starterHtml.length > 200000) throw new IctError("Add instructions and a practical task within the text limits.");
    const date = (value: unknown) => value ? new Date(String(value)).toISOString() : null;
    let opensAt: string | null, closesAt: string | null;
    try { opensAt = date(input.opensAt); closesAt = date(input.closesAt); } catch { throw new IctError("Enter valid opening and closing dates."); }
    if (opensAt && closesAt && Date.parse(closesAt) <= Date.parse(opensAt)) throw new IctError("Closing time must be after opening time.");
    if (!["DRAFT", "PUBLISHED"].includes(String(input.status))) throw new IctError("Choose draft or published.");
    const id = input.id ? String(input.id) : randomUUID();
    const exam = await transaction(async tx => {
      const existing = await read<IctExam>(tx, user.schoolId, examKey(id));
      if (input.id && !existing) throw new IctError("Exam not found.", 404);
      canManage(session, existing ?? undefined);
      const used = await tx.schoolSetting.count({ where: { schoolId: user.schoolId, key: { startsWith: `${ICT_ATTEMPT_PREFIX}${id}.` } } });
      if (used) throw new IctError("Students have already started this exam. Create a new exam to change its questions, classes or timing.", 409);
      const now = new Date().toISOString();
      const exam: IctExam = { id, title, section, practicalRubric, durationMinutes, practicalMax, classIds, instructions, practicalTask, starterHtml, questions, opensAt, closesAt, status: input.status as IctExam["status"], createdBy: existing?.createdBy ?? user.id, createdAt: existing?.createdAt ?? now, updatedAt: now };
      await write(tx, user.schoolId, examKey(id), exam);
      return exam;
    });
    return { exam };
  }

  const examId = String(body.examId ?? "");
  if (!/^[\w-]{1,100}$/.test(examId)) throw new IctError("Select a valid exam.");
  if (action === "results" || action === "grade") {
    canManage(session);
    return transaction(async tx => {
      const exam = await read<IctExam>(tx, user.schoolId, examKey(examId));
      if (!exam) throw new IctError("Exam not found.", 404);
      canManage(session, exam);
      if (action === "grade") {
        const studentId = String(body.studentId ?? "");
        const key = attemptKey(examId, studentId);
        const attempt = await read<IctAttempt>(tx, user.schoolId, key);
        if (!attempt) throw new IctError("Attempt not found.", 404);
        expire(attempt, Date.now());
        if (!attempt.submittedAt) throw new IctError("Wait for this student to submit.", 409);
        if (!hasHtmlPractical(attempt.snapshot)) throw new IctError("Primary exams contain objective questions only; there is no online practical to mark.");
        const score = Number(body.practicalScore);
        if (body.practicalScore === "" || body.practicalScore == null || !Number.isFinite(score) || score < 0 || score > attempt.snapshot.practicalMax) throw new IctError(`Enter a practical mark between 0 and ${attempt.snapshot.practicalMax}.`);
        if (attempt.autoPractical && score !== attempt.practicalScore) {
          const reason = String(body.feedback ?? "").trim();
          if (!reason) throw new IctError("Give a reason when overriding an automatic mark.");
          (attempt.practicalOverrides ??= []).push({ previousScore: attempt.practicalScore, score, reason: reason.slice(0,5000), by: user.id, at: new Date().toISOString() });
        }
        attempt.practicalScore = score; attempt.feedback = String(body.feedback ?? "").slice(0,5000); attempt.gradedBy = user.id;
        await write(tx, user.schoolId, key, attempt);
      }
      const attempts = await list<IctAttempt>(tx, user.schoolId, `${ICT_ATTEMPT_PREFIX}${examId}.`);
      for (const attempt of attempts) {
        if (!attempt.submittedAt && Date.now() >= Date.parse(attempt.deadline)) { expire(attempt, Date.now()); await write(tx, user.schoolId, attemptKey(examId, attempt.studentId), attempt); }
      }
      return { exam, attempts };
    });
  }
  if (!["start", "save", "submit"].includes(action)) throw new IctError("Unknown exam action.");
  return transaction(async tx => {
    const exam = await read<IctExam>(tx, user.schoolId, examKey(examId));
    if (!exam) throw new IctError("Exam not found.", 404);
    canTake(session, exam);
    const key = attemptKey(examId, user.student!.id);
    let attempt = await read<IctAttempt>(tx, user.schoolId, key);
    const now = Date.now();
    if (!attempt) {
      if (action !== "start") throw new IctError("Start this exam first.", 409);
      if (!examWindowOpen(exam, now)) throw new IctError("This exam is not open. Check its opening and closing times.", 403);
      const cls = await tx.classGroup.findUnique({ where: { id: user.student!.currentClassGroupId! }, select: { name: true } });
      attempt = { id: randomUUID(), examId, userId: user.id, studentId: user.student!.id, admissionNumber: user.student!.admissionNumber, name: `${user.firstName} ${user.lastName}`, className: cls?.name ?? "", startedAt: new Date(now).toISOString(), deadline: examDeadline(exam, now), revision: 0, submittedAt: null, answers: {}, html: exam.starterHtml, objectiveScore: null, practicalScore: null, feedback: "", gradedBy: null, snapshot: exam };
      await write(tx, user.schoolId, key, attempt);
    }
    if (!attempt.submittedAt && now >= Date.parse(attempt.deadline)) {
      expire(attempt, now); await write(tx, user.schoolId, key, attempt);
    }
    if (action !== "start" && !attempt.submittedAt) {
      if (!Number.isInteger(body.revision) || body.revision !== attempt.revision) throw new IctError("A newer copy of your work was saved in another tab. Reload to continue from the saved version.", 409);
      let payload;
      try { payload = validateAttemptInput(attempt.snapshot, body); } catch (e) { throw new IctError((e as Error).message); }
      attempt.answers = payload.answers; attempt.html = payload.html; attempt.revision++;
      if (action === "submit") { attempt.submittedAt = new Date(now).toISOString(); attempt.objectiveScore = markObjectives(attempt.snapshot, attempt.answers); automaticallyMarkPractical(attempt); }
      await write(tx, user.schoolId, key, attempt);
    }
    return studentView(exam, attempt);
  });
}
