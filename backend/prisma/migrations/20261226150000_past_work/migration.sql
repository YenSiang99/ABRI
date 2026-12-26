-- Past work: one record per job, holding its details, photos and feedback.
-- Jobs completed on ABRI get one automatically; the rest are added by hand,
-- and the other business may be invited by email to confirm.
ALTER TABLE "PortfolioEntry" ALTER COLUMN "businessBId" DROP NOT NULL;
ALTER TABLE "PortfolioEntry"
    ADD COLUMN "title" TEXT,
    ADD COLUMN "opportunityId" TEXT,
    ADD COLUMN "hiddenFor" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "inviteName" TEXT,
    ADD COLUMN "inviteEmail" TEXT,
    ADD COLUMN "inviteToken" TEXT,
    ADD COLUMN "inviteSentAt" TIMESTAMP(3),
    ADD COLUMN "inviteRemindedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "PortfolioEntry_opportunityId_key" ON "PortfolioEntry"("opportunityId");
CREATE UNIQUE INDEX "PortfolioEntry_inviteToken_key" ON "PortfolioEntry"("inviteToken");
CREATE INDEX "PortfolioEntry_inviteEmail_status_idx" ON "PortfolioEntry"("inviteEmail", "status");
ALTER TABLE "PortfolioEntry" ADD CONSTRAINT "PortfolioEntry_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Jobs already completed on ABRI. The pair is stored in id order (COLLATE "C"
-- matches the comparison the app makes).
INSERT INTO "PortfolioEntry" ("id", "status", "businessAId", "businessBId", "proposedById", "serviceProvidedById", "title", "opportunityId", "occurredOn", "createdAt", "lastActionAt", "confirmedAt")
SELECT 'job_' || o."id", 'confirmed',
       CASE WHEN o."postedById" COLLATE "C" < r."businessId" COLLATE "C" THEN o."postedById" ELSE r."businessId" END,
       CASE WHEN o."postedById" COLLATE "C" < r."businessId" COLLATE "C" THEN r."businessId" ELSE o."postedById" END,
       o."postedById", r."businessId", o."title", o."id",
       date_trunc('month', COALESCE(o."closedAt", o."lastActivityAt")),
       COALESCE(o."closedAt", o."lastActivityAt"), COALESCE(o."closedAt", o."lastActivityAt"), COALESCE(o."closedAt", o."lastActivityAt")
FROM "Opportunity" o
JOIN "OpportunityReply" r ON r."opportunityId" = o."id" AND r."status" = 'picked'
WHERE o."status" = 'completed'
ON CONFLICT DO NOTHING;

-- Feedback hangs off the past work record, so it isn't only for ABRI jobs.
ALTER TABLE "Feedback" ADD COLUMN "entryId" TEXT;
UPDATE "Feedback" f SET "entryId" = e."id" FROM "PortfolioEntry" e WHERE e."opportunityId" = f."opportunityId";
ALTER TABLE "Feedback" ALTER COLUMN "entryId" SET NOT NULL;
ALTER TABLE "Feedback" ALTER COLUMN "opportunityId" DROP NOT NULL;
DROP INDEX "Feedback_opportunityId_fromBusinessId_key";
CREATE UNIQUE INDEX "Feedback_entryId_fromBusinessId_key" ON "Feedback"("entryId", "fromBusinessId");
CREATE INDEX "Feedback_opportunityId_idx" ON "Feedback"("opportunityId");
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "PortfolioEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "WorkPhoto" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkPhoto_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "WorkPhoto_entryId_businessId_idx" ON "WorkPhoto"("entryId", "businessId");
ALTER TABLE "WorkPhoto" ADD CONSTRAINT "WorkPhoto_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "PortfolioEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkPhoto" ADD CONSTRAINT "WorkPhoto_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- People who asked not to be invited again.
CREATE TABLE "EmailOptOut" (
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailOptOut_pkey" PRIMARY KEY ("email")
);
