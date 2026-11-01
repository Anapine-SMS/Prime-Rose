import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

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
const schemaPath = "../../packages/db/prisma/schema.prisma";
function runPrisma(args, options = {}) {
  const result = spawnSync(prismaCommand, ["prisma", ...args], {
    ...prismaOptions,
    ...options,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  return result;
}

function assertExpectedLegacySchema(diffSql) {
  const statements = diffSql
    .replace(/^\s*--.*$/gm, "")
    .split(";")
    .map((statement) => statement.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const expected = [
    /^ALTER TYPE "PaymentMethod" ADD VALUE 'POS'$/,
    /^ALTER TABLE "FamilyContent" DROP COLUMN "category", ADD COLUMN "category" TEXT NOT NULL$/,
    /^ALTER TABLE "User" ADD COLUMN "initialPasswordEnabled" BOOLEAN NOT NULL DEFAULT false$/,
    /^DROP TYPE "FamilyContentCategory"$/,
    /^CREATE INDEX "FamilyContent_schoolId_category_idx" ON "FamilyContent"\("schoolId", "category"\)$/,
  ];
  return statements.length === expected.length && expected.every((pattern) => statements.some((statement) => pattern.test(statement)));
}

function markLegacyMigrationsApplied() {
  const cutoff = "20260922000630_payroll_publish_and_partial_payments";
  const migrationsPath = resolve(process.cwd(), "../../packages/db/prisma/migrations");
  const migrations = readdirSync(migrationsPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name <= cutoff)
    .map((entry) => entry.name)
    .sort();

  if (migrations.at(-1) !== cutoff) {
    throw new Error(`Expected production baseline migration ${cutoff} was not found.`);
  }

  for (const migration of migrations) {
    console.log(`[db-migrate] Recording existing migration ${migration}.`);
    const result = runPrisma(["migrate", "resolve", "--applied", migration, "--schema", schemaPath]);
    if (result.status !== 0) throw new Error(`Could not record existing migration ${migration}.`);
  }
}

try {
  let result = runPrisma(["migrate", "deploy", "--schema", schemaPath]);
  if (result.error) throw result.error;

  if (result.status !== 0 && `${result.stdout ?? ""}\n${result.stderr ?? ""}`.includes("P3005")) {
    console.error("[db-migrate] Existing production schema detected; checking it against the known pre-October migration state.");
    const diff = runPrisma([
      "migrate", "diff", "--from-url", migrationUrl.toString(),
      "--to-schema-datamodel", schemaPath, "--script",
    ]);
    if (diff.error) throw diff.error;
    if (diff.status !== 0 || !assertExpectedLegacySchema(diff.stdout ?? "")) {
      console.error("[db-migrate] Schema differs from the verified baseline; refusing to alter migration history.");
      process.exit(1);
    }

    // This is the idempotent data backfill from the already-present
    // dynamic_school_sections migration. Re-running it only adds missing
    // section rows and never changes existing rows.
    const sectionBackfill = `INSERT INTO "SchoolSection" ("id", "schoolId", "name", "order")
SELECT CONCAT('section-', md5(CONCAT(existing_sections."schoolId", '-', existing_sections."section"))), existing_sections."schoolId", TRIM(existing_sections."section"), CASE UPPER(TRIM(existing_sections."section")) WHEN 'PRIMARY' THEN 1 WHEN 'SECONDARY' THEN 2 ELSE 99 END
FROM (
  SELECT "schoolId", MIN(TRIM("section")) AS "section"
  FROM "ClassLevel"
  GROUP BY "schoolId", LOWER(TRIM("section"))
) AS existing_sections
WHERE NOT EXISTS (
  SELECT 1 FROM "SchoolSection" saved_sections
  WHERE saved_sections."schoolId" = existing_sections."schoolId"
    AND LOWER(TRIM(saved_sections."name")) = LOWER(TRIM(existing_sections."section"))
)
ON CONFLICT ("schoolId", "name") DO NOTHING;`;
    console.log("[db-migrate] Ensuring existing class sections have section records.");
    const backfill = runPrisma(["db", "execute", "--stdin", "--schema", schemaPath], { input: sectionBackfill });
    if (backfill.status !== 0) throw new Error("Could not safely complete the idempotent school-section backfill.");

    console.log("[db-migrate] Recording migrations already represented by production through September 22.");
    markLegacyMigrationsApplied();
    result = runPrisma(["migrate", "deploy", "--schema", schemaPath]);
    if (result.error) throw result.error;
  }

  process.exit(result.status ?? 1);
} catch (error) {
  console.error("[db-migrate] Migration setup failed:", error instanceof Error ? error.message : error);
  process.exit(1);
}
