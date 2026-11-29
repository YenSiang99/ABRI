import { randomBytes } from "node:crypto";
import { prisma } from "../prisma.js";

// A business's NFC card / QR link — abri.asia/c/<token>. The token is the
// proof of a tap (see the Card model in schema.prisma); the business id is
// public and never is.

// 16 random bytes = 128 bits, base64url so it drops into a URL as-is: 22
// characters, small enough for the cheapest NFC tags. Never derived from
// the business, a counter or a timestamp — anything derivable is guessable.
function generateCardToken() {
  return randomBytes(16).toString("base64url");
}

// Same shape a client can sanity-check before calling the server; anything
// else is not a token we minted, so it is not looked up at all.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

// The business's active card, minted on first ask. Lazily, because a card is
// only needed once someone is about to print or program one, and minting
// 200k tokens for unclaimed listings would be 200k links nobody holds.
async function activeCardFor(businessId) {
  const existing = await prisma.card.findFirst({
    where: { businessId, revokedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return existing;
  return prisma.card.create({ data: { businessId, token: generateCardToken() } });
}

// The active card a token belongs to, or null. Unknown, malformed and revoked
// all answer the same null: a caller has no business learning which tokens
// once existed.
async function resolveCard(token) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const card = await prisma.card.findUnique({ where: { token } });
  if (!card || card.revokedAt) return null;
  return card;
}

// Revokes every active card for the business and mints a new one, in one
// transaction, so there is never a moment with two live tokens or none.
// The answer to a leaked link; the old card stops working immediately, and
// connects queued off it are dropped at consume time.
async function reissueCard(businessId) {
  return prisma.$transaction(async (tx) => {
    await tx.card.updateMany({ where: { businessId, revokedAt: null }, data: { revokedAt: new Date() } });
    return tx.card.create({ data: { businessId, token: generateCardToken() } });
  });
}

function cardUrl(card) {
  return `${process.env.FRONTEND_URL ?? ""}/c/${card.token}`;
}

function serializeCard(card) {
  return { token: card.token, url: cardUrl(card), createdAt: card.createdAt };
}

export { generateCardToken, activeCardFor, resolveCard, reissueCard, serializeCard };
