ALTER TABLE "FamilyContent" ALTER COLUMN "category" TYPE TEXT USING "category"::text;
DROP TYPE "FamilyContentCategory";
