import type { Prisma } from "@prisma/client";

// Zero is an entered mark. Only null, undefined, and blank inputs are empty.
function hasInput(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "object") return Object.values(value).some(hasInput);
  return true;
}

/** Remove current assignments without deleting teaching work or report snapshots. */
export async function removeClassSubjects(
  tx: Prisma.TransactionClient,
  schoolId: string,
  classGroupId: string,
  subjectIds: { in: string[] } | { notIn: string[] },
) {
  const where = { schoolId, classGroupId, subjectId: subjectIds };
  const removing = await tx.classSubject.findMany({
    where,
    include: { subject: { select: { name: true } }, _count: true },
  });
  // Validate the whole selection before making any changes.
  for (const row of removing) {
    const work = [
      [row._count.lessonNotes, "lesson notes"],
      [row._count.assignments, "assignments"],
      [row._count.tests, "tests"],
      [row._count.liveClasses, "live classes"],
      [row._count.paperExams, "paper exams"],
      [row._count.paperExamSubmissions, "paper exam submissions"],
    ] as const;
    const remainingWork = work.filter(([count]) => count > 0).map(([count, label]) => `${count} ${label}`);
    if (remainingWork.length) {
      throw new Error(`${row.subject.name} still has ${remainingWork.join(", ")}. Remove or reassign this teaching work before unassigning the subject. No class assignments were changed.`);
    }
    const scoreWhere = { schoolId, classSubjectId: row.id };
    const [scores, caScores, examScores] = await Promise.all([
      tx.subjectScore.findMany({ where: scoreWhere, include: { term: { select: { name: true } } } }),
      tx.caScore.findMany({ where: scoreWhere, include: { term: { select: { name: true } } } }),
      tx.examScore.findMany({ where: scoreWhere, include: { term: { select: { name: true } } } }),
    ]);
    const entered = [
      ...scores.filter(s => hasInput(s.scores) || hasInput(s.teacherRemark) || s.submitted || s.submittedAt || s.caTotal !== 0 || s.examTotal !== 0 || s.total !== 0),
      ...caScores.filter(s => [s.ca1, s.ca2, s.ca3, s.test, s.assignment, s.total].some(hasInput)),
      ...examScores.filter(s => [s.examScore, s.total].some(hasInput)),
    ];
    if (entered.length) {
      const terms = [...new Set(entered.map(s => s.term?.name ?? "unspecified term"))].join(", ");
      throw new Error(`${row.subject.name} still has ${entered.length} entered score record(s) in ${terms}. Delete or reassign those scores before unassigning it. No class assignments were changed.`);
    }
  }
  const links = { schoolId, classSubjectId: { in: removing.map(row => row.id) } };
  // Keep historic report values, names, and subject IDs; detach only the link
  // to the current class assignment. Timetable slots belong to that assignment.
  await tx.reportCardItem.updateMany({
    where: { classSubjectId: links.classSubjectId, reportCard: { schoolId } },
    data: { classSubjectId: null },
  });
  await tx.timetableEntry.deleteMany({ where: links });
  // Cascades remove only the verified-empty score placeholders and locks.
  return tx.classSubject.deleteMany({ where });
}
