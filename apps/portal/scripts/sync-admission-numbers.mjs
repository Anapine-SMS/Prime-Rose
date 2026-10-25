import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function prefixFor(section) {
  return /secondary|unicorn|college|\bucc\b/i.test(section ?? "") ? "UCC" : "PRA";
}

function yearFor(student) {
  const match = student.admissionNumber.match(/(?:^|\/)(20\d{2})(?:\/|$)/);
  return match?.[1] ?? String(student.enrollmentDate.getFullYear());
}

function previousNumber(student) {
  const match = student.admissionNumber.match(/\/(\d+)$/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

try {
  const students = await prisma.student.findMany({
    select: {
      id: true,
      schoolId: true,
      admissionNumber: true,
      section: true,
      enrollmentDate: true,
      createdAt: true,
      classGroup: { select: { level: { select: { section: true } } } },
      user: { select: { id: true, mustChangePassword: true, initialPasswordEnabled: true } },
    },
  });

  const groups = new Map();
  for (const student of students) {
    const section = student.classGroup?.level.section ?? student.section;
    const prefix = prefixFor(section);
    const year = yearFor(student);
    const key = `${student.schoolId}:${prefix}:${year}`;
    const group = groups.get(key) ?? { prefix, year, students: [] };
    group.students.push(student);
    groups.set(key, group);
  }

  const changes = [];
  for (const group of groups.values()) {
    group.students.sort((a, b) =>
      previousNumber(a) - previousNumber(b)
      || a.enrollmentDate.getTime() - b.enrollmentDate.getTime()
      || a.createdAt.getTime() - b.createdAt.getTime()
      || a.id.localeCompare(b.id));
    group.students.forEach((student, index) => {
      const admissionNumber = `${group.prefix}/${group.year}/${String(index + 1).padStart(4, "0")}`;
      if (student.admissionNumber !== admissionNumber) changes.push({ student, admissionNumber });
    });
  }

  const temporaryAccounts = changes.filter(({ student }) =>
    student.user.mustChangePassword && student.user.initialPasswordEnabled);
  const hashes = new Map();
  for (let index = 0; index < temporaryAccounts.length; index += 10) {
    const batch = temporaryAccounts.slice(index, index + 10);
    const batchHashes = await Promise.all(batch.map(({ student, admissionNumber }) =>
      bcrypt.hash(admissionNumber, 12).then((hash) => [student.user.id, hash])));
    for (const [userId, hash] of batchHashes) hashes.set(userId, hash);
  }

  if (changes.length) {
    await prisma.$transaction(async (tx) => {
      // Move through unique temporary values first so the renumbering cannot
      // collide with an old ID that another student is still using.
      for (const { student } of changes) {
        await tx.student.update({
          where: { id: student.id },
          data: { admissionNumber: `__ADMISSION_RENUMBER__${student.id}` },
        });
      }
      for (const { student, admissionNumber } of changes) {
        await tx.student.update({ where: { id: student.id }, data: { admissionNumber } });
        const passwordHash = hashes.get(student.user.id);
        if (passwordHash) {
          await tx.user.update({ where: { id: student.user.id }, data: { passwordHash } });
        }
      }
    }, { timeout: 180_000, maxWait: 20_000 });
  }

  console.log(`[admission-ids] ${changes.length} student ID(s) normalized; ${temporaryAccounts.length} temporary password(s) updated.`);
} catch (error) {
  console.error("[admission-ids] Could not normalize student IDs:", error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
