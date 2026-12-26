import { randomBytes } from "node:crypto";
import { prisma } from "../prisma.js";
import { imageVersion } from "./accountPhoto.js";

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
//
// `accountId` is the owner asking, who becomes the person on the card. An
// admin asks without one, which leaves the holder as it is.
async function activeCardFor(businessId, accountId = null) {
  const existing = await prisma.card.findFirst({
    where: { businessId, revokedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (existing) {
    if (accountId && existing.accountId !== accountId) {
      return prisma.card.update({ where: { id: existing.id }, data: { accountId } });
    }
    return existing;
  }
  return prisma.card.create({ data: { businessId, accountId, token: generateCardToken() } });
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
//
// Without an `accountId` (an admin reissuing) the new card keeps the old
// one's holder.
// `log(tx)` writes the activity entry with it.
async function reissueCard(businessId, accountId, log) {
  return prisma.$transaction(async (tx) => {
    const previous = await tx.card.findFirst({
      where: { businessId, revokedAt: null },
      orderBy: { createdAt: "desc" },
    });
    await tx.card.updateMany({ where: { businessId, revokedAt: null }, data: { revokedAt: new Date() } });
    await log(tx);
    return tx.card.create({
      data: { businessId, accountId: accountId ?? previous?.accountId ?? null, token: generateCardToken() },
    });
  });
}

// The person a card shows: its holder while they are still the business's
// approved owner, else the business's earliest approved owner, else null (an
// unclaimed listing, or an owner who has left). Re-checked on every tap, so a
// card never keeps showing someone who no longer speaks for the business.
async function cardHolderAccount(card) {
  const approved = { businessId: card.businessId, claimStatus: "approved" };
  return (
    (card.accountId && (await prisma.account.findFirst({ where: { id: card.accountId, ...approved } }))) ||
    (await prisma.account.findFirst({ where: approved, orderBy: { createdAt: "asc" } }))
  );
}

// What a tap is told about that person. `photoUrl` and `bannerUrl` only when
// they added them.
async function cardHolder(card) {
  const account = await cardHolderAccount(card);
  if (!account) return null;
  const person = { name: account.name, role: account.role };
  if (account.photoKey) person.photoUrl = `/cards/${card.token}/photo?v=${imageVersion(account, "photo")}`;
  if (account.bannerKey) person.bannerUrl = `/cards/${card.token}/banner?v=${imageVersion(account, "banner")}`;
  return person;
}

// ── vCard (.vcf) ────────────────────────────────────────────────────────────
// What "Save contact" downloads. Served as text/vcard from a real URL (not a
// blob), which is what makes iPhone Safari open its "Create New Contact"
// sheet and Android hand it to Contacts; a desktop browser saves the .vcf.
// vCard 3.0, because it is the version every phone and Outlook reads.

// RFC 6350 §3.4: backslash, comma, semicolon and newlines are escaped.
function vEscape(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/\n|\r\n?/g, "\\n").replace(/([,;])/g, "\\$1");
}

// Lines over 75 octets fold onto continuation lines starting with a space.
// Counted in UTF-8 bytes and never splitting a character, since names here
// are often not ASCII.
function vFold(line) {
  const out = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += n;
  }
  out.push(current);
  return out.join("\r\n ");
}

// Malaysian numbers are stored in several shapes ("012-345 6789",
// "60123456789", "+60 3-1234 5678"). A contact wants one a phone can dial
// from anywhere: +60 and digits.
function dialable(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("60")) return `+${digits}`;
  if (digits.startsWith("0")) return `+60${digits.slice(1)}`;
  return digits || null;
}

// The WhatsApp number a card offers: the business's own, else its phone when
// that is a Malaysian mobile (01x…, or 601x… with the country code), since in
// Malaysia a mobile number is nearly always on WhatsApp. A landline never is.
// Bare digits with the country code, as wa.me wants them.
function cardWhatsapp(business) {
  if (business.whatsapp) return business.whatsapp.replace(/\D/g, "");
  let digits = String(business.phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `60${digits.slice(1)}`;
  return /^601\d{8,9}$/.test(digits) ? digits : null;
}

const SOCIAL_FIELDS = ["linkedin", "facebook", "instagram", "tiktok"];

// `person` is cardHolder's answer or null; `business` the raw row; `url` the
// card link, kept on the contact so it leads back to ABRI.
function buildVCard({ person, business, url }) {
  const lines = ["BEGIN:VCARD", "VERSION:3.0"];
  if (person) {
    // The whole name as the given name, unsplit. "Tan Wei Ming" puts the
    // family name first and "Ahmad bin Ali" has none, so any split guesses
    // wrong for many Malaysians; unsplit, every phone shows it as written.
    lines.push(`N:;${vEscape(person.name.trim())};;;`);
    lines.push(`FN:${vEscape(person.name)}`);
    if (person.role) lines.push(`TITLE:${vEscape(person.role)}`);
    lines.push(`ORG:${vEscape(business.name)}`);
  } else {
    // A company contact: phones show it as the business, not as a person.
    lines.push(`N:;;;;`, `FN:${vEscape(business.name)}`, `ORG:${vEscape(business.name)}`, "X-ABShowAs:COMPANY");
  }
  const phone = dialable(business.phone);
  const whatsapp = dialable(cardWhatsapp(business));
  if (phone) lines.push(`TEL;TYPE=WORK,VOICE:${phone}`);
  if (whatsapp && whatsapp !== phone) lines.push(`TEL;TYPE=CELL:${whatsapp}`);
  if (business.email) lines.push(`EMAIL;TYPE=WORK,INTERNET:${vEscape(business.email)}`);
  if (business.website) {
    const site = /^https?:\/\//i.test(business.website) ? business.website : `https://${business.website}`;
    lines.push(`URL;TYPE=WORK:${vEscape(site)}`);
  }
  // iPhone and Android contacts both show X-SOCIALPROFILE as the platform's
  // own row.
  for (const field of SOCIAL_FIELDS) {
    if (business[field]) lines.push(`X-SOCIALPROFILE;TYPE=${field}:${vEscape(business[field])}`);
  }
  if (business.address) lines.push(`ADR;TYPE=WORK:;;${vEscape(business.address)};;;;Malaysia`);
  lines.push(`NOTE:${vEscape(`${business.category} · ${business.location}. Saved from ABRI: ${url}`)}`);
  lines.push("END:VCARD");
  return lines.map(vFold).join("\r\n") + "\r\n";
}

// A safe filename: the person's name, else the business's.
function vCardFilename({ person, business }) {
  const base = (person?.name ?? business.name).replace(/[^\p{L}\p{N} .-]+/gu, "").trim() || "contact";
  return `${base}.vcf`;
}

function cardUrl(card) {
  return `${process.env.FRONTEND_URL ?? ""}/c/${card.token}`;
}

function serializeCard(card) {
  return { token: card.token, url: cardUrl(card), createdAt: card.createdAt };
}

export {
  generateCardToken,
  activeCardFor,
  resolveCard,
  reissueCard,
  serializeCard,
  cardUrl,
  cardHolder,
  cardHolderAccount,
  buildVCard,
  vCardFilename,
  dialable,
  cardWhatsapp,
};
