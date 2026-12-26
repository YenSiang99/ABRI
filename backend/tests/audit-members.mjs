// What members do, in the activity log (lib/audit.js): one entry each, with
// who, which business, the other business and the job; never the words of a
// reply, report or dispute. Plus who may see it, and how long it's kept.
//
// Its own e2e-amem-* businesses and accounts, cleared at its start and end.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

process.env.DATABASE_URL = TEST_DATABASE_URL;
const { sweepOldAudit } = await import("../src/lib/audit.js");

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-amem-";
const PASSWORD = "e2e-password-123";
const SECRET = "zq-secret-words";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

function client(cookie) {
  return async (path, method = "GET", body = undefined) => {
    const r = await fetch(`${API}${path}`, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => null), cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  };
}
const anon = client(null);
const login = async (email, password = PASSWORD) => {
  const r = await anon("/auth/login", "POST", { email, password });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return client(r.cookie);
};

const mine = { startsWith: P };
async function clear() {
  await db.auditLog.deleteMany({ where: { OR: [{ businessId: mine }, { otherBusinessId: mine }, { accountEmail: mine }] } });
  await db.problemReport.deleteMany({ where: { fromBusinessId: mine } });
  await db.feedback.deleteMany({ where: { fromBusinessId: mine } });
  await db.portfolioEntry.deleteMany({ where: { proposedById: mine } });
  await db.opportunityReply.deleteMany({ where: { businessId: mine } });
  await db.opportunity.deleteMany({ where: { postedById: mine } });
  const theirs = { endorsement: { fromBusinessId: mine } };
  await db.networkEvent.deleteMany({ where: { OR: [{ subjectBusinessId: mine }, { actorBusinessId: mine }] } });
  await db.endorsementFlag.deleteMany({ where: theirs });
  await db.endorsementAction.deleteMany({ where: theirs });
  await db.endorsement.updateMany({ where: { fromBusinessId: mine }, data: { currentRevisionId: null } });
  await db.endorsementRevision.deleteMany({ where: theirs });
  await db.endorsement.deleteMany({ where: { fromBusinessId: mine } });
  await db.connection.deleteMany({ where: { OR: [{ businessAId: mine }, { businessBId: mine }] } });
  await db.activityEvent.deleteMany({ where: { OR: [{ businessId: mine }, { actorBusinessId: mine }] } });
  await db.usageEvent.deleteMany({ where: { businessId: mine } });
  await db.upgradeRequest.deleteMany({ where: { businessId: mine } });
  await db.card.deleteMany({ where: { businessId: mine } });
  await db.ssmDocument.deleteMany({ where: { businessId: mine } });
  await db.passwordResetToken.deleteMany({ where: { account: { email: mine } } });
  await db.account.deleteMany({ where: { email: mine } });
  await db.business.deleteMany({ where: { id: mine } });
}
await clear();

const base = { phone: "60100000000", role: "Director", passwordHash: await hashPassword(PASSWORD), emailVerified: true };
const biz = (key, data = {}) => db.business.create({ data: { id: `${P}${key}`, name: `E2E Amem ${key}`, category: "Accounting & Tax", location: "Petaling Jaya", verificationLevel: "L2", membershipTier: "pro", ...data } });
const [A, B, NEW] = [await biz("a"), await biz("b"), await biz("new", { verificationLevel: "L1", membershipTier: "free" })];
const LISTING = await biz("listing", { verificationLevel: "L0", membershipTier: "free" });
const owner = (b, name) => db.account.create({ data: { ...base, email: `${b.id}@e2e.test`, name, businessId: b.id, claimStatus: "approved" } });
await owner(A, "Aina"); await owner(B, "Ben"); await owner(NEW, "Nora");
await db.account.create({ data: { ...base, email: `${P}claimer@e2e.test`, name: "Cass" } });
await db.account.create({ data: { ...base, email: `${P}admin@e2e.test`, name: "Ada", isAdmin: true } });
const [a, b, nora, cass, admin] = [await login(`${A.id}@e2e.test`), await login(`${B.id}@e2e.test`), await login(`${NEW.id}@e2e.test`), await login(`${P}claimer@e2e.test`), await login(`${P}admin@e2e.test`)];
await passMfa(db, `${P}admin@e2e.test`);

