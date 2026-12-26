import { Router } from "express";

import { prisma } from "../prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { DISPUTE_REASONS } from "../lib/feedback.js";

// What a business can do with feedback about it. It's read with the job it's
// about (GET /portfolio/for/:businessId) and written from there or from the
// opportunity (lib/feedback.js leaveFeedback).

const router = Router();

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

const ownsBusiness = (account, businessId) =>
  Boolean(account) && account.businessId === businessId && account.claimStatus === "approved";

async function loadReceived(req) {
  const feedback = await prisma.feedback.findUnique({ where: { id: req.params.id } });
  if (!feedback) fail(404, "Feedback not found.");
  if (!ownsBusiness(req.account, feedback.toBusinessId)) fail(403, "Only the business this is about can do that.");
  return feedback;
}

// Off the public profile, or back on it. The record itself never changes.
for (const [path, hide] of [["hide", true], ["show", false]]) {
  router.post(
    `/:id/${path}`,
    requireAuth,
    asyncHandler(async (req, res) => {
      const feedback = await loadReceived(req);
      if (feedback.status !== "published") fail(400, "This feedback isn't on your profile.");
      await prisma.feedback.update({ where: { id: feedback.id }, data: { hiddenAt: hide ? new Date() : null } });
      res.json({ ok: true });
    }),
  );
}

// "This isn't right": off the profile while ABRI looks at it, then an admin
// puts it back or takes it down for good. One ruling each.
router.post(
  "/:id/dispute",
  requireAuth,
  asyncHandler(async (req, res) => {
    const feedback = await loadReceived(req);
    if (feedback.decidedAt) fail(409, "ABRI has already looked at this one. You can still hide it.");
    if (feedback.status !== "published") fail(409, "ABRI is already looking at this.");
    const reason = String(req.body?.reason ?? "");
    if (!DISPUTE_REASONS.has(reason)) fail(400, "Pick a reason.");
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) : "";
    await prisma.feedback.update({
      where: { id: feedback.id },
      data: { status: "disputed", disputedAt: new Date(), disputeReason: reason, disputeNote: note || null },
    });
    res.json({ ok: true });
  }),
);

export { router as feedbackRouter };
