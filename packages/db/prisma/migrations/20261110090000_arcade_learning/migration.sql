CREATE TABLE "ArcadeBank" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "classGroupId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "seconds" INTEGER NOT NULL DEFAULT 10,
  "questions" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ArcadeBank_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ArcadeBank_schoolId_classGroupId_authorId_kind_key" ON "ArcadeBank"("schoolId","classGroupId","authorId","kind");
CREATE INDEX "ArcadeBank_schoolId_classGroupId_kind_idx" ON "ArcadeBank"("schoolId","classGroupId","kind");

CREATE TABLE "ArcadeScore" (
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "bestScore" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ArcadeScore_pkey" PRIMARY KEY ("schoolId","studentId","kind")
);
CREATE INDEX "ArcadeScore_schoolId_kind_bestScore_idx" ON "ArcadeScore"("schoolId","kind","bestScore");

CREATE TABLE "ArcadeChallenge" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "round" TEXT NOT NULL,
  "use" INTEGER NOT NULL,
  "step" INTEGER NOT NULL DEFAULT 0,
  "seconds" INTEGER NOT NULL,
  "deadline" TIMESTAMP(3) NOT NULL,
  "questions" JSONB NOT NULL,
  "failed" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "ArcadeChallenge_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ArcadeChallenge_schoolId_studentId_kind_round_use_key" ON "ArcadeChallenge"("schoolId","studentId","kind","round","use");
CREATE INDEX "ArcadeChallenge_deadline_idx" ON "ArcadeChallenge"("deadline");
