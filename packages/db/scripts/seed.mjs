// Production seed — creates ONLY the real school setup, never demo data and
// never any login or password:
//
//   School record, subscription, contact + attendance settings,
//   class levels, a default grading scale and the CA 30 / Exam 70 result make-up.
//
// Accounts follow the portal's password chain instead of being seeded:
//   1. You create the super admin yourself (hidden typing, nothing stored):
//        node packages/db/scripts/set-superadmin-password.mjs
//   2. The super admin creates the proprietor (owner) with a temporary password.
//   3. The owner creates administrators; administrators register staff,
//      students and parents — each with a temporary password that must be
//      changed at first sign-in.
//
// Run:  npm run seed -w @duga/db      (safe to re-run; nothing is overwritten)
import { PrismaClient } from "@prisma/client";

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

  console.log("Setup complete. No accounts were created.");
  console.log("Next: node packages/db/scripts/set-superadmin-password.mjs, then create the proprietor from the super admin panel.");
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
