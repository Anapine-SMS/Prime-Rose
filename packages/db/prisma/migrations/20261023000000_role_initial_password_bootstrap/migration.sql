ALTER TABLE "User"
ADD COLUMN "initialPasswordEnabled" BOOLEAN NOT NULL DEFAULT false;

-- Existing staff and student accounts can use their role-specific identifier
-- once as a bootstrap password. Changing the password turns this off.
UPDATE "User" AS u
SET "initialPasswordEnabled" = true
WHERE (u."role"::text = 'STUDENT' AND EXISTS (
  SELECT 1 FROM "Student" AS s
  WHERE s."userId" = u."id" AND length(trim(s."admissionNumber")) > 0
)) OR (u."role"::text IN ('TEACHER', 'ADMIN', 'BURSAR', 'SECURITY', 'OWNER') AND (
  EXISTS (SELECT 1 FROM "Teacher" AS t WHERE t."userId" = u."id" AND length(trim(t."staffNumber")) > 0)
  OR EXISTS (SELECT 1 FROM "Admin" AS a WHERE a."userId" = u."id" AND length(trim(a."staffNumber")) > 0)
));
