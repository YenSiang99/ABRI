-- What a member tells us about their business when they first open the app.
CREATE TABLE "BusinessAnswers" (
  "businessId" TEXT NOT NULL,
  "category" TEXT,
  "teamSize" TEXT,
  "sellsTo" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "goals" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "lookingFor" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "doneAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessAnswers_pkey" PRIMARY KEY ("businessId")
);
ALTER TABLE "BusinessAnswers" ADD CONSTRAINT "BusinessAnswers_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
