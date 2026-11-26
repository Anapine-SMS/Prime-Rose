import { prisma } from "@duga/core/server";

export const sectionKey = (value: string) => value.trim().toLowerCase();

export async function validateTeachingSubjects(schoolId: string, ids: string[], sections: string[]) {
  if (!sections.length) throw new Error("Assign the teacher to at least one school section before assigning subjects");
  const subjects = await prisma.subject.findMany({ where: { schoolId, id: { in: ids } }, select: { id: true, name: true, section: true } });
  if (subjects.length !== ids.length) throw new Error("A selected subject was deleted or is unavailable in this school. Refresh Staff and select the subjects again.");
  const allowed = new Set(sections.map(sectionKey));
  const outside = subjects.filter(subject => !allowed.has(sectionKey(subject.section)));
  if (outside.length) throw new Error(`Select the teacher's school section for: ${outside.map(subject => subject.name).join(", ")}, or uncheck those subjects.`);
}
