import { prisma } from "./prisma";
import { checkRateLimit, type RateLimitResult } from "./rate-limit";

// Fixed-window limiter backed by the RateLimitBucket table, so the limit
// holds across every serverless instance (the in-memory checkRateLimit only
// counts per instance). The in-memory limiter still runs first as a cheap
// guard, and is the fallback if the database is unreachable — a limiter
// outage must never lock everyone out of signing in.
//
// One round trip per check: a single INSERT ... ON CONFLICT DO UPDATE both
// starts a new window (when the old one has expired) and counts the attempt,
// atomically, and returns the new count. Parameters are bound, never
// interpolated.
export async function checkDurableRateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const local = checkRateLimit(key, limit, windowMs);
  if (!local.allowed) return local;
  try {
    const now = new Date();
    const resetAt = new Date(now.getTime() + windowMs);
    const rows = await prisma.$queryRaw<Array<{ count: number; resetAt: Date }>>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${key}, 1, ${resetAt})
      ON CONFLICT ("key") DO UPDATE SET
        "count"   = CASE WHEN "RateLimitBucket"."resetAt" <= ${now} THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= ${now} THEN EXCLUDED."resetAt" ELSE "RateLimitBucket"."resetAt" END
      RETURNING "count", "resetAt"`;
    const row = rows[0];
    // Occasional housekeeping so the table never grows without bound.
    if (Math.random() < 0.02) void prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lt: now } } }).catch(() => undefined);
    if (row && Number(row.count) > limit) {
      const until = new Date(row.resetAt).getTime();
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((until - now.getTime()) / 1000)) };
    }
    return { allowed: true };
  } catch {
    return local;
  }
}
