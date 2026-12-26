import { prisma } from "../prisma.js";
import { effectiveMembershipTier } from "./membershipExpiry.js";
import { MEMBERSHIP_TIER_RANK } from "./entitlements.js";

// How much a business may DO on each plan. Free sees everything and acts a
// little: enough to find out that replying to a post wins work, and not
// enough to run on. entitlements.js answers "may they at all", this answers
// "how many", and endorsementCap.js is the older, separate cap on
// endorsements.
//
// Never limited, because they finish something already started or protect
// somebody: accepting a request, a card tap, choosing a business, marking
// work completed, reviewing, withdrawing, closing and reporting.
//
// acceptedEndorsements is a total, not a monthly allowance: how many can be
// published on the profile at once. One more still arrives and can be read,
// declined or reported. A business that drops to Free keeps what it has.
//
// null is no limit. The pricing table repeats these numbers
// (frontend/src/lib/membershipTiers.js); change both together.
const LIMITS = {
  replies: { free: 2, plus: 20, pro: null, enterprise: null },
  openPosts: { free: 1, plus: null, pro: null, enterprise: null },
  requests: { free: 5, plus: null, pro: null, enterprise: null },
  // Emails asking someone outside ABRI to confirm past work. The same on
  // every plan: it stops spam, it isn't something to sell.
  workInvites: { free: 10, plus: 10, pro: 10, enterprise: 10 },
  acceptedEndorsements: { free: 2, plus: null, pro: null, enterprise: null },
};

// Counted from their own rows; the rest are monthly, from UsageEvent.
const STANDING = new Set(["openPosts", "acceptedEndorsements"]);

const TIER_NAME = { free: "Free", plus: "Plus", pro: "Pro", enterprise: "Enterprise" };

// The start of this calendar month and the next, in Malaysia (UTC+8, no
// daylight saving). A calendar month because the message says "this month"
// and a member can be told the day it resets.
const MYT_MS = 8 * 60 * 60 * 1000;
function monthBounds(now = new Date()) {
  const local = new Date(now.getTime() + MYT_MS);
  const at = (m) => new Date(Date.UTC(local.getUTCFullYear(), m, 1) - MYT_MS);
  return { start: at(local.getUTCMonth()), next: at(local.getUTCMonth() + 1) };
}

function limitFor(business, kind) {
  const tier = effectiveMembershipTier(business);
  const limits = LIMITS[kind];
  if (Object.hasOwn(limits, tier)) return limits[tier];
  // Same call as endorsementCap.js: bad data gets the strictest limit, which
  // somebody will complain about, rather than none, which nobody will notice.
  console.warn(`[limits] Unknown membershipTier ${JSON.stringify(tier)}, using Free's limits.`);
  return limits.free;
}

// Replies and requests are counted from UsageEvent rather than their own
// rows, because withdrawing deletes those and would hand the allowance back.
function countUsed(client, businessId, kind) {
  if (kind === "openPosts") {
    return client.opportunity.count({ where: { postedById: businessId, status: "open" } });
  }
  if (kind === "acceptedEndorsements") {
    return client.endorsement.count({ where: { toBusinessId: businessId, status: "published" } });
  }
  return client.usageEvent.count({ where: { businessId, kind, createdAt: { gte: monthBounds().start } } });
}

const resetDay = () =>
  monthBounds().next.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kuala_Lumpur" });

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function limitMessage(kind, tier, max, next) {
  const nextMax = next && LIMITS[kind][next];
  const upsell = next ? ` ${TIER_NAME[next]} ${nextMax === null ? "has no limit" : `gives you ${nextMax}`}.` : "";
  const free = tier === "free" ? "free " : "";
  if (kind === "openPosts") {
    return `You can have ${plural(max, "post", "posts")} open at a time on ${TIER_NAME[tier]}. Close it or choose a business first.${upsell}`;
  }
  if (kind === "acceptedEndorsements") {
    return `You've accepted ${plural(max, "endorsement", "endorsements")}, the most on ${TIER_NAME[tier]}.${upsell}`;
  }
  if (kind === "workInvites") {
    return `You've sent ${max} invitations this month, the most we allow. You can send more from ${resetDay()}.`;
  }
  const what = kind === "replies" ? ["reply", "replies"] : ["connection request", "connection requests"];
  return `You've used your ${max} ${free}${what[max === 1 ? 0 : 1]} this month.${upsell} Yours start again on ${resetDay()}.`;
}

// What a business at its limit is told, and the first plan that gives more.
function blockedBy(business, kind, max) {
  const tier = effectiveMembershipTier(business);
  const next = Object.keys(LIMITS[kind]).find(
    (t) =>
      MEMBERSHIP_TIER_RANK[t] > (MEMBERSHIP_TIER_RANK[tier] ?? 0) &&
      (LIMITS[kind][t] === null || LIMITS[kind][t] > max),
  );
  return { message: limitMessage(kind, tier, max, next), requiredMembershipTier: next };
}

function refuse(business, kind, max) {
  const { message, requiredMembershipTier } = blockedBy(business, kind, max);
  throw Object.assign(new Error(message), { status: 402, requiredMembershipTier });
}

// Whether this business already spent one on that subject this month, so
// doing it again costs nothing.
async function alreadySpent(client, businessId, kind, subjectId) {
  const found = await client.usageEvent.findFirst({
    where: { businessId, kind, subjectId, createdAt: { gte: monthBounds().start } },
    select: { id: true },
  });
  return Boolean(found);
}

// Throws a 402 when the business is at its limit; otherwise notes the use.
// Call it inside the transaction that does the thing: the row lock makes two
// clicks at once queue up instead of both seeing one left. (NO KEY UPDATE:
// inserting a reply already holds a weaker lock on the business through its
// foreign key, and a full FOR UPDATE would deadlock two of them.)
//   subjectId: the post or business it is about. Withdrawing and trying the
//   same one again in the same month is still one use.
async function spend(tx, business, kind, subjectId = null) {
  const max = limitFor(business, kind);
  if (max !== null) await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${business.id} FOR NO KEY UPDATE`;

  const metered = !STANDING.has(kind);
  if (metered && (await alreadySpent(tx, business.id, kind, subjectId))) return;
  if (max !== null && (await countUsed(tx, business.id, kind)) >= max) {
    refuse(business, kind, max);
  }
  if (metered) await tx.usageEvent.create({ data: { businessId: business.id, kind, subjectId } });
}

// The same refusal without spending anything.
async function assertRoom(business, kind) {
  const max = limitFor(business, kind);
  if (max !== null && (await countUsed(prisma, business.id, kind)) >= max) refuse(business, kind, max);
}

// What the owner's own screens show: { replies: { used, max, blocked }, … ,
// resetsAt }. blocked is null, or what to say when they reach for one more.
async function usageFor(business) {
  const kinds = Object.keys(LIMITS);
  const used = await Promise.all(kinds.map((kind) => countUsed(prisma, business.id, kind)));
  return {
    ...Object.fromEntries(
      kinds.map((kind, i) => {
        const max = limitFor(business, kind);
        const blocked = max !== null && used[i] >= max ? blockedBy(business, kind, max) : null;
        return [kind, { used: used[i], max, blocked }];
      }),
    ),
    resetsAt: monthBounds().next,
  };
}

export { LIMITS, TIER_NAME, spend, assertRoom, alreadySpent, usageFor, monthBounds };
