import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { GUEST_ARCADE_SECONDS, isArcadeGame } from "@/lib/arcade";
import { rejectCrossSite } from "@/lib/server/requestGuard";

export async function POST(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const blocked = rejectCrossSite(req);
  if (blocked) return blocked;
  const { kind } = await params;
  if (!isArcadeGame(kind)) return NextResponse.json({ error: "Game not found." }, { status: 404 });
  const secret = process.env.JWT_SECRET;
  if (!secret) return NextResponse.json({ error: "Game trials are temporarily unavailable." }, { status: 503 });
  const name = `school_arcade_${kind}`;
  const sign = (expiry: string) => createHmac("sha256", secret).update(`arcade-trial:${kind}:${expiry}`).digest("hex");
  const [stored, signature] = (req.cookies.get(name)?.value ?? "").split(".");
  if (stored && signature && /^\d{13}$/.test(stored) && /^[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(sign(stored)))) {
    return NextResponse.json({ deadline: Number(stored) });
  }
  const deadline = Date.now() + GUEST_ARCADE_SECONDS * 1000;
  const response = NextResponse.json({ deadline });
  response.cookies.set(name, `${deadline}.${sign(String(deadline))}`, {
    httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:",
    path: `/api/public/arcade/${kind}/trial`, maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
