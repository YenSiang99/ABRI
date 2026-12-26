import { Router } from "express";

import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { auditMember } from "../lib/audit.js";
import { can } from "../lib/entitlements.js";
import { requireVerified } from "../lib/verificationGate.js";
import {
  activeCardFor,
  buildVCard,
  cardHolder,
  cardHolderAccount,
  cardUrl,
  cardWhatsapp,
  reissueCard,
  resolveCard,
  serializeCard,
  vCardFilename,
} from "../lib/cards.js";
import { sendStoredImage } from "../lib/imageResponse.js";
import { ACCOUNT_IMAGES, ACCOUNT_IMAGE_KINDS } from "../lib/accountPhoto.js";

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
  requireVerified(business, "get your card");
  if (!can(business, "nfcCard")) {
    res.status(402).json({ error: "The printed card comes with Plus.", requiredMembershipTier: "plus" });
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
    res.json({ card: serializeCard(await activeCardFor(business.id, req.account.id)) });
  }),
);

// A leaked link's answer: the old card stops working now.
router.post(
  "/me/reissue",
  requireAuth,
  asyncHandler(async (req, res) => {
    const business = await loadOwnCardBusiness(req, res);
    if (!business) return;
    const card = await reissueCard(business.id, req.account.id, (tx) => auditMember(tx, req.account, business, "card.reissued"));
    res.json({ card: serializeCard(card) });
  }),
);

// Public: what a tap opens. Answers the business id (public anyway; the page
// loads the profile through GET /businesses/:id like any other visit, which
// brings the public links: website, socials, address), the person whose card
// it is, and the business's members-only contact details.
//
// The contacts are here, to anyone holding the token, although the profile
// shows them only to logged-in members: a business card exists to hand them
// over, and holding the token means the owner handed you the card. Unknown
// and revoked tokens are one 404, so nothing leaks without a live card.
//
// Rate-limited because it is public and the one place tokens are tested.
// 128 random bits can't be enumerated at any rate; this is friction against
// trying, not the protection itself.
const lookupLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: "Too many card lookups. Wait a minute and try again.",
});

async function loadTappedCard(req, res) {
  const card = await resolveCard(req.params.token);
  if (!card) {
    res.status(404).json({ error: "This card isn't active." });
    return null;
  }
  const business = await prisma.business.findUnique({ where: { id: card.businessId } });
  return { card, business, person: await cardHolder(card) };
}

router.get(
  "/:token",
  lookupLimit,
  asyncHandler(async (req, res) => {
    const tapped = await loadTappedCard(req, res);
    if (!tapped) return;
    const { card, business, person } = tapped;
    res.json({
      businessId: card.businessId,
      person,
      contact: {
        phone: business.phone ?? null,
        // The business's WhatsApp, or its mobile number (cardWhatsapp).
        whatsapp: cardWhatsapp(business),
        email: business.email ?? null,
        website: business.website ?? null,
      },
    });
  }),
);

// The photo and banner of the person whose card it is. Same terms as the rest of the
// card: whoever holds a live token sees it, and a replaced card or an owner
// who has left is a 404. "private" so no shared cache keeps a face around
// after that. Its own limit, so a tap (card + photo) isn't charged twice.
const photoLimit = rateLimit({ windowMs: 60 * 1000, max: 60, message: "Too many requests. Wait a minute and try again." });

for (const kind of ACCOUNT_IMAGE_KINDS) {
  router.get(
    `/:token/${kind}`,
    photoLimit,
    asyncHandler(async (req, res) => {
      const card = await resolveCard(req.params.token);
      const account = card && (await cardHolderAccount(card));
      await sendStoredImage(res, account?.[ACCOUNT_IMAGES[kind].keyField], "private, max-age=3600");
    }),
  );
}

// "Save contact": the card as a vCard. A plain GET on a real URL so a phone's
// browser hands it straight to Contacts (see buildVCard in lib/cards.js).
router.get(
  "/:token/contact.vcf",
  lookupLimit,
  asyncHandler(async (req, res) => {
    const tapped = await loadTappedCard(req, res);
    if (!tapped) return;
    const { card, business, person } = tapped;
    const filename = vCardFilename({ person, business });
    // iPhone Safari opens its "Create New Contact" sheet for a vCard shown
    // inline; as an attachment it asks to download it to Files first.
    // Android and desktop browsers want the attachment: Android hands the
    // download to Contacts, a computer saves the .vcf.
    const inline = /iPhone|iPad|iPod/.test(req.get("user-agent") ?? "");
    res.set({
      "Content-Type": "text/vcard; charset=utf-8",
      // ASCII fallback plus the UTF-8 name, for names that aren't ASCII.
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    });
    res.send(buildVCard({ person, business, url: cardUrl(card) }));
  }),
);

export { router as cardRouter };
