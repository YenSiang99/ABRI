-- Feedback on a completed opportunity, from each side, replacing star reviews
-- (the Review table and its rows are kept). Plus private problem reports.
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "fromBusinessId" TEXT NOT NULL,
    "toBusinessId" TEXT NOT NULL,
    "fromRole" TEXT NOT NULL,
    "jobNumber" INTEGER NOT NULL DEFAULT 1,
    "tags" TEXT[] NOT NULL,
    "comment" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'published',
    "toneNote" TEXT,
    "hiddenAt" TIMESTAMP(3),
    "disputedAt" TIMESTAMP(3),
    "disputeReason" TEXT,
    "disputeNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Feedback_opportunityId_fromBusinessId_key" ON "Feedback"("opportunityId", "fromBusinessId");
CREATE INDEX "Feedback_toBusinessId_status_idx" ON "Feedback"("toBusinessId", "status");
CREATE INDEX "Feedback_status_idx" ON "Feedback"("status");
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_fromBusinessId_fkey" FOREIGN KEY ("fromBusinessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_toBusinessId_fkey" FOREIGN KEY ("toBusinessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ProblemReport" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "fromBusinessId" TEXT NOT NULL,
    "againstBusinessId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "adminNote" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProblemReport_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProblemReport_opportunityId_fromBusinessId_key" ON "ProblemReport"("opportunityId", "fromBusinessId");
CREATE INDEX "ProblemReport_status_createdAt_idx" ON "ProblemReport"("status", "createdAt");
CREATE INDEX "ProblemReport_againstBusinessId_idx" ON "ProblemReport"("againstBusinessId");
ALTER TABLE "ProblemReport" ADD CONSTRAINT "ProblemReport_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProblemReport" ADD CONSTRAINT "ProblemReport_fromBusinessId_fkey" FOREIGN KEY ("fromBusinessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProblemReport" ADD CONSTRAINT "ProblemReport_againstBusinessId_fkey" FOREIGN KEY ("againstBusinessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
