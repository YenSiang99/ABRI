-- AlterTable
ALTER TABLE "OpportunityReply" ADD COLUMN     "canStart" TEXT,
ADD COLUMN     "portfolioEntryIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "price" TEXT;

-- CreateTable
CREATE TABLE "ReplyAttachment" (
    "id" TEXT NOT NULL,
    "replyId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReplyAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReplyAttachment_replyId_idx" ON "ReplyAttachment"("replyId");

-- AddForeignKey
ALTER TABLE "ReplyAttachment" ADD CONSTRAINT "ReplyAttachment_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "OpportunityReply"("id") ON DELETE CASCADE ON UPDATE CASCADE;
