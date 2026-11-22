
import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@duga/core/server";
import { featureEnabled } from "./features";
import { isArcadeGame, type ArcadeGame } from "@/lib/arcade";

export function arcadeError(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}

export const activeAssignment = (now = new Date()) => ({
  startsAt: { lte: now },
  AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
});

export function recipientAssignment(studentId: string, classGroupId: string | null) {
  return { OR: [{ studentIds: { has: studentId } }, ...(classGroupId ? [{ classIds: { has: classGroupId } }, { classGroupId }] : [])] };
}

export async function studentAssignment(schoolId: string, studentId: string, kind: string, bankId?: string) {
  const student = await prisma.student.findFirst({ where: { id: studentId, schoolId, status: "ACTIVE", user: { status: "ACTIVE" } }, select: { currentClassGroupId: true } });
  if (!student || !await featureEnabled(schoolId, "STUDENT", "games")) arcadeError("Game access is unavailable for this student.", 403);
  const bank = await prisma.arcadeBank.findFirst({
    where: { schoolId, kind, ...(bankId ? { id: bankId } : {}), ...activeAssignment(), ...recipientAssignment(studentId, student.currentClassGroupId) },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
  });
  if (!bank) arcadeError("Your teacher has not assigned this game for the current period.", 403);
  return bank;
}

function tokenSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret === "change-me-super-secret") arcadeError("Game invitations are temporarily unavailable.", 503);
  return new TextEncoder().encode(secret);
}

export async function signArcadeToken(kind: string, values: Record<string, unknown>, expiry: number) {
  return new SignJWT({ ...values, kind }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(Math.floor(expiry / 1000)).sign(tokenSecret());
}

export async function readArcadeToken(token: string, kind: string) {
  try {
    const { payload } = await jwtVerify(token, tokenSecret(), { algorithms: ["HS256"] });
    return payload.kind === kind ? payload : null;
  } catch { return null; }
}

export async function playPermit(bank: { id: string; kind: string; schoolId: string; endsAt: Date | null }, studentId: string) {
  const validUntil = Math.min(bank.endsAt?.getTime() ?? Infinity, Date.now() + 7 * 86400000);
  return signArcadeToken("arcade-play", { bankId: bank.id, game: bank.kind, schoolId: bank.schoolId, studentId, validUntil }, validUntil + 7 * 86400000);
}

export async function resolveShare(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) arcadeError("This game invitation was not found.", 404);
  const share = await prisma.arcadeShare.findUnique({ where: { tokenHash: createHash("sha256").update(token).digest("hex") }, include: { bank: true } });
  if (!share || share.expiresAt.getTime() <= Date.now() || !isArcadeGame(share.bank.kind)) arcadeError("This game invitation has expired.", 410);
  await studentAssignment(share.schoolId, share.studentId, share.bank.kind, share.bankId);
  return { ...share, kind: share.bank.kind as ArcadeGame };
}
