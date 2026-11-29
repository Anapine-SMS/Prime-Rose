// Isolated local database and ordinary portal accounts. Never touches production.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const portal = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(portal, "../..");
const local = join(portal, ".ict-local");
mkdirSync(local, { recursive: true });
const database = join(local, "dev.db");
const originalDb = join(root, "packages/db/prisma/dev.db");
if (!existsSync(database) && existsSync(originalDb)) copyFileSync(originalDb, database);
const env = { ...process.env, PRIME_ROSE_LOCAL_SQLITE: "1", DATABASE_URL: `file:${database.replaceAll("\\", "/")}` };
const schema = readFileSync(join(root, "packages/db/prisma/schema.prisma"), "utf8")
  .replace(/provider\s*=\s*"postgresql"/, 'provider = "sqlite"')
  .replace('provider = "prisma-client-js"', `provider = "prisma-client-js"\n  output = ${JSON.stringify(join(local,"client").replaceAll("\\","/"))}`)
  // PostgreSQL primitive arrays are JSON arrays only in this isolated copy.
  .replace(/\b(classIds|studentIds)\s+String\[\]\s+@default\(\[\]\)/g, '$1 Json @default("[]")');
const schemaPath = join(local, "schema.prisma");
const schemaChanged = !existsSync(schemaPath) || readFileSync(schemaPath, "utf8") !== schema;
if (schemaChanged) writeFileSync(schemaPath, schema);
const prismaCli = require.resolve("prisma/build/index.js");
function run(script, args = []) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: portal, env, stdio: "inherit", windowsHide: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (schemaChanged || !existsSync(join(local,"client/index.js"))) run(prismaCli, ["generate", "--schema", schemaPath]);
// Add a missing unique index in the copied database only. Existing duplicate
// device tokens make this fail rather than deleting or merging any rows.
process.env.DATABASE_URL = env.DATABASE_URL;
const { PrismaClient } = require(join(local, "client"));
const repair = new PrismaClient();
try {
  const tables = await repair.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type='table' AND name='PushToken'");
  if (tables.length) await repair.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "PushToken_userId_token_key" ON "PushToken"("userId", "token")');
} finally { await repair.$disconnect(); }
// No reset and no accept-data-loss flag: an incompatible copy fails safely.
run(prismaCli, ["db", "push", "--schema", schemaPath, "--skip-generate"]);
run(join(portal, "scripts/copy-ict-editor.mjs"));
const bcrypt = require("bcryptjs");
const db = new PrismaClient();
try {
  const schoolId = "ict-local-school";
  await db.school.upsert({ where: { id: schoolId }, update: {}, create: { id: schoolId, name: "Unicorn Cosmopolitan College — Local Practice", shortName: "UCC Local", domain: "ict.localhost", platformStatus: "ACTIVE" } });
  const session = await db.academicSession.upsert({ where: { id: "ict-local-session" }, update: {}, create: { id: "ict-local-session", schoolId, name: "2026/2027 Local", status: "ACTIVE" } });
  const level = await db.classLevel.upsert({ where: { id: "ict-local-level" }, update: {}, create: { id: "ict-local-level", schoolId, name: "JSS 2 Local", section: "SECONDARY", order: 2 } });
  const group = await db.classGroup.upsert({ where: { id: "ict-local-class" }, update: {}, create: { id: "ict-local-class", schoolId, levelId: level.id, sessionId: session.id, name: "JSS 2 — Local Practice" } });
  const passwordHash = await bcrypt.hash("IctPractice!2026", 10);
  const teacherUser = await db.user.upsert({ where: { id: "ict-local-examiner" }, update: {}, create: { id: "ict-local-examiner", schoolId, role: "TEACHER", email: "ict.teacher@local.test", firstName: "Local", lastName: "Examiner", passwordHash, mustChangePassword: false } });
  const teacher = await db.teacher.upsert({ where: { userId: teacherUser.id }, update: {}, create: { schoolId, userId: teacherUser.id, staffNumber: "ICT-TEACHER", sections: ["SECONDARY"] } });
  await db.classGroup.update({ where: { id: group.id }, data: { formTeacherId: teacher.id } });
  for (const suffix of ["001", "002"]) {
    const user = await db.user.upsert({ where: { id: `ict-local-student-${suffix}` }, update: {}, create: { id: `ict-local-student-${suffix}`, schoolId, role: "STUDENT", firstName: "Practice", lastName: `Student ${suffix}`, passwordHash, mustChangePassword: false } });
    await db.student.upsert({ where: { userId: user.id }, update: {}, create: { schoolId, userId: user.id, admissionNumber: `ICT-${suffix}`, section: "SECONDARY", currentClassGroupId: group.id } });
  }
  const now = new Date().toISOString();
  const exam = { id: "local-html-practice", title: "ICT Examination — HTML & the Web", instructions: "Read every question carefully. Answer the objective questions, then complete the HTML practical. Your work saves automatically. Submit only when you have finished both sections. One attempt is allowed.", durationMinutes: 45, classIds: [group.id], questions: [
    { id: "q1", text: "What does HTML stand for?", options: [{label:"A",text:"HyperText Markup Language"},{label:"B",text:"High Transfer Machine Language"},{label:"C",text:"Home Tool Markup Language"},{label:"D",text:"Hyperlink Text Management Language"}], answer:"A" },
    { id: "q2", text: "Which tag creates a paragraph?", options: [{label:"A",text:"<h1>"},{label:"B",text:"<p>"},{label:"C",text:"<img>"},{label:"D",text:"<title>"}], answer:"B" },
    { id: "q3", text: "Where should the visible contents of a webpage be placed?", options: [{label:"A",text:"Inside <head>"},{label:"B",text:"Inside <title>"},{label:"C",text:"Inside <body>"},{label:"D",text:"Before <!DOCTYPE html>"}], answer:"C" },
  ], practicalTask: "Create a webpage about your school.\n\n1. Include the complete HTML document structure.\n2. Give the page a suitable title.\n3. Add a main heading: Unicorn Cosmopolitan College.\n4. Write a paragraph about your favourite subject.\n5. Add an unordered list of three things you enjoy at school.\n6. Use CSS to change the heading colour and add spacing.\n\nUse the preview to check your webpage before submitting.", practicalMax: 20, starterHtml: "", status: "PUBLISHED", opensAt: null, closesAt: null, createdBy: teacherUser.id, createdAt: now, updatedAt: now };
  await db.schoolSetting.upsert({ where: { schoolId_key: { schoolId, key: "ict.exam.local-html-practice" } }, update: {}, create: { schoolId, key: "ict.exam.local-html-practice", value: exam } });
  const rule = (id,label,kind,points,selector="",expected="",property="",minCount=1) => ({id,label,kind,points,selector,expected,property,minCount});
  const practicalRubric = [rule("document","Complete HTML5 structure","document",4),rule("title","A page title","text",2,"head > title"),rule("heading","School name in h1","text",3,"body h1","Unicorn Cosmopolitan College"),rule("paragraph","A paragraph","text",3,"body p"),rule("list","Three list items","element",3,"body ul > li","","",3),rule("colour","Blue heading","style",3,"body h1","blue","color"),rule("spacing","20px body padding","style",2,"body","20px","padding")];
  const automatic = {...exam,id:"local-html-automatic",title:"Secondary ICT — Automatic Marking",section:"SECONDARY",practicalRubric,practicalTask:exam.practicalTask.replace("Use CSS to change the heading colour and add spacing.","Use CSS to make the h1 heading blue and give the body 20px padding.")};
  await db.schoolSetting.upsert({where:{schoolId_key:{schoolId,key:"ict.exam."+automatic.id}},update:{},create:{schoolId,key:"ict.exam."+automatic.id,value:automatic}});
  const primaryLevel=await db.classLevel.upsert({where:{id:"ict-local-primary-level"},update:{},create:{id:"ict-local-primary-level",schoolId,name:"Primary 3 Local",section:"PRIMARY",order:3}});
  const primaryClass=await db.classGroup.upsert({where:{id:"ict-local-primary-class"},update:{},create:{id:"ict-local-primary-class",schoolId,levelId:primaryLevel.id,sessionId:session.id,name:"Primary 3 — Local Practice",formTeacherId:teacher.id}});
  for (const suffix of ["001","002"]) {
    const user=await db.user.upsert({where:{id:`ict-local-primary-${suffix}`},update:{},create:{id:`ict-local-primary-${suffix}`,schoolId,role:"STUDENT",firstName:"Primary Practice",lastName:suffix,passwordHash,mustChangePassword:false}});
    await db.student.upsert({where:{userId:user.id},update:{},create:{schoolId,userId:user.id,admissionNumber:`ICT-P${suffix}`,section:"PRIMARY",currentClassGroupId:primaryClass.id}});
  }
  const primary={...exam,id:"local-primary-objectives",title:"Primary ICT — Objective Examination",section:"PRIMARY",classIds:[primaryClass.id],instructions:"Answer all objective questions. Your practical is conducted physically with your examiner. This online exam is marked automatically.",practicalTask:"",starterHtml:"",practicalMax:0,practicalRubric:[],questions:[{id:"q1",text:"Which of these is an input device?",options:[{label:"A",text:"Keyboard"},{label:"B",text:"Monitor"},{label:"C",text:"Printer"}],answer:"A"},{id:"q2",text:"Which part of a computer displays pictures and text?",options:[{label:"A",text:"Mouse"},{label:"B",text:"Monitor"},{label:"C",text:"Keyboard"}],answer:"B"}]};
  await db.schoolSetting.upsert({where:{schoolId_key:{schoolId,key:"ict.exam."+primary.id}},update:{},create:{schoolId,key:"ict.exam."+primary.id,value:primary}});
} finally { await db.$disconnect(); }
console.log("\nLOCAL PRACTICE ONLY — Secondary: ICT-001 / ICT-002 | Primary: ICT-P001 / ICT-P002 | Examiner: ict.teacher@local.test");
console.log("Local practice password: IctPractice!2026\nOpen http://localhost:3010/ict (or http://ict.localhost:3010)\n");
if (!process.argv.includes("--prepare-only")) {
  const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "-p", "3010"], { cwd: portal, env, stdio: "inherit", windowsHide: true });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
  child.on("exit", code => process.exit(code ?? 0));
}
