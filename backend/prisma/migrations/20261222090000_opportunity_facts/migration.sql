-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "budget" TEXT,
ADD COLUMN     "engagement" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "requirements" TEXT,
ADD COLUMN     "timing" TEXT,
ADD COLUMN     "workMode" TEXT;

-- Guided posts (Dec 2026) wrote budget and timing as "Budget: …" and
-- "Timing: …" lines at the end of `detail`. Move them into their columns and
-- out of the text, so they aren't shown twice.
UPDATE "Opportunity"
SET "budget" = substring("detail" from E'\\nBudget: ([^\\n]+)'),
    "timing" = substring("detail" from E'\\nTiming: ([^\\n]+)'),
    "detail" = regexp_replace("detail", E'\\n?\\n(Budget|Timing): [^\\n]*', '', 'g')
WHERE "detail" LIKE E'%What we need\n%'
  AND ("detail" LIKE E'%\nBudget: %' OR "detail" LIKE E'%\nTiming: %');
