import { prisma } from "./prisma";
import { checkRateLimit, type RateLimitResult } from "./rate-limit";

// Fixed-window limiter backed by the RateLimitBucket table, so the limit
// holds across every serverless instance (the in-memory checkRateLimit only
// counts per instance). The in-memory limiter still runs first as a cheap
// guard, and is the fallback if the database is unreachable — a limiter
// outage must never lock everyone out of signing in.
export async function checkDurableRateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const local = checkRateLimit(key, limit, windowMs);
  if (!local.allowed) return local;
  try {
    const now = new Date();
    const row = await prisma.rateLimitBucket.findUnique({ where: { key } });
    if (!row || row.resetAt <= now) {
      const resetAt = new Date(now.getTime() + windowMs);
      await prisma.rateLimitBucket.upsert({ where: { key }, create: { key, count: 1, resetAt }, update: { count: 1, resetAt } });
      // Occasional housekeeping so the table never grows without bound.
      if (Math.random() < 0.02) await prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lt: now } } }).catch(() => undefined);
      return { allowed: true };
    }
    if (row.count >= limit) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((row.resetAt.getTime() - now.getTime()) / 1000)) };
    }
    await prisma.rateLimitBucket.update({ where: { key }, data: { count: { increment: 1 } } });
    return { allowed: true };
  } catch {
    return local;
  }
}
