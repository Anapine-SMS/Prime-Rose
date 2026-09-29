// Prisma's `mode: "insensitive"` string-filter option is Postgres-only —
// it throws at runtime on SQLite (which local dev currently uses; see
// packages/db/prisma/schema.prisma). These helpers pick the right filter
// shape for whichever provider is actually configured, so the same query
// code works on both without crashing in dev or losing case-insensitive
// matching in production.
const IS_POSTGRES = (process.env.DATABASE_URL ?? "").startsWith("postgres");

export function ciEquals(value: string): { equals: string; mode?: "insensitive" } {
  return IS_POSTGRES ? { equals: value, mode: "insensitive" } : { equals: value };
}

export function ciContains(value: string): { contains: string; mode?: "insensitive" } {
  return IS_POSTGRES ? { contains: value, mode: "insensitive" } : { contains: value };
}
