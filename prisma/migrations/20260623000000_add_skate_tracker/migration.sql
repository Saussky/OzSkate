-- CreateEnum
CREATE TYPE "SkateResult" AS ENUM (
    'DID_NOT_LAND',
    'LANDED_GROSS',
    'LANDED_SLOPPY',
    'LANDED_FINE',
    'LANDED_GOOD',
    'LANDED_BUTTERY'
);

-- CreateTable
CREATE TABLE "SkateTrick" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkateTrick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkateSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkateSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkateAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "trickId" TEXT NOT NULL,
    "sessionId" TEXT,
    "result" "SkateResult" NOT NULL,
    "resultScore" INTEGER NOT NULL,
    "speedScore" INTEGER NOT NULL,
    "notes" TEXT,
    "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkateAttempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SkateAttempt_resultScore_check" CHECK ("resultScore" BETWEEN 0 AND 5),
    CONSTRAINT "SkateAttempt_speedScore_check" CHECK ("speedScore" BETWEEN 1 AND 5)
);

-- CreateIndex
CREATE UNIQUE INDEX "SkateTrick_userId_normalizedName_key" ON "SkateTrick"("userId", "normalizedName");

-- CreateIndex
CREATE INDEX "SkateTrick_userId_name_idx" ON "SkateTrick"("userId", "name");

-- CreateIndex
CREATE INDEX "SkateSession_userId_startedAt_idx" ON "SkateSession"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "SkateSession_userId_endedAt_idx" ON "SkateSession"("userId", "endedAt");

-- Enforce at most one open session per user.
CREATE UNIQUE INDEX "SkateSession_one_open_per_user" ON "SkateSession"("userId") WHERE "endedAt" IS NULL;

-- CreateIndex
CREATE INDEX "SkateAttempt_userId_attemptedAt_idx" ON "SkateAttempt"("userId", "attemptedAt");

-- CreateIndex
CREATE INDEX "SkateAttempt_trickId_attemptedAt_idx" ON "SkateAttempt"("trickId", "attemptedAt");

-- CreateIndex
CREATE INDEX "SkateAttempt_sessionId_idx" ON "SkateAttempt"("sessionId");

-- AddForeignKey
ALTER TABLE "SkateTrick" ADD CONSTRAINT "SkateTrick_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkateSession" ADD CONSTRAINT "SkateSession_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkateAttempt" ADD CONSTRAINT "SkateAttempt_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkateAttempt" ADD CONSTRAINT "SkateAttempt_trickId_fkey"
FOREIGN KEY ("trickId") REFERENCES "SkateTrick"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkateAttempt" ADD CONSTRAINT "SkateAttempt_sessionId_fkey"
FOREIGN KEY ("sessionId") REFERENCES "SkateSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
