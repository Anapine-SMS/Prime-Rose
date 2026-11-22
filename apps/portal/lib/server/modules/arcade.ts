import { checkRateLimit, prisma } from "@duga/core/server";
import type { Ctx } from "@/app/api/v1/[...path]/route";
import { arcadeQuestionCount, isArcadeGame, MAX_ARCADE_QUESTIONS, type ArcadePrompt, type ArcadeQuestion } from "@/lib/arcade";
import { playPermit, readArcadeToken, recipientAssignment } from "../arcade-access";
import { createShare, lobby, createRoom, joinRoom, getRoom, roomAction, roomReward, sessionActor } from "../arcade-rooms";
import { parseMatchAction } from "@/lib/arcade-match";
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

function activeRecipients(ctx: Ctx) {
  const classes = authorClasses(ctx);
  return {
    schoolId: classes.schoolId,
    status: "ACTIVE" as const,
    ...(ctx.session.user.role === "TEACHER" ? { currentClassGroup: classes } : {}),
  };
}

function targetIds(value: unknown) {
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || !id.trim())) fail("Choose valid recipients.");
  return [...new Set(value as string[])];
}

async function assignedBanks(ctx: Ctx, kind: string) {
  const { schoolId, studentId, classGroupId } = student(ctx);
  const banks = await prisma.arcadeBank.findMany({
    where: {
      schoolId, kind, startsAt: { lte: new Date() }, AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] }],
      OR: [
        { studentIds: { has: studentId } },
        ...(classGroupId ? [{ classIds: { has: classGroupId } }, { classGroupId }] : []),
      ],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
  });
  return banks.sort((a, b) => Number(b.studentIds.includes(studentId)) - Number(a.studentIds.includes(studentId)));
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
    share: async ctx => createShare(sessionActor(ctx), String(ctx.body.bankId ?? "")),
    lobby: async ctx => lobby(sessionActor(ctx), String(ctx.query.get("kind") ?? "")),
    createRoom: async ctx => createRoom(sessionActor(ctx), String(ctx.body.bankId ?? ""), str(ctx.body.studentId)),
    joinRoom: async ctx => joinRoom(sessionActor(ctx), String(ctx.body.roomId ?? "")),
    room: async ctx => getRoom(sessionActor(ctx), String(ctx.query.get("roomId") ?? "")),
    move: async ctx => roomAction(sessionActor(ctx), String(ctx.body.roomId ?? ""), Number(ctx.body.revision), parseMatchAction(ctx.body.move), str(ctx.body.challengeId)),
    roomReward: async ctx => {
      const action = ctx.body.rewardAction;
      if (action !== "start" && action !== "answer" && action !== "claim") fail("Choose a valid reward action.");
      return roomReward(sessionActor(ctx), String(ctx.body.roomId ?? ""), action, ctx.body);
    },
    setup: async (ctx) => {
      const user = ctx.session.user;
      const classScope = authorClasses(ctx);
      const [classes, students, banks] = await Promise.all([
        prisma.classGroup.findMany({
          where: classScope, select: { id: true, name: true, level: { select: { name: true } } }, orderBy: { name: "asc" },
        }),
        prisma.student.findMany({
          where: activeRecipients(ctx), orderBy: [{ user: { lastName: "asc" } }, { user: { firstName: "asc" } }],
          select: { id: true, currentClassGroupId: true, user: { select: { firstName: true, lastName: true } } },
        }),
        prisma.arcadeBank.findMany({
          where: { schoolId: user.schoolId, authorId: user.id }, orderBy: { updatedAt: "desc" },
          select: { id: true, startsAt: true, endsAt: true, subjectId: true, topic: true, title: true, classIds: true, studentIds: true, classGroupId: true, kind: true, seconds: true, questions: true },
        }),
      ]);
      const subjects = await prisma.subject.findMany({ where: { schoolId: user.schoolId, ...(user.role === "TEACHER" ? { classSubjects: { some: { teacherId: user.teacher!.id } } } : {}) }, select: { id: true, name: true } });
      return { subjects, classes, students, banks: banks.map((bank) => ({
        ...bank, classIds: bank.classIds.length || !bank.classGroupId ? bank.classIds : [bank.classGroupId],
      })) };
    },
    saveBank: async (ctx) => {
      const kind = game(ctx.body.kind);

      const classScope = authorClasses(ctx);
      const classIds = targetIds(ctx.body.classIds);
      const studentIds = targetIds(ctx.body.studentIds);
      if (!classIds.length && !studentIds.length) fail("Select at least one class or student.");
      const [classCount, studentCount] = await Promise.all([
        prisma.classGroup.count({ where: { ...classScope, id: { in: classIds } } }),
        prisma.student.count({ where: { ...activeRecipients(ctx), id: { in: studentIds } } }),
      ]);
      if (classCount !== classIds.length || studentCount !== studentIds.length) fail("Some recipients are outside your assigned classes or school.", 403);
      const title = str(ctx.body.title)?.trim();
      if (!title || title.length > 120) fail("Enter a title of up to 120 characters.");
      const seconds = Number(ctx.body.seconds);
      if (!Number.isInteger(seconds) || seconds < 5 || seconds > 120) fail("Set a time of 5–120 seconds per question.");
      const questions = parseQuestions(ctx.body.questions);
      const minimum = arcadeQuestionCount(kind, 0);
      if (questions.length < minimum) fail(`Add at least ${minimum} questions so students can earn the first reward.`);
      const { schoolId, id: authorId } = ctx.session.user;
      const startsAt = str(ctx.body.startsAt) ? new Date(String(ctx.body.startsAt)) : new Date();
      const endsAt = str(ctx.body.endsAt) ? new Date(String(ctx.body.endsAt)) : null;
      if (!endsAt) fail("Set an assignment end date.");
      if (!Number.isFinite(startsAt.getTime()) || (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt <= startsAt))) fail("Choose a valid assignment start and end time.");
      const subjectId = str(ctx.body.subjectId) ?? null;
      if (subjectId && !await prisma.classSubject.findFirst({ where: { schoolId, subjectId, ...(ctx.session.user.role === "TEACHER" ? { teacherId: ctx.session.user.teacher!.id } : {}) } })) fail("Choose a subject you teach.", 403);
      const topic = str(ctx.body.topic)?.trim().slice(0, 200) ?? null;
      if (!subjectId || !topic) fail("Choose the subject and enter the topic students are learning.");
      if (ctx.session.user.role === "TEACHER") {
        const taught = await prisma.classSubject.findMany({ where: { schoolId, subjectId, teacherId: ctx.session.user.teacher!.id }, select: { classGroupId: true } });
        const taughtIds = taught.map(row => row.classGroupId);
        const invalidStudents = await prisma.student.count({ where: { id: { in: studentIds }, schoolId, OR: [{ currentClassGroupId: null }, { currentClassGroupId: { notIn: taughtIds } }] } });
        if (invalidStudents || classIds.some(id => !taughtIds.includes(id))) fail("Choose recipients you teach this subject.", 403);
      }
      const values = { startsAt, endsAt, subjectId, topic, classGroupId: null, classIds, studentIds, kind, title, seconds, questions };
      const id = str(ctx.body.id);
      if (id) {
        const updated = await prisma.arcadeBank.updateMany({ where: { id, schoolId, authorId }, data: values });
        if (!updated.count) fail("This assignment could not be found.", 404);
        return { id, saved: questions.length };
      }
      const bank = await prisma.arcadeBank.create({ data: { schoolId, authorId, ...values }, select: { id: true } });
      return { id: bank.id, saved: questions.length };
    },
    removeBank: async (ctx) => {
      authorClasses(ctx);
      const id = str(ctx.body.id);
      if (!id) fail("Choose a question assignment.");
      const { schoolId, id: authorId } = ctx.session.user;
      const result = await prisma.arcadeBank.deleteMany({ where: { id, schoolId, authorId } });
      if (!result.count) fail("This assignment could not be found.", 404);
      return { removed: true };
    },
    available: async (ctx) => {
      const { schoolId, studentId, classGroupId } = student(ctx);
      const banks = await prisma.arcadeBank.findMany({
        where: { schoolId, startsAt: { lte: new Date() }, AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] }], OR: [{ studentIds: { has: studentId } }, ...(classGroupId ? [{ classIds: { has: classGroupId } }, { classGroupId }] : [])] },
        select: { kind: true, questions: true },
      });
      return [...new Set(banks.filter(bank => isArcadeGame(bank.kind) && (bank.kind === "tic" || questionSet(bank.questions).length > 0)).map(bank => bank.kind))];
    },
    assignments: async (ctx) => {
      const kind = game(ctx.query.get("kind"));
      const banks = await assignedBanks(ctx, kind);
      return Promise.all(banks.map(async bank => ({ id: bank.id, title: bank.title, seconds: bank.seconds, endsAt: new Date(Math.min(bank.endsAt?.getTime() ?? Infinity, Date.now() + 7 * 86400000)), count: questionSet(bank.questions).length, offlineQuestions: questionSet(bank.questions), permit: await playPermit(bank, student(ctx).studentId) })));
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
      if (typeof ctx.body.permit === "string") {
        const permit = await readArcadeToken(ctx.body.permit, "arcade-play");
        const earnedAt = Number(ctx.body.earnedAt);
        if (!permit || permit.studentId !== studentId || permit.schoolId !== schoolId || permit.game !== kind || !Number.isFinite(earnedAt) || earnedAt > Date.now() + 5000 || earnedAt > Number(permit.validUntil) || earnedAt < Number(permit.iat) * 1000 - 1000) fail("The saved score has no valid assignment permit.", 403);
        const profile = await prisma.student.findFirst({ where: { id: studentId, schoolId, status: "ACTIVE" }, select: { currentClassGroupId: true } });
        const bank = profile && await prisma.arcadeBank.findFirst({ where: { id: String(permit.bankId), schoolId, kind, startsAt: { lte: new Date(earnedAt) }, AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: new Date(earnedAt) } }] }], ...recipientAssignment(studentId, profile.currentClassGroupId) } });
        if (!bank) fail("This game assignment was removed or changed.", 403);
      } else if (!(await assignedBanks(ctx, kind)).length) fail("Your teacher has not assigned this game.", 403);
      if (ctx.body.studentId && ctx.body.studentId !== studentId) fail("Sign in to the account that earned this score.", 403);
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
      const { schoolId, studentId } = student(ctx);
      const kind = game(ctx.body.kind);
      const round = str(ctx.body.round);
      const use = Number(ctx.body.use);
      if (!round || !/^[a-f0-9-]{36}$/i.test(round) || !Number.isInteger(use) || use < 0 || use > 1000) fail("Invalid game round.");
      const total = arcadeQuestionCount(kind, use);
      if (!total) fail("This game has no question rewards.");
      if (total > MAX_ARCADE_QUESTIONS) fail("You’ve used all the rewards for this round.");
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
      const assignedId = str(ctx.body.assignmentId);
      const banks = await assignedBanks(ctx, kind);
      if (!banks.length) fail("You have no question assignments for this game yet.");
      const bank = assignedId ? banks.find((entry) => entry.id === assignedId) :
        banks.find((entry) => questionSet(entry.questions).length > 0);
      if (!bank && assignedId) fail("This question assignment is no longer available to you.", 403);
      if (!bank || !questionSet(bank.questions).length) fail("Your assignment needs questions for this reward.");
      const questions = [...questionSet(bank.questions)];
      for (let i = questions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [questions[i], questions[j]] = [questions[j]!, questions[i]!];
      }
      const deadline = new Date(Math.min(bank.endsAt?.getTime() ?? Infinity, Date.now() + bank.seconds * 1000));
      if (Math.random() < 0.04) {
        await prisma.arcadeChallenge.deleteMany({ where: { deadline: { lt: new Date(Date.now() - 30 * 86_400_000) } } });
      }
      const saved = await prisma.arcadeChallenge.upsert({
        where: { schoolId_studentId_kind_round_use: key },
        create: { ...key, bankId: bank.id, questions: Array.from({ length: total }, (_, i) => questions[i % questions.length]!), seconds: bank.seconds, deadline },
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
      const bank = record.bankId ? (await assignedBanks(ctx, record.kind)).find(entry => entry.id === record.bankId) : undefined;
      if (record.bankId && !bank) fail("This assignment has ended.", 403);
      const deadline = new Date(Math.min(bank?.endsAt?.getTime() ?? Infinity, Date.now() + record.seconds * 1000));
      const updated = await prisma.arcadeChallenge.updateMany({
        where: { id, step, failed: false },
        data: correct ? { step: step + 1, deadline } : { failed: true },
      });
      if (!updated.count) fail("This question was already answered.");
      return { correct, next: correct ? prompt({ ...record, step: step + 1, deadline }) : null };
    },
  },
};
