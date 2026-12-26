-- Follow-up emails: who gets which, what was sent, and what was left unfinished.
ALTER TABLE "Account"
  ADD COLUMN "claimApprovedAt" TIMESTAMP(3),
  ADD COLUMN "lastSeenAt" TIMESTAMP(3),
  ADD COLUMN "mailWaiting" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "mailReminders" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "mailNews" BOOLEAN NOT NULL DEFAULT true;

UPDATE "Account" a SET "lastSeenAt" = s.seen
FROM (SELECT "accountId", MAX("lastSeenAt") AS seen FROM "Session" GROUP BY "accountId") s
WHERE s."accountId" = a.id;

CREATE TABLE "Nudge" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "step" INTEGER NOT NULL DEFAULT 1,
  "token" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Nudge_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Nudge_token_key" ON "Nudge"("token");
CREATE UNIQUE INDEX "Nudge_accountId_kind_key_step_key" ON "Nudge"("accountId", "kind", "key", "step");
CREATE INDEX "Nudge_accountId_sentAt_idx" ON "Nudge"("accountId", "sentAt");
ALTER TABLE "Nudge" ADD CONSTRAINT "Nudge_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "UnfinishedAction" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "key" TEXT NOT NULL DEFAULT '',
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UnfinishedAction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UnfinishedAction_accountId_kind_key_key" ON "UnfinishedAction"("accountId", "kind", "key");
CREATE INDEX "UnfinishedAction_at_idx" ON "UnfinishedAction"("at");
ALTER TABLE "UnfinishedAction" ADD CONSTRAINT "UnfinishedAction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
