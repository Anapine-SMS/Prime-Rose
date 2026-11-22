
import { randomBytes, createHash } from "node:crypto";
import { prisma, checkRateLimit } from "@duga/core/server";
import type { Prisma, ArcadeRoom } from "@duga/db";
import type { Ctx } from "@/app/api/v1/[...path]/route";
import { advanceMatch, initialMatch, type ChessState, type WordState, type MatchKind, type MatchAction, type RoomView } from "@/lib/arcade-match";
import { arcadeQuestionCount, isArcadeGame, type ArcadeQuestion, type ArcadePrompt } from "@/lib/arcade";
import { activeAssignment, studentAssignment, arcadeError } from "./arcade-access";

export type ArcadeActor = { id: string; schoolId: string; studentId?: string; name: string };
export function sessionActor(ctx: Ctx): ArcadeActor {
  const user = ctx.session.user;
  if (user.role !== "STUDENT" || !user.student || user.mustChangePassword) arcadeError("Sign in as a student to play.", 403);
  return { id: user.student.id, studentId: user.student.id, schoolId: user.schoolId, name: user.firstName + " " + user.lastName.charAt(0) + "." };
}

function limit(actor: ArcadeActor, action: string, count = 90) {
  if (!checkRateLimit("arcade:" + action + ":" + actor.id, count, 60000).allowed) arcadeError("Please wait a moment before trying again.", 429);
}

async function checkedRoom(actor: ArcadeActor, id: string, shareBankId?: string) {
  let room = await prisma.arcadeRoom.findFirst({ where: { id, schoolId: actor.schoolId } });
  if (!room || (shareBankId && room.bankId !== shareBankId)) arcadeError("This match was not found.", 404);
  if (room.expiresAt.getTime() <= Date.now()) arcadeError("The assignment period for this match has ended.", 410);
  await studentAssignment(room.schoolId, room.hostStudentId, room.kind, room.bankId);
  if (actor.studentId) await studentAssignment(actor.schoolId, actor.studentId, room.kind);
  // A timed-out or failed lesson ends the match even if its browser was closed.
  if (room.status === "PLAYING") {
    const challenges = await prisma.arcadeChallenge.findMany({ where: { schoolId: room.schoolId, round: room.id }, orderBy: { use: "desc" } });
    const failed = challenges.find(row => row.failed || row.step < (row.questions as unknown[]).length && row.deadline.getTime() < Date.now());
    if (failed) {
      const loser: 0 | 1 = failed.studentId === room.hostStudentId ? 0 : 1;
      const result = advanceMatch(room.kind as MatchKind, room.state, room.turn, loser, { type: "resign" }, new Set());
      const current = room;
      room = await prisma.$transaction(async tx => {
        const updated = await tx.arcadeRoom.updateMany({ where: { id: current.id, revision: current.revision, status: "PLAYING" }, data: { status: "FINISHED", revision: { increment: 1 } } });
        if (updated.count) {
          for (const [index, studentId] of [current.hostStudentId, current.guestStudentId].entries()) {
            if (!studentId) continue;
            const key = { schoolId: current.schoolId, studentId, kind: current.kind }, bestScore = result.scores[index]!;
            await tx.arcadeScore.createMany({ data: [{ ...key, bestScore }], skipDuplicates: true });
            await tx.arcadeScore.updateMany({ where: { ...key, bestScore: { lt: bestScore } }, data: { bestScore } });
          }
        }
        return tx.arcadeRoom.findUniqueOrThrow({ where: { id: current.id } });
      });
    }
  }
  return room;
}

function sideOf(room: ArcadeRoom, actor: ArcadeActor): 0 | 1 {
  if (room.hostStudentId === actor.studentId) return 0;
  if (actor.studentId ? room.guestStudentId === actor.studentId : room.guestIdentity === actor.id) return 1;
  arcadeError("This match belongs to other players.", 403);
}

async function roomView(room: ArcadeRoom, actor: ArcadeActor): Promise<RoomView> {
  const side = sideOf(room, actor);
  const rewardUses = await prisma.arcadeChallenge.count({ where: { schoolId: room.schoolId, studentId: actor.id, round: room.id, failed: false, consumedAt: { not: null } } });
  const base = { id: room.id, kind: room.kind as MatchKind, revision: room.revision, status: room.status, turn: room.turn, side, hostName: room.hostName, guestName: room.guestName, expiresAt: room.expiresAt.toISOString(), rewardUses };
  if (room.kind === "chess") return { ...base, chess: room.state as unknown as ChessState };
  const state = room.state as unknown as WordState;
  return { ...base, scrabble: { board: state.board, rack: state.racks[side], scores: state.scores, bagCount: state.bag.length, opponentTiles: state.racks[1 - side]!.length, message: state.message } };
}

