import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const cwd = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function run(file, args = []) {
  const result = spawnSync(process.execPath, [file, ...args], { cwd, stdio: "inherit", env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run(resolve(cwd, "scripts/copy-ict-editor.mjs"));
// The ICT project shares the existing school database. Database migrations and
// admission-number maintenance belong to the main portal deployment only.
if (process.env.ICT_EXAM_ONLY !== "1") run(resolve(cwd, "scripts/migrate-deploy.mjs"));
run(require.resolve("prisma/build/index.js"), ["generate", "--schema", "../../packages/db/prisma/schema.prisma"]);
if (process.env.AI_SMOKE_CHECK === "1") run(resolve(cwd, "scripts/check-ai-generation.mjs"));
if (process.env.ICT_EXAM_ONLY === "1") run(resolve(cwd, "scripts/check-ict-connection.mjs"));
if (process.env.ICT_EXAM_ONLY !== "1") run(resolve(cwd, "scripts/sync-admission-numbers.mjs"));
run(require.resolve("next/dist/bin/next"), ["build"]);
