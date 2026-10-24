import { spawnSync } from "node:child_process";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[db-migrate] DATABASE_URL is required to deploy migrations.");
  process.exit(1);
}

let migrationUrl;
try {
  migrationUrl = new URL(databaseUrl);
} catch {
  console.error("[db-migrate] DATABASE_URL is not a valid PostgreSQL URL.");
  process.exit(1);
}

// Supabase port 6543 is transaction pooling. Prisma migrations need a
// session-capable connection, available on the same Supavisor host at 5432.
if (migrationUrl.hostname.endsWith(".pooler.supabase.com") && migrationUrl.port === "6543") {
  migrationUrl.port = "5432";
}

console.log(`[db-migrate] Applying migrations via ${migrationUrl.hostname}:${migrationUrl.port}.`);
const result = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["prisma", "migrate", "deploy", "--schema", "../../packages/db/prisma/schema.prisma"],
  {
    env: { ...process.env, DATABASE_URL: migrationUrl.toString() },
    stdio: "inherit",
    shell: process.platform === "win32",
  },
);

if (result.error) {
  console.error("[db-migrate] Could not start Prisma:", result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
