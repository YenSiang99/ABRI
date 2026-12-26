// The admin activity log (lib/audit.js): every admin change is written down,
// the ones that take something from a member refuse without a reason, and an
// entry outlives what it is about. Its own e2e-audit-* businesses and
// accounts, cleared at its start and end.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

process.env.DATABASE_URL = TEST_DATABASE_URL;
const { sweepExpiredMemberships } = await import("../src/lib/membershipExpiry.js");

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-audit-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

async function login(email) {
  const r = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD }) });
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (path, method = "GET", body) => {
    const res = await fetch(`${API}${path}`, { method, headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}
async function clear() {
  const mine = { startsWith: P };
  await db.auditLog.deleteMany({ where: { OR: [{ businessId: mine }, { accountEmail: mine }] } });
  await db.networkEvent.deleteMany({ where: { subjectBusinessId: mine } });
  await db.activityEvent.deleteMany({ where: { businessId: mine } });
  await db.account.deleteMany({ where: { email: mine } });
  await db.business.deleteMany({ where: { id: mine } });
}
await clear();
const base = { phone: "60120000000", role: "Director", passwordHash: await hashPassword(PASSWORD), emailVerified: true };
await db.account.create({ data: { ...base, email: `${P}admin@e2e.test`, name: "Ada Audit", isAdmin: true } });
const shop = await db.business.create({ data: { id: `${P}shop`, name: "E2E Audit Shop", category: "Law", location: "Petaling Jaya", verificationLevel: "L2" } });
const owner = await db.account.create({ data: { ...base, email: `${P}owner@e2e.test`, name: "Olly Owner", businessId: shop.id, claimStatus: "approved" } });
const pending = await db.business.create({ data: { id: `${P}pending`, name: "E2E Audit Pending", category: "Law", location: "Klang", verificationLevel: "L1", ssm: "202001000009" } });
const rival = await db.account.create({ data: { ...base, email: `${P}rival@e2e.test`, name: "Rita Rival", businessId: pending.id, claimStatus: "pending" } });
const admin = await login(`${P}admin@e2e.test`);
await passMfa(db, `${P}admin@e2e.test`);
const member = await login(owner.email);
const log = async () => (await admin(`/admin/audit?businessId=${shop.id}`)).data.entries;

console.log("\n1. Changes that need a reason");
const before = await db.business.findUnique({ where: { id: shop.id } });
for (const [path, method, body] of [
  [`/admin/businesses/${shop.id}/membership-tier`, "POST", { membershipTier: "plus" }],
  [`/admin/businesses/${shop.id}/membership-tier`, "POST", { membershipTier: "plus", paid: true }],
  [`/admin/businesses/${shop.id}/revoke-ssm`, "POST", { reason: "  x " }],
  [`/admin/businesses/${shop.id}`, "DELETE"],
  [`/admin/claims/${owner.id}/revoke`, "POST"],
  [`/admin/accounts/${owner.id}`, "DELETE", { releaseBusiness: true }],
  [`/admin/accounts/${owner.id}`, "PATCH", { email: `${P}other@e2e.test` }],
  ["/admin/settings/founding", "PUT", { closesAt: null, proEndsAt: null }],
  [`/admin/businesses/${shop.id}`, "PATCH", { location: "Klang" }],
  [`/admin/accounts/${owner.id}`, "PATCH", { name: "Someone Else" }],
  [`/admin/businesses/${shop.id}/card/reissue`, "POST"],
  [`/admin/claims/${rival.id}/reject`, "POST"],
  [`/admin/businesses/${pending.id}/reject-ssm`, "POST"],
]) {
  const r = await admin(path, method, body);
  assert.equal(r.status, 400, `${method} ${path}: ${JSON.stringify(r.data)}`);
  assert.match(r.data.error, /Say why/);
}
assert.deepEqual(await db.business.findUnique({ where: { id: shop.id } }), before, "and nothing changed");
assert.equal((await log()).length, 0);
ok("plans, denials, removals, edits, cards and Founding dates are refused without a reason");

console.log("\n2. What an entry holds");
let r = await admin(`/admin/businesses/${shop.id}/membership-tier`, "POST", { membershipTier: "plus", expiresAt: "2027-06-01", reason: "Paid by bank transfer" });
assert.equal(r.status, 200, JSON.stringify(r.data));
let [entry] = await log();
assert.equal(entry.action, "plan.changed");
assert.equal(entry.actorName, "Ada Audit");
assert.equal(entry.businessName, "E2E Audit Shop");
assert.equal(entry.reason, "Paid by bank transfer");
assert.deepEqual(entry.changes.membershipTier, ["free", "plus"]);
assert.deepEqual(entry.changes.membershipTierExpiresAt, [null, "2027-06-01T00:00:00.000Z"]);
ok("who, what, before and after, why");

r = await admin(`/admin/businesses/${shop.id}`, "PATCH", { name: "E2E Audit Shop", location: "Klang", reason: "Owner moved office" });
assert.equal(r.status, 200);
[entry] = await log();
assert.equal(entry.action, "business.edited");
assert.deepEqual(entry.changes, { location: ["Petaling Jaya", "Klang"] }, "only what changed");
assert.equal(entry.reason, "Owner moved office");
await admin(`/admin/businesses/${shop.id}`, "PATCH", { location: "Klang" });
assert.equal((await log()).length, 2, "saving with nothing changed isn't an entry");
r = await admin(`/admin/accounts/${owner.id}`, "PATCH", { email: `${P}new@e2e.test`, reason: "Owner asked by phone" });
assert.equal(r.status, 200);
[entry] = await log();
assert.equal(entry.action, "account.email_changed");
assert.equal((await member("/auth/me")).status, 401, "their sessions ended with the change");
ok("an edit says what changed and why; an email change is filed under the business too");

console.log("\n3. Things nobody pressed");
await db.business.update({ where: { id: shop.id }, data: { membershipTierExpiresAt: new Date(Date.now() - 1000) } });
await sweepExpiredMemberships();
[entry] = await log();
assert.equal(entry.action, "plan.expired");
assert.equal(entry.actorType, "system");
assert.deepEqual(entry.changes.membershipTier, ["plus", "free"]);
ok("a plan running out is written down as ABRI's own doing");

console.log("\n4. The log itself");
await db.activityEvent.deleteMany({ where: { businessId: shop.id } });
r = await admin(`/admin/businesses/${shop.id}`, "DELETE", { reason: "Duplicate listing" });
assert.equal(r.status, 200, JSON.stringify(r.data));
[entry] = await log();
assert.equal(entry.action, "business.deleted");
assert.equal(entry.businessName, "E2E Audit Shop");
assert.deepEqual(entry.changes.accountsDeleted, [`${P}new@e2e.test`, null]);
ok("the history outlives the business");

r = await admin("/admin/audit?q=duplicate%20listing&area=business");
assert.ok(r.data.entries.length >= 1 && r.data.entries.every((e) => e.action.startsWith("business.")));
assert.equal((await admin("/admin/audit?q=duplicate%20listing&area=plan,claim")).data.total, 0);
const page = await admin("/admin/audit?pageSize=1");
assert.equal(page.data.entries.length, 1);
for (const method of ["PATCH", "PUT", "DELETE"]) assert.equal((await admin(`/admin/audit/${entry.id}`, method, {})).status, 404);
const outsider = await login("e2e-t1@e2e.test");
assert.ok([401, 403].includes((await outsider("/admin/audit")).status));
ok("admins search and page it; nobody can change it");

await clear();
await db.$disconnect();
console.log(`\n${pass} checks passed.`);
