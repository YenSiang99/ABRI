import { prisma } from "../prisma.js";

// The audit trail (model AuditLog): who changed what on whose business or
// account, from what to what, when and why. Read by admins on the Activity
// page; nothing in the app edits an entry, and only sweepOldAudit deletes one.
//
// WHAT GOES IN: anything somebody may later ask "who did this, and why?"
// about, so what affects trust, money, access or another business. Not views,
// searches, follows or pictures. And never the private words themselves: a
// reply, a report or a dispute is recorded as sent, not quoted; no emails of
// people outside ABRI, no passwords, codes or file names.

const REASON_MIN = 5;
const REASON_MAX = 300;

// The reason an admin typed for a change that takes something away from a
// member or changes what they pay for. Refuses the request without one.
function requireReason(req) {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (reason.length < REASON_MIN) {
    throw Object.assign(new Error("Say why, in a few words. It's kept in the activity log."), { status: 400 });
  }
  return reason.slice(0, REASON_MAX);
}

const plain = (value) => (value instanceof Date ? value.toISOString() : (value ?? null));

// { field: [before, after] } for the fields that differ, or null if none do.
function diff(before, after, fields) {
  const changed = fields
    .map((f) => [f, [plain(before[f]), plain(after[f])]])
    .filter(([, [a, b]]) => JSON.stringify(a) !== JSON.stringify(b));
  return changed.length ? Object.fromEntries(changed) : null;
}

// Returns an unawaited Prisma promise, so it can sit in the same
// $transaction([...]) as the change it records, or be awaited on its own.
//   actor:   an admin's Account, "system" (a rule or timer), "script", or
//            "guest" (somebody holding an emailed link, not logged in)
//   other:   the second business involved, { id, name }
//   about:   the title of the opportunity or job
//   changes: { field: [before, after] }, as diff() makes
const ACTOR_NAME = { system: "ABRI", script: "Server script", guest: "Someone with the emailed link" };

function audit(client, { actor, actorType = "admin", action, business = null, other = null, account = null, about = null, changes = null, reason = null }) {
  const who =
    typeof actor === "string"
      ? { actorType: actor, actorName: ACTOR_NAME[actor] }
      : { actorType, actorId: actor.id, actorName: actor.name };
  return client.auditLog.create({
    data: {
      ...who,
      action,
      businessId: business?.id,
      businessName: business?.name,
      accountId: account?.id,
      accountEmail: account?.email,
      otherBusinessId: other?.id,
      otherBusinessName: other?.name,
      about,
      changes: changes
        ? Object.fromEntries(Object.entries(changes).map(([k, [a, b]]) => [k, [plain(a), plain(b)]]))
        : undefined,
      reason,
    },
  });
}

// Something a member did as their business.
const auditMember = (client, account, business, action, rest = {}) =>
  audit(client, { actor: account, actorType: "member", action, business, ...rest });

// Something somebody did to their own login, filed under their business too.
async function auditAccount(client, account, action, changes = null) {
  const business =
    account.businessId && account.claimStatus === "approved"
      ? await client.business.findUnique({ where: { id: account.businessId }, select: { id: true, name: true } })
      : null;
  return audit(client, { actor: account, actorType: account.isAdmin ? "admin" : "member", action, business, account, changes });
}

// How long entries are kept. Day-to-day dealings between members go sooner
// than who owned, verified, paid for or changed what.
const KEEP_YEARS = 7;
const KEEP_DEALINGS_YEARS = 2;
const DEALINGS = ["opportunity.", "work.", "connection.", "endorsement.", "feedback.", "problem."];

async function sweepOldAudit(now = new Date()) {
  const yearsAgo = (n) => {
    const d = new Date(now);
    d.setFullYear(d.getFullYear() - n);
    return d;
  };
  const { count } = await prisma.auditLog.deleteMany({
    where: {
      OR: [
        { at: { lt: yearsAgo(KEEP_YEARS) } },
        {
          at: { lt: yearsAgo(KEEP_DEALINGS_YEARS) },
          actorType: { in: ["member", "guest"] },
          OR: DEALINGS.map((area) => ({ action: { startsWith: area } })),
        },
      ],
    },
  });
  if (count) console.log(`[audit] ${count} old entries removed`);
  return count;
}

export { audit, auditAccount, auditMember, diff, requireReason, sweepOldAudit };
