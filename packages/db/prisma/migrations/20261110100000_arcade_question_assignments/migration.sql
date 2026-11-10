ALTER TABLE "ArcadeBank"
  ALTER COLUMN "classGroupId" DROP NOT NULL,
  ADD COLUMN "title" TEXT NOT NULL DEFAULT 'Game questions',
  ADD COLUMN "classIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "studentIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "ArcadeBank" SET "classIds" = ARRAY["classGroupId"] WHERE "classGroupId" IS NOT NULL;

CREATE INDEX "ArcadeBank_schoolId_kind_idx" ON "ArcadeBank"("schoolId", "kind");
