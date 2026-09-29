// Production seed — creates ONLY the real school setup, never demo data.
//
//   School record, subscription, contact + attendance settings,
//   class levels, a default grading scale, the CA 30 / Exam 70 result
//   make-up, the proprietor's login and the
//   platform super-admin login.
//
// Students, staff, parents, subjects, fees, sessions, news etc. are entered by
// the school itself through the portal.
//
// Run:
//   SEED_OWNER_PASSWORD=... SEED_SUPERADMIN_PASSWORD=... npm run seed -w @duga/db
// If a password variable is missing a strong random one is generated and
// printed ONCE. The owner is forced to change it at first sign-in.
// Safe to re-run: existing records are never overwritten.
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const SCHOOL = {
  name: "Prime Rose and Unicorn Cosmopolitan Academy",
  shortName: "PRUCA",
  domain: "primeroseandunicorncosmopolitanacademy.com",
  address: "53, Road 4, Omolayo Estate, Akobo, Ibadan",
  phone: "08165703262, 07069676936",
  email: "primeroseandunicorn@gmail.com",
  gpsLat: 7.427,
  gpsLng: 3.947,
};

const OWNER_EMAIL = process.env.SEED_OWNER_EMAIL || SCHOOL.email;

function password(envName) {
  const fromEnv = process.env[envName];
  if (fromEnv) return { value: fromEnv, generated: false };
  return { value: randomBytes(9).toString("base64url"), generated: true };
}

async function main() {
  console.log(`Setting up ${SCHOOL.name}...`);

  // --- School ---
  const school = await prisma.school.upsert({
    where: { domain: SCHOOL.domain },
    update: {},
    create: { ...SCHOOL },
  });
  const schoolId = school.id;

  // --- Subscription ---
  await prisma.subscription.upsert({
    where: { schoolId },
    update: {},
    create: {
      schoolId,
      plan: "PRO",
      status: "ACTIVE",
      startsAt: new Date(),
      expiresAt: new Date(Date.now() + 365 * 24 * 3600 * 1000),
      seats: 500,
    },
  });

  // --- Proprietor (owner) login ---
  const printed = [];
  const existingOwner = await prisma.user.findFirst({ where: { schoolId, role: "OWNER" } });
  if (!existingOwner) {
    const pw = password("SEED_OWNER_PASSWORD");
    await prisma.user.create({
      data: {
        schoolId,
        email: OWNER_EMAIL,
        role: "OWNER",
        firstName: "School",
        lastName: "Proprietor",
        passwordHash: await bcrypt.hash(pw.value, 10),
        status: "ACTIVE",
        mustChangePassword: true,
      },
    });
    printed.push(`  Proprietor: ${OWNER_EMAIL}  password: ${pw.generated ? pw.value + "  (generated)" : "(from SEED_OWNER_PASSWORD)"}`);
  }

  // --- Class levels (edit or extend in the portal) ---
  const levelDefs = [
    { section: "PRIMARY", name: "Primary 1", order: 1 },
    { section: "PRIMARY", name: "Primary 2", order: 2 },
    { section: "PRIMARY", name: "Primary 3", order: 3 },
    { section: "PRIMARY", name: "Primary 4", order: 4 },
    { section: "PRIMARY", name: "Primary 5", order: 5 },
    { section: "PRIMARY", name: "Primary 6", order: 6 },
    { section: "SECONDARY", name: "JSS 1", order: 7 },
    { section: "SECONDARY", name: "JSS 2", order: 8 },
    { section: "SECONDARY", name: "JSS 3", order: 9 },
    { section: "SECONDARY", name: "SSS 1", order: 10 },
    { section: "SECONDARY", name: "SSS 2", order: 11 },
    { section: "SECONDARY", name: "SSS 3", order: 12 },
  ];
  for (const d of levelDefs) {
    await prisma.classLevel.upsert({
      where: { schoolId_section_name: { schoolId, section: d.section, name: d.name } },
      update: {},
      create: { schoolId, section: d.section, name: d.name, order: d.order },
    });
  }

  // --- Default grading scale (editable in the portal) ---
  await prisma.gradingScheme.upsert({
    where: { schoolId_section_name: { schoolId, section: "", name: "WAEC-style (8-point)" } },
    update: {},
    create: {
      schoolId,
      name: "WAEC-style (8-point)",
      isDefault: true,
      scale: [
        { min: 75, max: 100, grade: "A1", remark: "Excellent", gp: 8 },
        { min: 70, max: 74, grade: "B2", remark: "Very Good", gp: 7 },
        { min: 65, max: 69, grade: "B3", remark: "Good", gp: 6 },
        { min: 60, max: 64, grade: "C4", remark: "Credit", gp: 5 },
        { min: 55, max: 59, grade: "C5", remark: "Credit", gp: 4 },
        { min: 50, max: 54, grade: "C6", remark: "Credit", gp: 3 },
        { min: 45, max: 49, grade: "D7", remark: "Pass", gp: 2 },
        { min: 40, max: 44, grade: "E8", remark: "Pass", gp: 1 },
        { min: 0, max: 39, grade: "F9", remark: "Fail", gp: 0 },
      ],
    },
  });

  // --- Result make-up: CA 30 + Exam 70, as on the school's report sheet ---
  // (editable per section in the portal under Results -> Configure result contents)
  await prisma.resultConfig.upsert({
    where: { schoolId_section: { schoolId, section: "" } },
    update: {},
    create: {
      schoolId,
      section: "",
      caCap: 30,
      examCap: 70,
      components: [
        { name: "CA", category: "CA", max: 30, order: 0 },
        { name: "Exam", category: "EXAM", max: 70, order: 1 },
      ],
    },
  });

  // --- Platform super admin ---
  const existingCreator = await prisma.superAdmin.findUnique({ where: { username: "creator" } });
  if (!existingCreator) {
    const pw = password("SEED_SUPERADMIN_PASSWORD");
    await prisma.superAdmin.create({
      data: { username: "creator", passwordHash: await bcrypt.hash(pw.value, 10), name: "Platform Creator" },
    });
    printed.push(`  Super admin (/superadmin): creator  password: ${pw.generated ? pw.value + "  (generated)" : "(from SEED_SUPERADMIN_PASSWORD)"}`);
  }

  // --- School settings (contact + attendance geofence) ---
  await prisma.schoolSetting.upsert({
    where: { schoolId_key: { schoolId, key: "contact" } },
    update: {},
    create: { schoolId, key: "contact", value: { phone: SCHOOL.phone, email: SCHOOL.email, address: SCHOOL.address } },
  });
  await prisma.schoolSetting.upsert({
    where: { schoolId_key: { schoolId, key: "attendance" } },
    update: {},
    create: { schoolId, key: "attendance", value: { radiusMeters: 150 } },
  });

  console.log("Setup complete.");
  if (printed.length) {
    console.log("\nNew logins — store these safely, they are shown only once:");
    for (const line of printed) console.log(line);
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
