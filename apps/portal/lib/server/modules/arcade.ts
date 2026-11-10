import { checkRateLimit, prisma } from "@duga/core/server";
import type { Ctx } from "@/app/api/v1/[...path]/route";
import { arcadeQuestionCount, isArcadeGame, MAX_ARCADE_QUESTIONS, type ArcadePrompt, type ArcadeQuestion } from "@/lib/arcade";
import type { Module } from ".";
import { can, str } from "../helpers";

function fail(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}

function game(value: unknown) {
  if (!isArcadeGame(value)) fail("Choose a valid game.");
  return value;
}

function student(ctx: Ctx) {
  can(ctx, "games:play");
  const user = ctx.session.user;
  if (!user.student || user.role !== "STUDENT") fail("Sign in as a student to use school challenges.", 403);
  return { schoolId: user.schoolId, studentId: user.student.id, classGroupId: user.student.currentClassGroupId };
}

function authorClasses(ctx: Ctx) {
  can(ctx, "games:manage");
  const user = ctx.session.user;
  const teacherId = user.teacher?.id;
  if (user.role === "TEACHER" && !teacherId) fail("A teacher profile is required.", 403);
  return {
    schoolId: user.schoolId,
    ...(user.role === "TEACHER" ? { OR: [{ formTeacherId: teacherId }, { classSubjects: { some: { teacherId } } }] } : {}),
  };
}

function parseQuestions(value: unknown): ArcadeQuestion[] {
  if (!Array.isArray(value) || value.length > MAX_ARCADE_QUESTIONS) fail(`Use up to ${MAX_ARCADE_QUESTIONS} questions.`);
  return value.map((row: Partial<ArcadeQuestion> | null, index) => {
    const question = typeof row?.question === "string" ? row.question.trim() : "";
    const options = Array.isArray(row?.options) ? row.options.map((option) => typeof option === "string" ? option.trim() : "") : [];
    const correctIndex = row?.correctIndex;
    if (!question || question.length > 500 || options.length < 2 || options.length > 4 ||
      options.some((option) => !option || option.length > 200) || new Set(options).size !== options.length ||
      typeof correctIndex !== "number" || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      fail(`Question ${index + 1} needs a prompt, 2–4 different choices, and a correct answer.`);
    }
    return { question, options, correctIndex };
  });
}

function questionSet(value: unknown) {
  return value as ArcadeQuestion[];
}

function prompt(record: { id: string; step: number; deadline: Date; questions: unknown }): ArcadePrompt | null {
  const questions = questionSet(record.questions);
  const question = questions[record.step];
  return question ? {
    id: record.id, step: record.step, total: questions.length, deadline: record.deadline.getTime(),
    question: question.question, options: question.options,
  } : null;
}

