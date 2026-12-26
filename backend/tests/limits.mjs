// What a plan lets a business do (lib/limits.js), asking to upgrade, and the
// emails before a plan ends. Its own e2e-limit-* businesses, accounts and
// posts, cleared at its start and end.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

process.env.DATABASE_URL = TEST_DATABASE_URL;
const { monthBounds } = await import("../src/lib/limits.js");
const { sendExpiryNotices, noticeEmail } = await import("../src/lib/membershipNotices.js");

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-limit-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

async function login(who) {
  const r = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: `${P}${who}@e2e.test`, password: PASSWORD }) });
  assert.equal(r.status, 200);
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (path, method = "GET", body) => {
    const res = await fetch(`${API}${path}`, { method, headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}
const mine = { startsWith: P };
async function clear() {
  await db.auditLog.deleteMany({ where: { businessId: mine } });
  await db.networkEvent.deleteMany({ where: { subjectBusinessId: mine } });
  const theirs = (await db.endorsement.findMany({ where: { OR: [{ fromBusinessId: mine }, { toBusinessId: mine }] }, select: { id: true } })).map((e) => e.id);
  await db.endorsement.updateMany({ where: { id: { in: theirs } }, data: { currentRevisionId: null } });
  await db.endorsementAction.deleteMany({ where: { endorsementId: { in: theirs } } });
  await db.endorsementRevision.deleteMany({ where: { endorsementId: { in: theirs } } });
  await db.endorsement.deleteMany({ where: { id: { in: theirs } } });
  await db.card.deleteMany({ where: { businessId: mine } });
  await db.opportunity.deleteMany({ where: { postedById: mine } });
  await db.portfolioEntry.deleteMany({ where: { OR: [{ businessAId: mine }, { businessBId: mine }] } });
  await db.connection.deleteMany({ where: { OR: [{ businessAId: mine }, { businessBId: mine }] } });
  await db.activityEvent.deleteMany({ where: { OR: [{ businessId: mine }, { actorBusinessId: mine }] } });
  await db.networkEvent.deleteMany({ where: { subjectBusinessId: mine } });
  await db.account.deleteMany({ where: { email: mine } });
  await db.business.deleteMany({ where: { id: mine } });
}
await clear();
const passwordHash = await hashPassword(PASSWORD);
const account = (who, extra) => db.account.create({ data: { email: `${P}${who}@e2e.test`, phone: "60120000000", name: who, role: "Director", passwordHash, emailVerified: true, ...extra } });
async function member(who, tier, level = "L2") {
  await db.business.create({ data: { id: `${P}${who}`, name: `E2E Limit ${who}`, category: "Law", location: "Petaling Jaya", verificationLevel: level, membershipTier: tier } });
  await account(who, { businessId: `${P}${who}`, claimStatus: "approved" });
  return login(who);
}
const free = await member("free", "free");
const plus = await member("plus", "plus");
const pro = await member("pro", "pro");
await account("admin", { isAdmin: true });
const admin = await login("admin");
await passMfa(db, `${P}admin@e2e.test`);

const resets = monthBounds().next.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kuala_Lumpur" });
const post = (as, title) => as("/opportunities", "POST", { title, detail: "Details", category: "Law" });
const reply = (as, id) => as(`/opportunities/${id}/replies`, "POST", { message: "We can help", contactMethod: "phone", contactValue: "012-345 6789" });
const usage = async (as) => (await as("/auth/me")).data.business.usage;

console.log("\n1. Replies");
const posts = [];
for (let i = 0; i < 23; i++) posts.push((await post(pro, `Post ${i}`)).data.opportunity.id);
let r = await free(`/opportunities/${posts[0]}`);
assert.equal(r.data.opportunity.detail, "Details");
assert.equal(r.data.opportunity.canReply, true);
assert.equal((await reply(free, posts[0])).status, 201);
assert.equal((await free(`/opportunities/${posts[0]}/reply`, "DELETE")).status, 200);
assert.equal((await reply(free, posts[0])).status, 201, "replying again to the same post isn't a second use");
assert.equal((await reply(free, posts[1])).status, 201);
assert.equal((await free(`/opportunities/${posts[1]}/reply`, "DELETE")).status, 200);
r = await reply(free, posts[2]);
assert.equal(r.status, 402);
assert.equal(r.data.error, `You've used your 2 free replies this month. Plus gives you 20. Yours start again on ${resets}.`);
assert.equal(r.data.requiredMembershipTier, "plus");
assert.equal(await db.opportunityReply.count({ where: { opportunityId: posts[2] } }), 0, "the refused reply wasn't left behind");
assert.deepEqual((await usage(free)).replies, { used: 2, max: 2, blocked: { message: r.data.error, requiredMembershipTier: "plus" } });
assert.equal((await free(`/opportunities/${posts[1]}`)).data.opportunity.replyCounted, true, "but one they withdrew can be sent again");
assert.equal((await free(`/opportunities/${posts[2]}`)).data.opportunity.replyCounted, false);
ok("Free reads every post and sends 2 replies a month; a withdrawn one still counts");

await db.usageEvent.updateMany({ where: { businessId: `${P}free` }, data: { createdAt: new Date(monthBounds().start.getTime() - 1000) } });
assert.equal((await usage(free)).replies.used, 0);
const both = await Promise.all([reply(free, posts[3]), reply(free, posts[4]), reply(free, posts[5]), reply(free, posts[6])]);
assert.deepEqual(both.map((x) => x.status).sort(), [201, 201, 402, 402]);
ok("the allowance comes back next month, and four clicks at once still send two");

for (let i = 0; i < 20; i++) assert.equal((await reply(plus, posts[i])).status, 201);
r = await reply(plus, posts[20]);
assert.equal(r.status, 402);
assert.equal(r.data.error, `You've used your 20 replies this month. Pro has no limit. Yours start again on ${resets}.`);
ok("Plus sends 20, and is pointed at Pro");

console.log("\n2. Posts");
r = await post(free, "First");
assert.equal(r.status, 201);
const first = r.data.opportunity.id;
r = await post(free, "Second");
assert.equal(r.status, 402);
assert.match(r.data.error, /1 post open at a time on Free/);
const answer = (await reply(pro, first)).data.opportunity.myReply;
assert.equal((await free(`/opportunities/${first}/pick`, "POST", { replyId: answer.id })).status, 200);
assert.equal((await post(free, "Second")).status, 201, "choosing a business frees it up");
assert.equal((await free(`/opportunities/${first}/complete`, "POST")).status, 200);
assert.equal((await free(`/opportunities/${first}/feedback`, "POST", { tags: ["on_time", "responsive"], comment: "Quick, clear and on time with everything." })).status < 300, true);
ok("Free keeps one post open; choosing, completing and leaving feedback are never blocked");

console.log("\n3. Connection requests");
for (let i = 0; i < 6; i++) await db.business.create({ data: { id: `${P}c${i}`, name: `E2E Limit c${i}`, category: "Law", location: "Petaling Jaya", verificationLevel: "L1" } });
const connect = (as, id) => as("/connections", "POST", { businessId: `${P}${id}`, source: "directory" });
for (let i = 0; i < 5; i++) assert.equal((await connect(free, `c${i}`)).status, 201);
r = await connect(free, "c5");
assert.equal(r.status, 402);
assert.equal(r.data.error, `You've used your 5 free connection requests this month. Plus has no limit. Yours start again on ${resets}.`);
assert.equal((await connect(free, "c0")).status, 200, "one already sent isn't refused");
assert.equal((await connect(plus, "free")).status, 201);
assert.equal((await connect(free, "plus")).status, 200, "answering someone who asked is free");
r = await connect(pro, "free");
assert.equal((await free(`/connections/${r.data.connection.id}/accept`, "POST")).status, 200);
ok("Free sends 5 requests a month; accepting is always free");

console.log("\n4. Endorsements");
const endorse = (as, who) => as("/endorsements", "POST", { toBusinessId: `${P}${who}`, testimonial: "Reliable and quick" });
r = await endorse(free, "plus");
assert.equal(r.status, 402);
assert.equal(r.data.requiredMembershipTier, "plus");
const givers = [plus, pro, await member("g3", "plus"), await member("g4", "plus")];
const got = [];
for (const g of givers) got.push((await endorse(g, "free")).data.endorsement.id);
const accepts = await Promise.all(got.slice(0, 3).map((id) => free(`/endorsements/${id}/accept`, "POST")));
assert.deepEqual(accepts.map((x) => x.status).sort(), [200, 200, 402], "three at once still publish two");
r = await free(`/endorsements/${got[3]}/accept`, "POST");
assert.equal(r.status, 402);
assert.equal(r.data.error, "You've accepted 2 endorsements, the most on Free. Plus has no limit.");
const waiting = (await free("/endorsements/requests")).data.endorsements.find((e) => e.id === got[3]);
assert.equal(waiting.testimonial, "Reliable and quick", "it still arrives and can be read");
assert.equal((await free(`/endorsements/${got[3]}/revert`, "POST", { note: "Shorter" })).status, 402);
assert.equal((await free(`/endorsements/${got[3]}/cancel`, "POST")).status, 200, "declining is never blocked");
assert.equal((await usage(free)).acceptedEndorsements.used, 2);
ok("Free accepts 2 endorsements; the next arrives and can be read or declined, not accepted");

const onPlus = await db.endorsement.findUnique({ where: { id: got[2] }, select: { currentRevisionId: true } });
await db.endorsementAction.createMany({ data: Array.from({ length: 19 }, () => ({ endorsementId: got[2], attempt: 1, action: "submit", revisionId: onPlus.currentRevisionId, actorId: `${P}g3`, toStatus: "pending" })) });
r = await endorse(givers[2], "pro");
assert.equal(r.status, 402);
assert.equal(r.data.requiredMembershipTier, "pro");
assert.equal(r.data.error, "You've given 20 endorsements in the last 30 days, the most on Plus. Pro gives you 40.");
ok("Plus gives 20 in 30 days, and is pointed at Pro");

console.log("\n5. Before ABRI Verified");
const fresh = await member("fresh", "plus", "L1");
assert.equal((await fresh(`/opportunities/${posts[11]}`)).data.opportunity.canReply, true, "the reply form is still offered");
const blocked = [await reply(fresh, posts[11]), await post(fresh, "Mine"), await connect(fresh, "c0"), await endorse(fresh, "plus"), await fresh("/cards/me")];
for (const b of blocked) {
  assert.equal(b.status, 403);
  assert.equal(b.data.requiresVerification, true);
  assert.equal(b.data.requiredMembershipTier, undefined, "never sold a plan for it");
  assert.match(b.data.error, /Send us your SSM number/);
}
assert.equal(await db.usageEvent.count({ where: { businessId: `${P}fresh` } }), 0);
await db.business.update({ where: { id: `${P}fresh` }, data: { ssm: "202501999999" } });
assert.match((await reply(fresh, posts[11])).data.error, /once we've verified your business/);
r = await connect(pro, "fresh");
assert.equal(r.status, 201);
assert.equal((await connect(fresh, "pro")).status, 200, "answering a request is open to them");
await db.business.update({ where: { id: `${P}fresh` }, data: { verificationLevel: "L2" } });
assert.equal((await reply(fresh, posts[11])).status, 201);
ok("unverified: reads everything, and replying, posting, connecting, endorsing and the card all say why");

console.log("\n6. Asking to upgrade");
assert.equal((await free("/businesses/me/upgrade-request", "POST", { tier: "free" })).status, 400);
assert.equal((await pro("/businesses/me/upgrade-request", "POST", { tier: "plus" })).status, 400);
assert.equal((await free("/businesses/me/upgrade-request", "POST", { tier: "plus" })).status, 201);
r = await free("/businesses/me/upgrade-request", "POST", { tier: "pro" });
assert.equal(r.data.upgradeRequest.tier, "pro");
assert.equal((await free("/admin/upgrade-requests")).status, 403);
let list = (await admin("/admin/upgrade-requests")).data.requests.filter((x) => x.business.id === `${P}free`);
assert.equal(list.length, 1, "changing their mind is one request, not two");
assert.equal(list[0].account.email, `${P}free@e2e.test`);
ok("a request lands on the admin's list once, with who to contact");

r = await admin(`/admin/businesses/${P}free/membership-tier`, "POST", { membershipTier: "pro", paid: true, reason: "Bank transfer ref 1" });
assert.equal(r.status, 200);
const me = (await free("/auth/me")).data.business;
assert.equal(me.upgradeRequest, null);
assert.equal(me.usage.replies.max, null);
assert.equal((await reply(free, posts[10])).status, 201, "and the limit is gone at once");
const firstEnd = new Date(me.membershipTierExpiresAt);
assert.equal((await free("/businesses/me/upgrade-request", "POST", { tier: "pro" })).status, 201, "renewing the same plan");
await admin(`/admin/businesses/${P}free/membership-tier`, "POST", { membershipTier: "pro", paid: true, reason: "Renewal ref 2" });
const renewed = await db.business.findUnique({ where: { id: `${P}free` } });
assert.equal(renewed.membershipTierExpiresAt.getFullYear(), firstEnd.getFullYear() + 1, "a renewal adds a year to the end");
await plus("/businesses/me/upgrade-request", "POST", { tier: "pro" });
list = (await admin("/admin/upgrade-requests")).data.requests.filter((x) => x.business.id === `${P}plus`);
assert.equal((await admin(`/admin/upgrade-requests/${list[0].id}/dismiss`, "POST", { reason: "e2e test" })).status, 200);
assert.equal((await plus("/auth/me")).data.business.upgradeRequest, null);
ok("recording the payment closes it and lifts the limits; it can be dismissed; renewing early loses nothing");

console.log("\n7. Before a plan ends");
const day = 24 * 60 * 60 * 1000;
const ends = (days, extra = {}) => db.business.update({ where: { id: `${P}plus` }, data: { membershipTierExpiresAt: new Date(Date.now() + days * day), ...extra } });
const notices = () => db.membershipNotice.findMany({ where: { businessId: `${P}plus` }, orderBy: { sentAt: "asc" } });
await ends(40);
await sendExpiryNotices();
assert.equal((await notices()).length, 0);
const plan = await ends(20);
await sendExpiryNotices();
await sendExpiryNotices();
assert.deepEqual((await notices()).map((n) => n.days), [30], "once, however often the sweep runs");
await sendExpiryNotices(new Date(Date.now() + 15 * day));
assert.deepEqual((await notices()).map((n) => n.days), [30, 7]);
assert.match(noticeEmail(plan, 30).message, /ask for a renewal/);
const founder = noticeEmail({ ...plan, membershipTier: "pro", membershipTierGrant: "founding" }, 30);
assert.match(founder.subject, /Founding Pro/);
assert.doesNotMatch(founder.message, /renewal/);
ok("one email at 30 days and one at 7; founders are told about their discount, not sent to buy");

await clear();
await db.$disconnect();
console.log(`\n${pass} checks passed.`);
