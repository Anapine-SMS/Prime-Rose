-- Existing parent accounts may use their stored phone as an initial password
-- once, then are required to set a personal password.
UPDATE "User"
SET "initialPasswordEnabled" = true
WHERE "role"::text = 'PARENT'
  AND length(trim(coalesce("phone", ''))) > 0;
