import { Router } from "express";

import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { can } from "../lib/entitlements.js";
import { activeCardFor, reissueCard, resolveCard, serializeCard } from "../lib/cards.js";

// NFC card / QR links, abri.asia/c/<token>. See the Card model in
// schema.prisma for why the token, not the business id, is the evidence of a
// tap.
const router = Router();

// The owner's own card. Same load-bearing approved check as PATCH
// /businesses/me: a pending claimant has a businessId and does not own it,
// and a card link is a way to be auto-connected to that business.
async function loadOwnCardBusiness(req, res) {
  if (!req.account.businessId || req.account.claimStatus !== "approved") {
    res.status(403).json({ error: "Your claim on this business hasn't been approved yet." });
    return null;
  }
  const business = await prisma.business.findUnique({ where: { id: req.account.businessId } });
  if (!business) {
    res.status(403).json({ error: "Your account isn't attached to a business yet." });
    return null;
  }
  if (!can(business, "nfcCard")) {
    res.status(403).json({ error: "Your plan doesn't include an ABRI card." });
    return null;
  }
  return business;
}

// Declared before /:token so "me" is never looked up as a token (it couldn't
// match one anyway — resolveCard checks the shape — but order states it).
router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const business = await loadOwnCardBusiness(req, res);
    if (!business) return;
    res.json({ card: serializeCard(await activeCardFor(business.id)) });
  }),
);

// A leaked link's answer: the old card stops working now.
router.post(
  "/me/reissue",
  requireAuth,
  asyncHandler(async (req, res) => {
    const business = await loadOwnCardBusiness(req, res);
    if (!business) return;
    res.json({ card: serializeCard(await reissueCard(business.id)) });
  }),
);

// Public: what a tap opens. Answers only the business id, which is public
// anyway; the page then loads the profile through GET /businesses/:id like
// any other visit, so a card shows exactly what the profile shows. Unknown
// and revoked tokens are one 404.
//
// Rate-limited because it is public and the one place tokens are tested.
// 128 random bits can't be enumerated at any rate; this is friction against
// trying, not the protection itself.
router.get(
  "/:token",
  rateLimit({ windowMs: 60 * 1000, max: 30, message: "Too many card lookups. Wait a minute and try again." }),
  asyncHandler(async (req, res) => {
    const card = await resolveCard(req.params.token);
    if (!card) return res.status(404).json({ error: "This card isn't active." });
    res.json({ businessId: card.businessId });
  }),
);

export { router as cardRouter };