export async function createShare(actor: ArcadeActor, bankId: string) {
  if (!actor.studentId) arcadeError("Only school students can create invitations.", 403);
  const row = await prisma.arcadeBank.findFirst({ where: { id: bankId, schoolId: actor.schoolId } });
  if (!row || !isArcadeGame(row.kind)) arcadeError("Choose a valid assignment.");
  const bank = await studentAssignment(actor.schoolId, actor.studentId, row.kind, bankId);
  if (!bank.endsAt) arcadeError("Ask your teacher to set an end date before sharing this assignment.");
  limit(actor, "share", 10);
  const token = randomBytes(32).toString("hex");
  await prisma.arcadeShare.create({ data: { schoolId: actor.schoolId, bankId, studentId: actor.studentId, expiresAt: bank.endsAt, tokenHash: createHash("sha256").update(token).digest("hex") } });
  return { path: "/play/assigned/" + token, expiresAt: bank.endsAt.toISOString() };
}

export async function lobby(actor: ArcadeActor, kind: string) {
  if (!actor.studentId || (kind !== "chess" && kind !== "scrabble")) arcadeError("Choose Chess or Scrabble.");
  await studentAssignment(actor.schoolId, actor.studentId, kind);
  await prisma.arcadePresence.upsert({
    where: { schoolId_studentId: { schoolId: actor.schoolId, studentId: actor.studentId } },
    create: { schoolId: actor.schoolId, studentId: actor.studentId }, update: { lastSeenAt: new Date() },
  });
  const [banks, peers, rooms] = await Promise.all([
    prisma.arcadeBank.findMany({ where: { schoolId: actor.schoolId, kind, ...activeAssignment() }, select: { classIds: true, studentIds: true, classGroupId: true } }),
    prisma.student.findMany({
      where: { schoolId: actor.schoolId, id: { not: actor.studentId }, status: "ACTIVE", user: { status: "ACTIVE" } },
      select: { id: true, currentClassGroupId: true, user: { select: { firstName: true, lastName: true } } },
    }),
    prisma.arcadeRoom.findMany({
      where: { schoolId: actor.schoolId, kind, status: { in: ["WAITING", "PLAYING"] }, expiresAt: { gt: new Date() }, OR: [{ hostStudentId: actor.studentId }, { guestStudentId: actor.studentId }] },
      orderBy: { updatedAt: "desc" }, take: 20,
      select: { id: true, hostStudentId: true, hostName: true, guestName: true, status: true },
    }),
  ]);
  const presence = await prisma.arcadePresence.findMany({ where: { schoolId: actor.schoolId, lastSeenAt: { gte: new Date(Date.now() - 45000) } }, select: { studentId: true } });
  const online = new Set(presence.map(row => row.studentId));
  const eligible = peers.filter(peer => banks.some(bank => bank.studentIds.includes(peer.id) || !!peer.currentClassGroupId && (bank.classGroupId === peer.currentClassGroupId || bank.classIds.includes(peer.currentClassGroupId))));
  return { peers: eligible.map(peer => ({ id: peer.id, name: peer.user.firstName + " " + peer.user.lastName.charAt(0) + ".", online: online.has(peer.id) })), rooms };
}

export async function createRoom(actor: ArcadeActor, bankId: string, targetStudentId?: string) {
  if (!actor.studentId) arcadeError("A student account is required to create a match.", 403);
  limit(actor, "room-create", 10);
  const row = await prisma.arcadeBank.findFirst({ where: { id: bankId, schoolId: actor.schoolId } });
  if (!row || (row.kind !== "chess" && row.kind !== "scrabble")) arcadeError("Choose a Chess or Scrabble assignment.");
  const bank = await studentAssignment(actor.schoolId, actor.studentId, row.kind, bankId);
  if (!bank.endsAt) arcadeError("Ask your teacher to set an end date for this assignment.");
  if (targetStudentId === actor.studentId) arcadeError("Choose a different student.");
  let guestName: string | null = null;
  let expiry = bank.endsAt;
  if (targetStudentId) {
    const targetBank = await studentAssignment(actor.schoolId, targetStudentId, row.kind);
    if (targetBank.endsAt && targetBank.endsAt < expiry) expiry = targetBank.endsAt;
    const target = await prisma.student.findUniqueOrThrow({ where: { id: targetStudentId }, select: { user: { select: { firstName: true, lastName: true } } } });
    guestName = target.user.firstName + " " + target.user.lastName.charAt(0) + ".";
  }
  const room = await prisma.arcadeRoom.create({ data: {
    schoolId: actor.schoolId, bankId, kind: row.kind, hostStudentId: actor.studentId, guestStudentId: targetStudentId,
    hostName: actor.name, guestName, expiresAt: expiry, state: initialMatch(row.kind) as unknown as Prisma.InputJsonValue,
  } });
  return roomView(room, actor);
}