export const arcadeModule: Module = {
  actions: {
    setup: async (ctx) => {
      const classes = await prisma.classGroup.findMany({
        where: authorClasses(ctx), select: { id: true, name: true, level: { select: { name: true } } }, orderBy: { name: "asc" },
      });
      const user = ctx.session.user;
      const banks = await prisma.arcadeBank.findMany({
        where: { schoolId: user.schoolId, authorId: user.id, classGroupId: { in: classes.map((item) => item.id) } },
        select: { classGroupId: true, kind: true, seconds: true, questions: true },
      });
      return { classes, banks };
    },
    saveBank: async (ctx) => {
      const classGroupId = str(ctx.body.classGroupId);
      const kind = game(ctx.body.kind);
      if (kind === "tic") fail("Tic Tac Toe is free play.");
      const group = classGroupId && await prisma.classGroup.findFirst({ where: { ...authorClasses(ctx), id: classGroupId }, select: { id: true } });
      if (!group) fail("Choose a class you are allowed to teach.", 403);
      const seconds = Number(ctx.body.seconds);
      if (!Number.isInteger(seconds) || seconds < 5 || seconds > 120) fail("Set a time of 5–120 seconds per question.");
      const questions = parseQuestions(ctx.body.questions);
      const { schoolId, id: authorId } = ctx.session.user;
      const key = { schoolId, classGroupId: group.id, authorId, kind };
      if (!questions.length) {
        await prisma.arcadeBank.deleteMany({ where: key });
        return { saved: 0 };
      }
      await prisma.arcadeBank.upsert({
        where: { schoolId_classGroupId_authorId_kind: key },
        create: { ...key, seconds, questions },
        update: { seconds, questions },
      });
      return { saved: questions.length };
    },
    scores: async (ctx) => {
      can(ctx, "games:play");
      const schoolId = ctx.session.user.schoolId;
      const studentId = ctx.session.user.student?.id;
      const [overall, personal] = await Promise.all([
        prisma.arcadeScore.groupBy({ by: ["kind"], where: { schoolId }, _max: { bestScore: true } }),
        studentId ? prisma.arcadeScore.findMany({ where: { schoolId, studentId }, select: { kind: true, bestScore: true } }) : [],
      ]);
      return {
        overall: Object.fromEntries(overall.map((entry) => [entry.kind, entry._max.bestScore ?? 0])),
        personal: Object.fromEntries(personal.map((entry) => [entry.kind, entry.bestScore])),
      };
    },
    saveScore: async (ctx) => {
      const { schoolId, studentId } = student(ctx);
      const kind = game(ctx.body.kind);
      const bestScore = Number(ctx.body.score);
      if (!Number.isInteger(bestScore) || bestScore < 0 || bestScore > 1_000_000) fail("Invalid game score.");
      if (!checkRateLimit(`arcade:score:${studentId}`, 60, 60_000).allowed) fail("Try saving the score again in a minute.", 429);
      const key = { schoolId, studentId, kind };
      await prisma.arcadeScore.createMany({ data: [{ ...key, bestScore }], skipDuplicates: true });
      await prisma.arcadeScore.updateMany({ where: { ...key, bestScore: { lt: bestScore } }, data: { bestScore } });
      return { saved: true };
    },
    rankings: async (ctx) => {
      can(ctx, "games:play");
      const kind = game(ctx.query.get("kind"));
      const schoolId = ctx.session.user.schoolId;
      const scores = await prisma.arcadeScore.findMany({
        where: { schoolId, kind, bestScore: { gt: 0 } },
        orderBy: [{ bestScore: "desc" }, { studentId: "asc" }], take: 30,
      });
      const students = await prisma.student.findMany({
        where: { schoolId, status: "ACTIVE", id: { in: scores.map((entry) => entry.studentId) } },
        select: { id: true, user: { select: { firstName: true, lastName: true } } },
      });
      const names = new Map(students.map(({ id, user }) => [id, `${user.firstName} ${user.lastName.charAt(0)}.`]));
      return scores.flatMap(({ studentId, bestScore }) => {
        const name = names.get(studentId);
        return name ? [{ name, score: bestScore, you: studentId === ctx.session.user.student?.id }] : [];
      }).slice(0, 10);
    },
    challenge: async (ctx) => {
      const { schoolId, studentId, classGroupId } = student(ctx);
      const kind = game(ctx.body.kind);
      const round = str(ctx.body.round);
      const use = Number(ctx.body.use);
      if (!round || !/^[a-f0-9-]{36}$/i.test(round) || !Number.isInteger(use) || use < 0 || use > 6) fail("Invalid game round.");
      const total = arcadeQuestionCount(kind, use);
      if (!total) fail("This game has no question rewards.");
      if (total > MAX_ARCADE_QUESTIONS) fail("You’ve used all the rewards for this round.");
      if (!classGroupId) fail("Your class has no question bank for this game.");
      if (!checkRateLimit(`arcade:challenge:${studentId}`, 60, 60_000).allowed) fail("Try again in a minute.", 429);
      const key = { schoolId, studentId, kind, round, use };
      const previous = use ? await prisma.arcadeChallenge.findUnique({
        where: { schoolId_studentId_kind_round_use: { ...key, use: use - 1 } },
      }) : null;
      if (use && (!previous || previous.failed || prompt(previous))) fail("Finish the previous challenge first.");

      const existing = await prisma.arcadeChallenge.findUnique({ where: { schoolId_studentId_kind_round_use: key } });
      if (existing) {
        if (existing.failed || existing.deadline.getTime() < Date.now()) fail("This challenge has ended.");
        return prompt(existing);
      }
      const banks = await prisma.arcadeBank.findMany({
        where: { schoolId, classGroupId, kind },
        orderBy: { updatedAt: "desc" },
        select: { seconds: true, questions: true },
      });
      const bank = banks.find((entry) => questionSet(entry.questions).length >= total);
      if (!bank) fail(`Your teacher needs at least ${total} questions for this challenge.`);
      const questions = [...questionSet(bank.questions)];
      for (let i = questions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [questions[i], questions[j]] = [questions[j]!, questions[i]!];
      }
      const deadline = new Date(Date.now() + bank.seconds * 1000);
      if (Math.random() < 0.04) {
        await prisma.arcadeChallenge.deleteMany({ where: { deadline: { lt: new Date(Date.now() - 86_400_000) } } });
      }
      const saved = await prisma.arcadeChallenge.upsert({
        where: { schoolId_studentId_kind_round_use: key },
        create: { ...key, questions: questions.slice(0, total), seconds: bank.seconds, deadline },
        update: {},
      });
      return prompt(saved);
    },
    answer: async (ctx) => {
      const { schoolId, studentId } = student(ctx);
      const id = str(ctx.body.id);
      const step = Number(ctx.body.step);
      const choice = Number(ctx.body.choice);
      if (!id || !Number.isInteger(step) || !Number.isInteger(choice)) fail("Invalid answer.");
      const record = await prisma.arcadeChallenge.findFirst({ where: { id, schoolId, studentId } });
      const current = record && questionSet(record.questions)[record.step];
      if (!record || !current || record.failed || record.step !== step) fail("This question is no longer active.");
      const correct = record.deadline.getTime() >= Date.now() && choice === current.correctIndex;
      const deadline = new Date(Date.now() + record.seconds * 1000);
      const updated = await prisma.arcadeChallenge.updateMany({
        where: { id, step, failed: false },
        data: correct ? { step: step + 1, deadline } : { failed: true },
      });
      if (!updated.count) fail("This question was already answered.");
      return { correct, next: correct ? prompt({ ...record, step: step + 1, deadline }) : null };
    },
  },
};
