import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSession, prisma } from "@duga/core/server";
import { resolveShare, studentAssignment, readArcadeToken, signArcadeToken, arcadeError } from "@/lib/server/arcade-access";
import { joinRoom, getRoom, roomAction, roomReward, type ArcadeActor } from "@/lib/server/arcade-rooms";
import { parseMatchAction } from "@/lib/arcade-match";
import { rejectCrossSite, clientErrorMessage } from "@/lib/server/requestGuard";
async function handle(req: NextRequest, params: Promise<{ token: string }>) {
  const blocked = rejectCrossSite(req); if (blocked) return blocked;
  try {
    const { token } = await params; const share = await resolveShare(token);
    const session = await getSession(); let actor: ArcadeActor; let cookie: string | undefined;
    let bank = share.bank;
    if (session) {
      const user = session.user;
      if (user.role !== "STUDENT" || !user.student || user.schoolId !== share.schoolId || user.mustChangePassword) arcadeError("Sign in with an eligible student account to accept this invitation.", 403);
      bank = await studentAssignment(share.schoolId, user.student.id, share.kind);
      actor = { id: user.student.id, studentId: user.student.id, schoolId: share.schoolId, name: user.firstName + " " + user.lastName.charAt(0) + "." };
    } else {
      const existing = await readArcadeToken(req.cookies.get("arcade_visitor")?.value ?? "", "arcade-visitor");
      const id = existing?.schoolId === share.schoolId && typeof existing.visitorId === "string" ? existing.visitorId : randomUUID();
      actor = { id, schoolId: share.schoolId, name: "Guest friend" };
      cookie = await signArcadeToken("arcade-visitor", { visitorId: id, schoolId: share.schoolId }, share.expiresAt.getTime());
    }
    let data: unknown;
    if (req.method === "GET") data = { kind: share.kind, expiresAt: new Date(Math.min(bank.endsAt?.getTime() ?? Infinity, share.expiresAt.getTime())).toISOString(), assignment: { id: bank.id, title: bank.title, seconds: bank.seconds, endsAt: bank.endsAt, count: (bank.questions as unknown[]).length, offlineQuestions: bank.questions }, studentId: actor.studentId };
    else {
      const body = await req.json();
      if (!body || typeof body !== "object") arcadeError("Invalid request.");
      const roomId = String(body.roomId ?? "");
      const room = await prisma.arcadeRoom.findFirst({ where: { id: roomId, schoolId: share.schoolId, bankId: share.bankId, hostStudentId: share.studentId } });
      if (!room) arcadeError("This match does not belong to this invitation.", 404);
      if (body.action === "joinRoom") data = await joinRoom(actor, roomId, share.bankId);
      else if (body.action === "room") data = await getRoom(actor, roomId, share.bankId);
      else if (body.action === "move") data = await roomAction(actor, roomId, Number(body.revision), parseMatchAction(body.move), typeof body.challengeId === "string" ? body.challengeId : undefined, share.bankId);
      else if (body.action === "roomReward" && ["start", "answer", "claim"].includes(body.rewardAction)) data = await roomReward(actor, roomId, body.rewardAction, body, share.bankId);
      else arcadeError("Unknown game action.");
    }
    const response = NextResponse.json({ ok: true, data });
    response.headers.set("Cache-Control", "no-store");
    if (cookie) response.cookies.set("arcade_visitor", cookie, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/api/public/arcade-share", expires: share.expiresAt });
    return response;
  } catch (error) { const status = Number((error as { status?: number }).status) || 500; return NextResponse.json({ ok: false, error: clientErrorMessage(error instanceof Error ? error : new Error("Unable to open invitation."), status) }, { status }); }
}
export const GET = (req: NextRequest, { params }: { params: Promise<{ token: string }> }) => handle(req, params);
export const POST = GET;
