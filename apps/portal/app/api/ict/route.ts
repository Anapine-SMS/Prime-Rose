import { NextRequest, NextResponse } from "next/server";
import { ictSession, ictBootstrap, ictAction, IctError } from "@/lib/server/ict-exam";
import { rejectCrossSite } from "@/lib/server/requestGuard";

export const dynamic = "force-dynamic";
async function handle(request: NextRequest) {
  const guard = rejectCrossSite(request);
  if (guard) return guard;
  try {
    const session = await ictSession();
    let data;
    if (request.method === "GET") data = await ictBootstrap(session);
    else {
      // Bound HTML and bulk-question input before JSON parsing.
      const raw = await request.text();
      if (raw.length > 500000) throw new IctError("This request is too large.", 413);
      let body;
      try { body = JSON.parse(raw); } catch { throw new IctError("Send valid exam details."); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new IctError("Send valid exam details.");
      data = await ictAction(session, body);
    }
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof IctError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status, headers: { "Cache-Control": "no-store" } });
    console.error("ICT exam request failed", e);
    return NextResponse.json({ ok: false, error: "Could not save or load the exam. Please retry; your work on this device is retained." }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
