import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let client;
try {
  let url;
  try { url = new URL(process.env.DATABASE_URL ?? ""); }
  catch { throw new Error("ICT_CONFIG_URL: DATABASE_URL is not a valid connection URI."); }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("ICT_CONFIG_PROTOCOL: Use a PostgreSQL connection string, not the Supabase API URL.");
  if (url.hash) throw new Error("ICT_CONFIG_FRAGMENT: Encode # as %23 when it occurs in the database password.");
  if (!url.username || !url.password) throw new Error("ICT_CONFIG_CREDENTIALS: Include the database username and password in the connection string.");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "change-me-super-secret") throw new Error("ICT_CONFIG_JWT: Set the existing portal JWT_SECRET.");
  const { PrismaClient } = require("@prisma/client");
  client = new PrismaClient({ log: [] });
  await client.$queryRawUnsafe("SELECT 1");
  await client.$queryRawUnsafe('SELECT 1 FROM "User" LIMIT 1');
  await client.$queryRawUnsafe('SELECT 1 FROM "Student" LIMIT 1');
  await client.$queryRawUnsafe('SELECT 1 FROM "RateLimitBucket" LIMIT 1');
  console.log("ICT_DATABASE_CHECK_OK: PostgreSQL and student-login tables are reachable.");
} catch (error) {
  // Never print Prisma errors, URLs or passwords: only fixed diagnostic codes.
  if (error instanceof Error && /^ICT_CONFIG_/.test(error.message)) console.error(error.message);
  else {
    const code = String(error?.code ?? error?.errorCode ?? "");
    const text = String(error?.message ?? "");
    const category = code === "P1000" || /authentication failed|password authentication/i.test(text) ? "AUTHENTICATION"
      : code === "P1001" || /reach database|timed out|timeout|ENOTFOUND/i.test(text) ? "NETWORK"
      : /tenant or user not found/i.test(text) ? "POOLER_USER"
      : code === "P1013" || /connection string|port number|database URL/i.test(text) ? "CONNECTION_FORMAT"
      : ["P2021", "P2010"].includes(code) || /does not exist/i.test(text) ? "SCHEMA"
      : "CONNECTION";
    console.error(`ICT_DATABASE_CHECK_FAILED: ${category}${/^P\d{4}$/.test(code) ? ` (${code})` : ""}. Check the saved production database settings.`);
  }
  process.exitCode = 1;
} finally {
  if (client) await client.$disconnect().catch(() => {});
}