// Runs one action and returns the entries it wrote.
const seen = new Set();
const OURS = { OR: [{ businessId: mine }, { otherBusinessId: mine }, { accountEmail: mine }] };
async function written() {
  const rows = (await db.auditLog.findMany({ where: OURS, orderBy: { at: "asc" } })).filter((r) => !seen.has(r.id));
  rows.forEach((r) => seen.add(r.id));
  return rows;
}
async function does(who, path, method, body, want, { status = [200, 201], other, about, changes, by = "member" } = {}) {
  const r = await who(path, method, body);
  assert.ok([status].flat().includes(r.status), `${method} ${path} -> ${r.status} ${JSON.stringify(r.data)}`);
  const rows = await written();
  assert.deepEqual(rows.map((e) => e.action), [want].flat(), `${method} ${path}`);
  const e = rows[0];
  if (e) {
    assert.equal(e.actorType, by);
    if (other) assert.deepEqual([e.otherBusinessId, e.otherBusinessName], [other.id, other.name]);
    if (about) assert.equal(e.about, about);
    if (changes) assert.deepEqual(e.changes, changes);
  }
  return { ...r, entry: e };
}

console.log("\n1. The business and the login");
let r = await does(a, "/businesses/me", "PATCH", { description: "We do the books." }, "business.edited", { changes: { description: [null, "We do the books."] } });
assert.equal(r.entry.actorName, "Aina");
await does(a, "/businesses/me", "PATCH", { description: "We do the books." }, []);
await does(a, "/auth/me", "PATCH", { name: "Aina Z" }, "account.edited", { changes: { name: ["Aina", "Aina Z"] } });
await does(nora, "/businesses/me/upgrade-request", "POST", { tier: "plus" }, "plan.requested", { changes: { requestedPlan: [null, "plus"] } });
await does(nora, "/businesses/me/upgrade-request", "POST", { tier: "plus" }, []);
await does(nora, "/businesses/me/upgrade-request", "POST", { tier: "pro" }, "plan.requested", { changes: { requestedPlan: ["plus", "pro"] } });
await db.ssmDocument.create({ data: { businessId: NEW.id, kind: "registration", filename: `${SECRET}.pdf`, contentType: "application/pdf", size: 10, storageKey: `${P}key` } });
await does(nora, "/businesses/me/ssm", "POST", { ssm: "202001000008" }, "verification.submitted", { changes: { ssm: [null, "202001000008"] } });
await does(a, "/cards/me/reissue", "POST", undefined, "card.reissued");
const again = await login(`${A.id}@e2e.test`);
await does(a, "/auth/sessions/others", "DELETE", undefined, "account.devices_signed_out", { changes: { devices: [null, 1] } });
await does(a, "/auth/sessions/others", "DELETE", undefined, []);
assert.equal((await again("/auth/me")).status, 401);
ok("profile, name, plan request, SSM, card and signing out devices; saving nothing new writes nothing");

r = await cass("/businesses/me/claim", "POST", { businessId: LISTING.id, businessName: LISTING.name, category: LISTING.category, location: LISTING.location, ssm: "202001000007" });
assert.equal(r.status, 201, JSON.stringify(r.data));
await written();
const claim = await db.auditLog.findMany({ where: { businessId: LISTING.id }, orderBy: { at: "asc" } });
assert.deepEqual(claim.slice(0, 2).map((e) => [e.action, e.actorType]), [["claim.submitted", "member"], ["claim.approved", "system"]]);
assert.deepEqual(claim[1].changes.approvedBy, [null, "email-confirmed"]);
const reset = await db.passwordResetToken.create({ data: { accountId: (await db.account.findUnique({ where: { email: `${NEW.id}@e2e.test` } })).id, expiresAt: new Date(Date.now() + 60000) } });
r = await does(anon, `/auth/reset-password/${reset.token}`, "POST", { password: `${SECRET}-1` }, "account.password_reset");
assert.equal(r.entry.businessId, NEW.id);
ok("a claim, its automatic approval, and a password reset, filed under the business");

