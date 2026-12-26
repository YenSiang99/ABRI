-- The activity log also holds what members do: which other business an action
-- involved, and the job or opportunity it was about. Additive.
ALTER TABLE "AuditLog"
  ADD COLUMN "otherBusinessId" TEXT,
  ADD COLUMN "otherBusinessName" TEXT,
  ADD COLUMN "about" TEXT;

CREATE INDEX "AuditLog_otherBusinessId_at_idx" ON "AuditLog"("otherBusinessId", "at");
CREATE INDEX "AuditLog_actorType_at_idx" ON "AuditLog"("actorType", "at");
