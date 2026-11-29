import { PrismaClient } from "@duga/db";
import * as nodeModule from "node:module";
import { resolve } from "node:path";

declare global {
  // eslint-disable-next-line no-var
  var __dugaPrisma: PrismaClient | undefined;
}

// Reuse a single Prisma client across hot-reloads in dev AND across warm
// serverless invocations in production — each fresh client opens its own
// connection pool, and Vercel reuses warm function instances between
// requests, so not caching here means one extra pool per "cold" invocation
// for no benefit and real risk of exhausting Supabase's pooler connections.
export const prisma =
  global.__dugaPrisma ??
  new (localDevelopmentClient())({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

global.__dugaPrisma = prisma;

function localDevelopmentClient(): typeof PrismaClient {
  // The exam preview uses a separate generated SQLite client and database.
  // Production always uses the ordinary PostgreSQL client above.
  if (process.env.NODE_ENV === "development" && process.env.PRIME_ROSE_LOCAL_SQLITE === "1") {
    // Resolve through Node at runtime; webpack cannot resolve this generated,
    // ignored development directory while compiling the production bundle.
    const requireLocal = Reflect.get(nodeModule, "createRequire")(resolve(process.cwd(), "package.json")) as NodeJS.Require;
    return requireLocal(resolve(process.cwd(), ".ict-local/client")).PrismaClient as typeof PrismaClient;
  }
  return PrismaClient;
}
