// Archived pupils retain their last class for history and reinstatement.
// Current roster cards and lists must exclude them identically.
export const CURRENT_ROSTER = { status: { not: "WITHDRAWN" as const } };
export function currentRosterWhere(schoolId: string, section?: string) {
  return { schoolId, ...CURRENT_ROSTER, ...(section ? { AND: [{ OR: [
    { classGroup: { level: { section } } },
    { currentClassGroupId: null, section },
  ] }] } : {}) };
}
