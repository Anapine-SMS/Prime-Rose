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
const prismaCommand = process.platform === "win32" ? "npx.cmd" : "npx";
const prismaOptions = {
  env: { ...process.env, DATABASE_URL: migrationUrl.toString() },
  encoding: "utf8",
  shell: process.platform === "win32",
};
const result = spawnSync(prismaCommand, ["prisma", "migrate", "deploy", "--schema", "../../packages/db/prisma/schema.prisma"], prismaOptions);

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.error) {
  console.error("[db-migrate] Could not start Prisma:", result.error.message);
  process.exit(1);
}

if (result.status !== 0 && `${result.stdout ?? ""}\n${result.stderr ?? ""}`.includes("P3005")) {
  console.error("[db-migrate] Existing schema detected. Running a read-only comparison to the current Prisma schema; no database changes will be made by this check.");
  const diff = spawnSync(
    prismaCommand,
    ["prisma", "migrate", "diff", "--from-url", migrationUrl.toString(), "--to-schema-datamodel", "../../packages/db/prisma/schema.prisma", "--script"],
    prismaOptions,
  );
  if (diff.stdout) process.stdout.write(diff.stdout);
  if (diff.stderr) process.stderr.write(diff.stderr);
  if (diff.error) console.error("[db-migrate] Could not run read-only schema comparison:", diff.error.message);
  console.error("[db-migrate] Review the schema comparison before baselining existing production data.");
}

process.exit(result.status ?? 1);
