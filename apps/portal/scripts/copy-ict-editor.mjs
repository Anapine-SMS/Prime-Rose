import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const packagePath = require.resolve.paths("monaco-editor").map(directory => join(directory, "monaco-editor/package.json")).find(existsSync);
if (!packagePath) throw new Error("Install monaco-editor before starting the ICT portal.");
const version = JSON.parse(readFileSync(packagePath, "utf8")).version;
const target = join(root, "public", "editor", "vs");
const marker = join(target, ".version");
if (!existsSync(marker) || readFileSync(marker, "utf8") !== version) {
  mkdirSync(target, { recursive: true });
  cpSync(join(dirname(packagePath), "min", "vs"), target, { recursive: true });
  writeFileSync(marker, version);
}
console.log("ICT editor assets ready (served locally).");
