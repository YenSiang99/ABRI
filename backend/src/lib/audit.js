// The audit trail (model AuditLog): who changed what on whose business or
// account, from what to what, when and why. Read by admins on the Activity
// page; nothing in the app edits or deletes an entry.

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
//   actor:   an admin's Account, "system" (a rule or timer), or "script"
//   changes: { field: [before, after] }, as diff() makes
function audit(client, { actor, action, business = null, account = null, changes = null, reason = null }) {
  const who =
    typeof actor === "string"
      ? { actorType: actor, actorName: actor === "script" ? "Server script" : "ABRI" }
      : { actorType: "admin", actorId: actor.id, actorName: actor.name };
  return client.auditLog.create({
    data: {
      ...who,
      action,
      businessId: business?.id,
      businessName: business?.name,
      accountId: account?.id,
      accountEmail: account?.email,
      changes: changes
        ? Object.fromEntries(Object.entries(changes).map(([k, [a, b]]) => [k, [plain(a), plain(b)]]))
        : undefined,
      reason,
    },
  });
}

export { audit, diff, requireReason };
