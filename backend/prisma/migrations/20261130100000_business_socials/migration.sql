-- Social profile links an owner can add. See schema.prisma.
ALTER TABLE "Business" ADD COLUMN "linkedin" TEXT;
ALTER TABLE "Business" ADD COLUMN "facebook" TEXT;
ALTER TABLE "Business" ADD COLUMN "instagram" TEXT;
ALTER TABLE "Business" ADD COLUMN "tiktok" TEXT;
