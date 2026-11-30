-- Card.accountId: the person whose name the card carries. See schema.prisma.
ALTER TABLE "Card" ADD COLUMN "accountId" TEXT;

CREATE INDEX "Card_accountId_idx" ON "Card"("accountId");

ALTER TABLE "Card" ADD CONSTRAINT "Card_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing cards go to their business's approved owner (the earliest, if
-- there were ever more than one).
UPDATE "Card" c SET "accountId" = (
  SELECT a."id" FROM "Account" a
  WHERE a."businessId" = c."businessId" AND a."claimStatus" = 'approved'
  ORDER BY a."createdAt" ASC LIMIT 1
);
