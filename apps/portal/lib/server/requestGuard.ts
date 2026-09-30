import { NextResponse, type NextRequest } from "next/server";

// Cross-site request forgery guard for the authenticated APIs. The session
// cookie is SameSite=Lax, which still lets another website send a signed-in
// user on a top-level GET navigation to an API URL (and the v1 API runs named
// actions over GET). Browsers label every request with Sec-Fetch-Site, so a
// request another site triggered is refused outright; for writes, a present
// Origin header must also match this host. Server-to-server callers (no
// browser headers) are unaffected.
export function rejectCrossSite(req: NextRequest): NextResponse | null {
  const site = req.headers.get("sec-fetch-site");
  if (site === "cross-site") {
    return NextResponse.json({ ok: false, error: "Cross-site requests are not allowed" }, { status: 403 });
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    const origin = req.headers.get("origin");
    if (origin) {
      const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
      let originHost: string | null = null;
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = null;
      }
      if (!host || originHost !== host) {
        return NextResponse.json({ ok: false, error: "Cross-site requests are not allowed" }, { status: 403 });
      }
    }
  }
  return null;
}

// Database/driver/runtime errors can carry internals — table and column
// names, query fragments, connection details, stack lines. Those are logged
// server-side and replaced with a generic message; the app's own messages
// ("name required", "Student not found", ...) still reach the user, even
// though many of them surface as a 500 today.
const INTERNAL_ERROR =
  /prisma|invalid `|\bP\d{4}\b|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket|connection (?:pool|terminated|refused)|database server|relation "|column "|syntax error at|\n\s+at\s|TypeError|ReferenceError|Cannot read propert|is not a function|undefined is not/i;

export function clientErrorMessage(err: Error & { code?: unknown }, status: number): string {
  const generic = "Something went wrong on our side. Please try again.";
  if (status < 500) return err.message || "Request failed";
  const code = typeof err.code === "string" ? err.code : "";
  if (/^Prisma/.test(err.name) || /^P\d{4}$/.test(code) || !err.message || INTERNAL_ERROR.test(err.message)) return generic;
  return err.message;
}