console.log("\n2. Between two businesses");
r = await does(a, "/connections", "POST", { businessId: B.id, source: "directory" }, "connection.requested", { other: B });
const cid = r.data.connection.id;
await does(a, "/connections", "POST", { businessId: B.id, source: "directory" }, []);
await does(b, `/connections/${cid}/accept`, "POST", undefined, "connection.accepted", { other: A });
await does(b, `/connections/${cid}`, "DELETE", undefined, "connection.removed", { other: A });
r = await does(a, "/connections", "POST", { businessId: B.id, source: "directory" }, "connection.requested");
await does(b, `/connections/${r.data.connection.id}`, "DELETE", undefined, "connection.declined", { other: A });
ok("connections: asked, accepted, removed, declined");

const title = "Audit of the audit";
r = await does(a, "/opportunities", "POST", { title, detail: `Details ${SECRET}` }, "opportunity.posted", { about: title });
const oid = r.data.opportunity.id;
const reply = { message: `Hello ${SECRET}`, price: "RM 1", contactMethod: "whatsapp", contactValue: "012-345 6789" };
await does(b, `/opportunities/${oid}/replies`, "POST", reply, "opportunity.replied", { other: A, about: title });
await does(b, `/opportunities/${oid}/reply`, "DELETE", undefined, "opportunity.reply_withdrawn", { other: A, about: title });
r = await does(b, `/opportunities/${oid}/replies`, "POST", reply, "opportunity.replied");
const replyId = (await db.opportunityReply.findFirst({ where: { opportunityId: oid } })).id;
await does(a, `/opportunities/${oid}/pick`, "POST", { replyId }, "opportunity.business_chosen", { other: B, about: title });
await does(b, `/opportunities/${oid}/problem`, "POST", { reason: "payment", note: `They ${SECRET}` }, "problem.reported", { other: A, about: title, changes: { reasonPicked: [null, "payment"] } });
await does(a, `/opportunities/${oid}/complete`, "POST", undefined, "opportunity.completed", { other: B, about: title });
r = await a("/opportunities", "POST", { title: "Another", detail: "x" });
await written();
await does(a, `/opportunities/${r.data.opportunity.id}/close`, "POST", undefined, "opportunity.closed", { about: "Another" });
ok("an opportunity from posting to completed, a withdrawn reply and a problem report");

await does(a, `/opportunities/${oid}/feedback`, "POST", { tags: ["on_time", "quality"], comment: `Great ${SECRET}`, postAnyway: true }, "feedback.given", { other: B, about: title });
await db.feedback.updateMany({ where: { fromBusinessId: A.id }, data: { status: "published" } });
const fid = (await db.feedback.findFirst({ where: { fromBusinessId: A.id } })).id;
await does(b, `/feedback/${fid}/hide`, "POST", undefined, "feedback.hidden", { other: A, about: title });
await does(b, `/feedback/${fid}/hide`, "POST", undefined, []);
await does(b, `/feedback/${fid}/show`, "POST", undefined, "feedback.shown");
await does(b, `/feedback/${fid}/dispute`, "POST", { reason: "untrue", note: SECRET }, "feedback.disputed", { changes: { reasonPicked: [null, "untrue"] } });
assert.equal((await admin(`/admin/feedback/${fid}/decide`, "POST", { decision: "remove" })).status, 400, "removing it needs a reason");
await does(admin, `/admin/feedback/${fid}/decide`, "POST", { decision: "remove", reason: "Not about this job" }, "feedback.removed", { by: "admin", other: A });
ok("feedback left, hidden, shown, disputed; removing it takes a reason");

const work = { title: "Year-end books", note: SECRET, occurredOn: "2026-03-01T00:00:00.000Z", serviceProvidedById: A.id };
r = await does(a, "/portfolio", "POST", { ...work, businessId: B.id }, "work.added", { other: B, about: work.title });
const wid = r.data.entry.id;
await does(b, `/portfolio/${wid}/confirm`, "POST", undefined, "work.confirmed", { other: A, about: work.title });
await does(b, `/portfolio/${wid}/hide`, "POST", undefined, "work.hidden");
await does(b, `/portfolio/${wid}/show`, "POST", undefined, "work.shown");
r = await does(a, "/portfolio", "POST", { ...work, businessId: B.id }, "work.added");
await does(b, `/portfolio/${r.data.entry.id}/decline`, "POST", undefined, "work.declined", { other: A });
r = await does(a, "/portfolio", "POST", { ...work, businessId: B.id }, "work.added");
await does(a, `/portfolio/${r.data.entry.id}`, "DELETE", undefined, "work.withdrawn", { other: B });
r = await does(a, "/portfolio", "POST", { ...work, inviteName: "Far Away Sdn Bhd", inviteEmail: `${P}${SECRET}@e2e.test` }, "work.invited", { changes: { invited: [null, "Far Away Sdn Bhd"] } });
const { inviteToken } = await db.portfolioEntry.findUnique({ where: { id: r.data.entry.id } });
r = await does(anon, `/portfolio/invite/${inviteToken}/decline`, "POST", undefined, "work.declined", { by: "guest" });
assert.equal(r.entry.businessId, A.id);
ok("past work added, invited, confirmed, declined (also from the email), withdrawn, hidden and shown");

