-- Card: a business's NFC/QR link, abri.asia/c/<token>. See schema.prisma.
CREATE TABLE "Card" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "Card_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Card_token_key" ON "Card"("token");
CREATE INDEX "Card_businessId_idx" ON "Card"("businessId");

ALTER TABLE "Card" ADD CONSTRAINT "Card_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A queued tap now has to name the card it came from. Rows queued before
-- cards existed rest on a typed business id, which is exactly the evidence
-- this migration stops trusting, so they are dropped rather than backfilled.
DELETE FROM "DeferredConnection";

ALTER TABLE "DeferredConnection" ADD COLUMN "cardId" TEXT NOT NULL;

ALTER TABLE "DeferredConnection" ADD CONSTRAINT "DeferredConnection_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Card"("id") ON DELETE CASCADE ON UPDATE CASCADE;
