
CREATE TABLE "ArcadeShare" (
  "id" TEXT NOT NULL PRIMARY KEY, "tokenHash" TEXT NOT NULL, "schoolId" TEXT NOT NULL,
  "bankId" TEXT NOT NULL, "studentId" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArcadeShare_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "ArcadeBank"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ArcadeShare_tokenHash_key" ON "ArcadeShare"("tokenHash");
CREATE INDEX "ArcadeShare_schoolId_studentId_idx" ON "ArcadeShare"("schoolId", "studentId");
CREATE TABLE "ArcadeRoom" (
  "id" TEXT NOT NULL PRIMARY KEY, "schoolId" TEXT NOT NULL, "bankId" TEXT NOT NULL,
  "kind" TEXT NOT NULL, "hostStudentId" TEXT NOT NULL, "guestStudentId" TEXT,
  "guestIdentity" TEXT, "hostName" TEXT NOT NULL, "guestName" TEXT,
  "status" TEXT NOT NULL DEFAULT 'WAITING', "state" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0, "turn" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ArcadeRoom_bankId_fkey" FOREIGN KEY ("bankId") REFERENCES "ArcadeBank"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ArcadeRoom_schoolId_guestStudentId_status_idx" ON "ArcadeRoom"("schoolId", "guestStudentId", "status");
CREATE INDEX "ArcadeRoom_hostStudentId_status_idx" ON "ArcadeRoom"("hostStudentId", "status");
CREATE TABLE "ArcadePresence" (
  "schoolId" TEXT NOT NULL, "studentId" TEXT NOT NULL,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ArcadePresence_pkey" PRIMARY KEY ("schoolId", "studentId")
);
CREATE INDEX "ArcadePresence_schoolId_lastSeenAt_idx" ON "ArcadePresence"("schoolId", "lastSeenAt");
ALTER TABLE "ArcadeChallenge" ADD COLUMN "bankId" TEXT, ADD COLUMN "consumedAt" TIMESTAMP(3);
