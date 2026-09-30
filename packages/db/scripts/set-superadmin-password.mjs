// Creates the platform super admin, or sets a new password for it.
//
// The super admin is the top of the password chain:
//   super admin -> sets the proprietor's (owner's) temporary password
//   owner       -> sets administrators' temporary passwords
//   admin       -> sets staff and students' temporary passwords at registration
// and everyone below the super admin must change theirs at first sign-in.
//
// Run it yourself, in a terminal:
//   node packages/db/scripts/set-superadmin-password.mjs
// It asks for the database connection string (unless DATABASE_URL is set) and
// the new password with hidden typing. Only a bcrypt hash is stored in the
// database — the password is never written to a file, printed or logged.
import readline from "node:readline";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// One reader for every question (a fresh reader per question drops input
// that was typed or pasted ahead). While a secret is being typed, nothing is
// echoed back to the screen.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
const lines = [];
const waiting = [];
rl.on("line", (line) => (waiting.length ? waiting.shift()(line) : lines.push(line)));
let muted = false;
const write = rl._writeToOutput?.bind(rl);
if (write) rl._writeToOutput = (s) => { if (!muted) write(s); };

function ask(question, { hidden = false } = {}) {
  process.stdout.write(question);
  muted = hidden;
  return new Promise((resolve) => {
    const done = (answer) => {
      muted = false;
      if (hidden) process.stdout.write("\n");
      resolve(String(answer).trim());
    };
    if (lines.length) done(lines.shift());
    else waiting.push(done);
  });
}

async function main() {
  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = await ask("Database connection string (Supabase > Connect > Session pooler): ", { hidden: true });
  }
  const username = (await ask("Super admin username [creator]: ")) || "creator";
  const password = await ask("New super admin password (min 12 characters): ", { hidden: true });
  if (password.length < 12) throw new Error("The password must be at least 12 characters.");
  const again = await ask("Type it again: ", { hidden: true });
  if (again !== password) throw new Error("The two passwords don't match. Nothing was changed.");

  const prisma = new PrismaClient();
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const existing = await prisma.superAdmin.findUnique({ where: { username } });
    if (existing) {
      await prisma.superAdmin.update({ where: { username }, data: { passwordHash } });
      console.log(`Password updated for super admin "${username}".`);
    } else {
      await prisma.superAdmin.create({ data: { username, passwordHash, name: "Platform Administrator" } });
      console.log(`Super admin "${username}" created.`);
    }
    console.log("Sign in at <portal address>/superadmin/login, then create the proprietor under Owners.");
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then(() => rl.close())
  .catch((e) => {
    rl.close();
    console.error(e.message || e);
    process.exit(1);
  });