export async function joinRoom(actor: ArcadeActor, roomId: string, shareBankId?: string) {
  const room = await checkedRoom(actor, roomId, shareBankId);
  if (room.hostStudentId === actor.studentId) return roomView(room, actor);
  if (room.guestStudentId && room.guestStudentId !== actor.studentId || room.guestIdentity && room.guestIdentity !== actor.id) arcadeError("This invitation is for another player.", 403);
  if (!actor.studentId && !shareBankId) arcadeError("A valid friend invitation is required.", 403);
  if (room.status === "WAITING") {
    let expiresAt = room.expiresAt;
    if (actor.studentId) {
      const bank = await studentAssignment(actor.schoolId, actor.studentId, room.kind);
      if (bank.endsAt && bank.endsAt < expiresAt) expiresAt = bank.endsAt;
    }
    const joined = await prisma.arcadeRoom.updateMany({
      where: { id: room.id, revision: room.revision, status: "WAITING", guestIdentity: room.guestIdentity },
      data: { guestStudentId: actor.studentId ?? null, guestIdentity: actor.studentId ? null : actor.id, guestName: actor.name, status: "PLAYING", revision: { increment: 1 }, expiresAt },
    });
    if (!joined.count) arcadeError("Another player joined this match. Refresh to see its status.", 409);
  }
  return roomView(await prisma.arcadeRoom.findUniqueOrThrow({ where: { id: room.id } }), actor);
}

export async function getRoom(actor: ArcadeActor, roomId: string, shareBankId?: string) {
  const room = await checkedRoom(actor, roomId, shareBankId);
  return roomView(room, actor);
}

let dictionary: Promise<ReadonlySet<string>> | undefined;
function englishWords() {
  return dictionary ??= import("an-array-of-english-words/index.json").then(({ default: words }) => new Set(words.map(word => word.toUpperCase())));
}

export async function roomAction(actor: ArcadeActor, roomId: string, revision: number, action: MatchAction, challengeId?: string, shareBankId?: string) {
  limit(actor, "move");
  const room = await checkedRoom(actor, roomId, shareBankId);
  const side = sideOf(room, actor);
  if (room.status === "FINISHED" || room.status === "CANCELLED") arcadeError("This round has ended.", 409);
  if (room.status !== "PLAYING" && action.type !== "resign") arcadeError("Wait for the other player to join.");
  if (!Number.isInteger(revision) || revision !== room.revision) arcadeError("The board changed. Check the latest position.", 409);
  if (action.type !== "resign") {
    const active = await prisma.arcadeChallenge.findMany({ where: { schoolId: room.schoolId, round: room.id, studentId: actor.id, failed: false } });
    if (active.some(row => row.step < (row.questions as unknown[]).length)) arcadeError("Finish your teacher questions before making another move.", 409);
  }
  const words = room.kind === "scrabble" && action.type === "word" ? await englishWords() : new Set<string>();
  let result: ReturnType<typeof advanceMatch>;
  try { result = advanceMatch(room.kind as MatchKind, room.state, room.turn, side, action, words); }
  catch (error) { arcadeError((error as Error).message); }

  const updated = await prisma.$transaction(async tx => {
    if (action.type === "undo") {
      if (!challengeId) arcadeError("Answer your teacher's questions to earn an undo.");
      const challenge = await tx.arcadeChallenge.findFirst({ where: { id: challengeId, schoolId: actor.schoolId, studentId: actor.id, round: room.id, failed: false, consumedAt: null } });
      if (!challenge || challenge.step < (challenge.questions as unknown[]).length) arcadeError("Complete the teacher challenge before using this reward.");
      await tx.arcadeChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
    }
    const { count } = await tx.arcadeRoom.updateMany({
      where: { id: room.id, revision, status: room.status },
      data: { state: result.state as unknown as Prisma.InputJsonValue, turn: result.turn, status: result.finished ? "FINISHED" : "PLAYING", revision: { increment: 1 } },
    });
    if (!count) arcadeError("The board changed. Try again from the latest position.", 409);
    if (result.finished || room.kind === "scrabble") {
      const players = [room.hostStudentId, room.guestStudentId];
      for (let index = 0; index < players.length; index++) {
        const studentId = players[index];
        if (!studentId) continue;
        const bestScore = result.scores[index]!;
        const key = { schoolId: room.schoolId, studentId, kind: room.kind };
        await tx.arcadeScore.createMany({ data: [{ ...key, bestScore }], skipDuplicates: true });
        await tx.arcadeScore.updateMany({ where: { ...key, bestScore: { lt: bestScore } }, data: { bestScore } });
      }
    }
    return tx.arcadeRoom.findUniqueOrThrow({ where: { id: room.id } });
  }, { isolationLevel: "Serializable" }).catch((error: unknown) => {
    if ((error as { code?: string }).code === "P2034") arcadeError("The board changed while your move was saving. Refresh and try again.", 409);
    throw error;
  });
  return roomView(updated, actor);
}