r = await does(a, "/endorsements", "POST", { toBusinessId: B.id, testimonial: `Good ${SECRET}` }, "endorsement.given", { other: B });
const eid = r.data.endorsement.id;
await does(b, `/endorsements/${eid}/revert`, "POST", { note: SECRET }, "endorsement.sent_back", { other: A });
await does(a, `/endorsements/${eid}/revise`, "POST", { testimonial: `Better ${SECRET}` }, "endorsement.revised", { other: B });
await does(b, `/endorsements/${eid}/cancel`, "POST", { reason: SECRET }, "endorsement.cancelled", { other: A });
await does(a, `/endorsements/${eid}/flag-unfair-cancel`, "POST", { note: SECRET }, "endorsement.reported", { other: B });
await does(a, "/endorsements", "POST", { toBusinessId: B.id, testimonial: "Good" }, "endorsement.given");
await does(b, `/endorsements/${eid}/flag`, "POST", { reason: "other", note: SECRET }, "endorsement.reported", { other: A });
r = await does(b, "/endorsements", "POST", { toBusinessId: A.id, testimonial: "Good" }, "endorsement.given");
await does(a, `/endorsements/${r.data.endorsement.id}/accept`, "POST", undefined, "endorsement.accepted", { other: B });
ok("endorsements given, sent back, changed, turned down, reported and accepted");

console.log("\n3. What it must not hold, and who sees it");
const everything = await db.auditLog.findMany({ where: OURS });
assert.ok(!JSON.stringify(everything).includes(SECRET), "no private words, addresses, passwords or file names");
assert.ok(!JSON.stringify(everything).includes("345 6789"), "nor the contact in a reply");
for (const who of [a, anon]) assert.ok([401, 403].includes((await who("/admin/audit")).status));
ok("none of the words anyone wrote are in it, and only admins can open it");

const list = async (q) => (await admin(`/admin/audit?pageSize=100&businessId=${B.id}${q}`)).data.entries;
const all = await list("");
assert.ok(all.some((e) => e.businessId === A.id && e.otherBusinessId === B.id), "done to it");
assert.ok(all.some((e) => e.businessId === B.id), "done by it");
assert.deepEqual([...new Set((await list("&by=admin")).map((e) => e.actorType))], ["admin"]);
assert.deepEqual([...new Set((await list("&by=member")).map((e) => e.actorType))], ["member"]);
assert.ok((await list("&q=audit%20of%20the")).length > 0, "found by the job's title");
ok("one business's history has both sides; admins, members and automatic filter apart");

console.log("\n4. How long it's kept");
const old = (years, actorType, action) => {
  const at = new Date();
  at.setFullYear(at.getFullYear() - years);
  at.setDate(at.getDate() - 1);
  return db.auditLog.create({ data: { at, actorType, actorName: "Old", action, businessId: A.id, businessName: A.name } });
};
const goes = [await old(2, "member", "connection.made"), await old(7, "admin", "plan.changed"), await old(7, "member", "business.edited")];
const stays = [await old(1, "member", "connection.made"), await old(2, "admin", "feedback.removed"), await old(6, "member", "business.edited"), await old(6, "system", "claim.approved")];
await sweepOldAudit();
const left = new Set((await db.auditLog.findMany({ where: { actorName: "Old", businessId: A.id } })).map((e) => e.id));
assert.ok(goes.every((e) => !left.has(e.id)) && stays.every((e) => left.has(e.id)));
ok("dealings between members go after 2 years, everything else after 7");

await clear();
await db.$disconnect();
console.log(`\n${pass} checks passed.`);
