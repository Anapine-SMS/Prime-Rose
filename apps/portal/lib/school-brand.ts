export function schoolBrand(section: string | null, available: readonly string[]) {
  const sections = section ? [section] : available;
  const secondary = sections.some(value => value.trim().toUpperCase() === "SECONDARY");
  const primary = sections.some(value => value.trim().toUpperCase() !== "SECONDARY");
  return secondary && primary ? "combined" : secondary ? "secondary" : "primary";
}
export const SCHOOL_NAMES = { primary: "Prime Rose Academy", secondary: "Unicorn Cosmopolitan College", combined: "Prime Rose Academy & Unicorn Cosmopolitan College" } as const;