function challengePrompt(record: { id: string; questions: unknown; step: number; deadline: Date }): ArcadePrompt | null {
  const questions = record.questions as ArcadeQuestion[];
  const next = questions[record.step];
  return next ? { id: record.id, question: next.question, options: next.options, step: record.step, total: questions.length, deadline: record.deadline.getTime() } : null;
}

export async function roomReward(actor: ArcadeActor, roomId: string, action: "start" | "answer" | "claim", body: Record<string, unknown>, shareBankId?: string) {
  const room = await checkedRoom(actor, roomId, shareBankId);
  sideOf(room, actor);
  if (room.status !== "PLAYING") arcadeError("Rewards are available during a match.");
  limit(actor, "reward");
  if (action === "start") {
    const bank = actor.studentId ? await studentAssignment(actor.schoolId, actor.studentId, room.kind) : await prisma.arcadeBank.findUniqueOrThrow({ where: { id: room.bankId } });
    const previous = await prisma.arcadeChallenge.findMany({ where: { schoolId: actor.schoolId, studentId: actor.id, round: room.id }, orderBy: { use: "desc" }, take: 1 });
    const last = previous[0];
    if (last?.failed) arcadeError("This round's teacher challenge has ended. Start a new match.");
    if (last && last.step < (last.questions as unknown[]).length) return challengePrompt(last);
    const use = last ? last.use + 1 : 0;
    const total = arcadeQuestionCount(room.kind as MatchKind, use);
    const source = bank.questions as ArcadeQuestion[];
    if (!source.length) arcadeError("Ask your teacher to add questions.");
    const shuffled = [...source].sort(() => Math.random() - 0.5);
    const questions = Array.from({ length: total }, (_, index) => shuffled[index % shuffled.length]!);
    const record = await prisma.arcadeChallenge.upsert({
      where: { schoolId_studentId_kind_round_use: { schoolId: actor.schoolId, studentId: actor.id, kind: room.kind, round: room.id, use } },
      create: { schoolId: actor.schoolId, studentId: actor.id, kind: room.kind, round: room.id, use, bankId: bank.id, questions, seconds: bank.seconds, deadline: new Date(Math.min(room.expiresAt.getTime(), Date.now() + bank.seconds * 1000)) },
      update: {},
    });
    return challengePrompt(record);
  }
  const id = typeof body.id === "string" ? body.id : "";
  const record = await prisma.arcadeChallenge.findFirst({ where: { id, schoolId: actor.schoolId, studentId: actor.id, round: room.id } });
  if (!record || record.failed) arcadeError("This challenge has ended.");
  const questions = record.questions as ArcadeQuestion[];
  if (action === "claim") {
    if (record.step < questions.length || record.consumedAt) arcadeError("This reward is unavailable.");
    const claimed = await prisma.arcadeChallenge.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (!claimed.count) arcadeError("This reward has already been claimed.", 409);
    return { claimed: true };
  }
  const step = Number(body.step), choice = Number(body.choice);
  if (!Number.isInteger(choice) || step !== record.step || !questions[step]) arcadeError("This question is no longer active.", 409);
  const correct = record.deadline.getTime() >= Date.now() && questions[step]!.correctIndex === choice;
  const deadline = new Date(Math.min(room.expiresAt.getTime(), Date.now() + record.seconds * 1000));
  const updated = await prisma.arcadeChallenge.updateMany({ where: { id, step, failed: false }, data: correct ? { step: step + 1, deadline } : { failed: true } });
  if (!updated.count) arcadeError("This question was already answered.", 409);
  return { correct, next: correct ? challengePrompt({ ...record, step: step + 1, deadline }) : null };
}
