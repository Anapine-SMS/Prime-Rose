import { prisma } from "@duga/core/server";

export function admissionPrefix(section: string): "PRA" | "UCC" {
  return /secondary|unicorn|college|\bucc\b/i.test(section) ? "UCC" : "PRA";
}

export async function nextAdmissionNumber(schoolId: string, section: string): Promise<string> {
  const prefix = admissionPrefix(section);
  const year = new Date().getFullYear();
  const series = `${prefix}/${year}/`;
  const count = await prisma.student.count({
    where: { schoolId, admissionNumber: { startsWith: series } },
  });
  return `${series}${String(count + 1).padStart(4, "0")}`;
}
