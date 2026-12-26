// Opportunities: post a need → others reply with how to reach them → the
// poster talks to them off ABRI and chooses one → marks it completed (and is
// asked to endorse them) or closes it. Plus who may see and do what.
//
// Its own e2e-opp-* businesses and accounts; clears last run's at its start.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-opp-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

function client(cookie) {
  return async (path, o = {}) => {
    const r = await fetch(`${API}${path}`, {
      method: o.method ?? "GET",
      headers: { ...(cookie ? { cookie } : {}), ...(o.body ? { "Content-Type": "application/json" } : {}) },
      body: o.body ? JSON.stringify(o.body) : undefined,
    });
    return { status: r.status, data: await r.json().catch(() => null), cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  };
}
const anon = client(null);
async function login(email) {
  const r = await anon("/auth/login", { method: "POST", body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, `login ${email} -> ${r.status}`);
  return client(r.cookie);
}

const ids = { poster: `${P}poster`, one: `${P}one`, two: `${P}two`, three: `${P}three`, outsider: `${P}outsider` };
const allIds = Object.values(ids);

// Last run's rows. Opportunities cascade to replies.
await db.opportunity.deleteMany({ where: { postedById: { in: allIds } } });
await db.activityEvent.deleteMany({ where: { OR: [{ businessId: { in: allIds } }, { actorBusinessId: { in: allIds } }] } });
await db.endorsement.deleteMany({ where: { fromBusinessId: { in: allIds } } });
await db.review.deleteMany({ where: { fromBusinessId: { in: allIds } } });
await db.account.deleteMany({ where: { email: { startsWith: P } } });
await db.account.deleteMany({ where: { email: "e2e-opp-admin@e2e.test" } });
await db.business.deleteMany({ where: { id: { in: allIds } } });

const hash = await hashPassword(PASSWORD);
for (const [key, id] of Object.entries(ids)) {
  await db.business.create({ data: { id, name: `E2E Opp ${key}`, category: "Law", location: "Petaling Jaya", verificationLevel: "L2", membershipTier: "pro" } });
  await db.account.create({ data: { email: `${id}@e2e.test`, phone: "60100000000", name: `Opp ${key}`, role: "Director", passwordHash: hash, emailVerified: true, businessId: id, claimStatus: "approved", verificationMethod: "manual" } });
}
const poster = await login(`${ids.poster}@e2e.test`);
const one = await login(`${ids.one}@e2e.test`);
const two = await login(`${ids.two}@e2e.test`);
const three = await login(`${ids.three}@e2e.test`);
const outsider = await login(`${ids.outsider}@e2e.test`);
const notes = (id, type) => db.activityEvent.count({ where: { businessId: id, type } });

// ── Posting ──────────────────────────────────────────────────────────────
assert.equal((await anon("/opportunities")).status, 401);
assert.equal((await poster("/opportunities", { method: "POST", body: { title: " ", detail: "x" } })).status, 400);
assert.equal((await poster("/opportunities", { method: "POST", body: { title: "T", detail: "D", category: "Not a category" } })).status, 400);
ok("needs a session to read; refuses an empty title and an unknown category");

const created = await poster("/opportunities", {
  method: "POST",
  body: { title: "Need a contract lawyer for a supplier deal", detail: "Reviewing a 3-year supply agreement.", category: "Law" },
});
assert.equal(created.status, 201, JSON.stringify(created.data));
const oppId = created.data.opportunity.id;
assert.equal(created.data.opportunity.status, "open");
assert.equal(created.data.opportunity.isPoster, true);
const board = await outsider("/opportunities");
assert.ok(board.data.opportunities.some((o) => o.id === oppId), "not on the open board");
assert.ok((await outsider("/opportunities?category=Law")).data.opportunities.some((o) => o.id === oppId));
assert.ok(!(await outsider("/opportunities?category=Accounting%20%26%20Tax")).data.opportunities.some((o) => o.id === oppId));
assert.ok((await poster("/opportunities?view=mine")).data.opportunities.some((o) => o.id === oppId));
ok("a posted opportunity is open, on the board, filterable by category, and under the poster's Mine");

// ── Replying ─────────────────────────────────────────────────────────────
const how = { contactMethod: "whatsapp", contactValue: "012-345 6789" };
assert.equal((await poster(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "me", ...how } })).status, 400);
assert.equal((await one(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "no way in" } })).status, 400);
assert.equal((await one(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "x", contactMethod: "fax", contactValue: "1" } })).status, 400);
assert.equal((await one(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "x", contactMethod: "whatsapp", contactValue: "12" } })).status, 400);
assert.equal((await one(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "x", contactMethod: "email", contactValue: "not-an-email" } })).status, 400);
ok("a reply must say how to reach them: WhatsApp, a call or email, with a real-looking number or address");

for (const [c, msg, contact] of [
  [one, "We do supply agreements weekly.", how],
  [two, "Happy to help.", { contactMethod: "email", contactValue: "two@e2e.test" }],
  [three, "Interested.", { contactMethod: "phone", contactValue: "+60 3-7956 1234" }],
]) {
  const r = await c(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: msg, ...contact } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
}
assert.equal((await one(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "again", ...how } })).status, 409);
assert.equal(await notes(ids.poster, "opportunity_reply"), 3);
ok("others reply once each (not the poster); the poster is notified per reply");

const asPoster = (await poster(`/opportunities/${oppId}`)).data.opportunity;
assert.equal(asPoster.replies.length, 3);
assert.deepEqual(
  asPoster.replies.map((r) => [r.contactMethod, r.contactValue]),
  [["whatsapp", "012-345 6789"], ["email", "two@e2e.test"], ["phone", "+60 3-7956 1234"]],
);
const asOne = (await one(`/opportunities/${oppId}`)).data.opportunity;
assert.equal(asOne.replies, null, "a replier must not see other replies");
assert.equal(asOne.myReply.message, "We do supply agreements weekly.");
assert.equal(asOne.myReply.contactValue, "012-345 6789");
assert.equal(asOne.canReply, false);
const asOutsider = (await outsider(`/opportunities/${oppId}`)).data.opportunity;
assert.equal(asOutsider.replies, null);
assert.equal(asOutsider.replyCount, 3);
assert.equal(asOutsider.canReply, true);
assert.ok((await one("/opportunities?view=working")).data.opportunities.some((o) => o.id === oppId && o.myReplyStatus === "pending"));
ok("only the poster sees every reply and its contact; a replier sees their own; everyone sees the count");

const withdrawn = await three(`/opportunities/${oppId}/reply`, { method: "DELETE" });
assert.equal(withdrawn.status, 200);
assert.equal(withdrawn.data.opportunity.myReply, null);
ok("a pending reply can be withdrawn");

// ── Choosing one ─────────────────────────────────────────────────────────
const replyOf = (businessId) => asPoster.replies.find((r) => r.business.id === businessId).id;
assert.equal((await one(`/opportunities/${oppId}/pick`, { method: "POST", body: { replyId: replyOf(ids.one) } })).status, 403);
assert.equal((await poster(`/opportunities/${oppId}/pick`, { method: "POST", body: {} })).status, 400);
assert.equal((await poster(`/opportunities/${oppId}/complete`, { method: "POST" })).status, 400);
ok("only the poster chooses, must choose a reply, and can't complete before choosing");

const picked = await poster(`/opportunities/${oppId}/pick`, { method: "POST", body: { replyId: replyOf(ids.one) } });
assert.equal(picked.status, 200, JSON.stringify(picked.data));
let o = picked.data.opportunity;
assert.equal(o.status, "in_progress");
assert.equal(o.chosen.business.id, ids.one);
assert.equal(o.project, undefined, "no project any more");
assert.equal(await notes(ids.one, "opportunity_picked"), 1);
const event = await db.activityEvent.findFirst({ where: { businessId: ids.one, type: "opportunity_picked" } });
assert.equal(event.opportunityId, oppId);
assert.equal((await one(`/opportunities/${oppId}`)).data.opportunity.chosen.business.id, ids.one);
assert.equal((await two(`/opportunities/${oppId}`)).data.opportunity.chosen, null, "who was chosen is between the two of them");
assert.equal((await two(`/opportunities/${oppId}`)).data.opportunity.myReply.status, "pending");
ok("choosing moves it to in progress, tells the chosen business, and only they and the poster see who");

assert.equal((await outsider(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "late", ...how } })).status, 400);
assert.equal((await one(`/opportunities/${oppId}/reply`, { method: "DELETE" })).status, 400);
assert.equal((await poster(`/opportunities/${oppId}/pick`, { method: "POST", body: { replyId: replyOf(ids.two) } })).status, 400);
ok("once chosen: no new replies, the chosen reply can't be withdrawn, and there's no second choice");

// ── Completing → endorsing ───────────────────────────────────────────────
assert.equal((await one(`/opportunities/${oppId}/complete`, { method: "POST" })).status, 403);
const done = await poster(`/opportunities/${oppId}/complete`, { method: "POST" });
assert.equal(done.status, 200, JSON.stringify(done.data));
o = done.data.opportunity;
assert.equal(o.status, "completed");
assert.equal(o.chosen.business.id, ids.one);
assert.equal(o.endorsement, null, "not endorsed yet, so the page asks");
assert.equal(await notes(ids.one, "project_completed"), 1);
assert.ok(!(await outsider("/opportunities")).data.opportunities.some((x) => x.id === oppId), "a finished one leaves the open board");
await db.endorsement.create({ data: { fromBusinessId: ids.poster, toBusinessId: ids.one, status: "pending" } });
assert.equal((await poster(`/opportunities/${oppId}`)).data.opportunity.endorsement.status, "pending");
assert.equal((await one(`/opportunities/${oppId}`)).data.opportunity.endorsement, null, "only the poster sees it");
ok("only the poster completes; the chosen business is told; the poster's endorsement of them shows once started");

// ── Reviewing the job ────────────────────────────────────────────────────
const review = (c, body) => c(`/opportunities/${oppId}/review`, { method: "POST", body });
assert.equal((await review(one, { rating: 5, comment: "Great client to work with." })).status, 403);
assert.equal((await review(poster, { rating: 6, comment: "Sharp, quick and clear." })).status, 400);
assert.equal((await review(poster, { rating: 0, comment: "Sharp, quick and clear." })).status, 400);
assert.equal((await review(poster, { rating: 4, comment: "ok" })).status, 400);
ok("only the poster reviews, with 1 to 5 stars and a real comment");

const reviewed = await review(poster, { rating: 4, comment: "Agreement was clear and back in a week. One round of edits." });
assert.equal(reviewed.status, 201, JSON.stringify(reviewed.data));
assert.equal(reviewed.data.opportunity.review.rating, 4);
assert.equal(reviewed.data.opportunity.review.status, "published", "with no model configured, the check is skipped");
assert.equal((await review(poster, { rating: 5, comment: "Second go at the same job." })).status, 409);
assert.equal(await notes(ids.one, "review_received"), 1);
assert.equal((await one(`/opportunities/${oppId}`)).data.opportunity.review.rating, 4, "the chosen business sees it");
assert.equal((await outsider(`/opportunities/${oppId}`)).data.opportunity.review, null);
const onProfile = (await anon(`/reviews?businessId=${ids.one}`)).data;
assert.equal(onProfile.count, 1);
assert.equal(onProfile.average, 4);
assert.equal(onProfile.reviews[0].job, "Need a contract lawyer for a supplier deal");
assert.equal(onProfile.reviews[0].canReport, false, "a stranger can't report");
ok("one review per job; the chosen business is told and sees it; it's on their profile with the job and the average");

const rev = onProfile.reviews[0];
assert.equal((await outsider(`/reviews/${rev.id}/report`, { method: "POST", body: { reason: "abusive" } })).status, 403);
assert.equal((await one(`/reviews/${rev.id}/report`, { method: "POST", body: { reason: "nonsense" } })).status, 400);
assert.equal((await one(`/reviews/${rev.id}/report`, { method: "POST", body: { reason: "unfair" } })).status, 200);
assert.equal((await one(`/reviews/${rev.id}/report`, { method: "POST", body: { reason: "unfair" } })).status, 409);
assert.equal((await anon(`/reviews?businessId=${ids.one}`)).data.count, 1, "a reported review stays up");
ok("only the reviewed business reports, once, with a reason; the review stays up meanwhile");

await db.account.create({ data: { email: "e2e-opp-admin@e2e.test", phone: "60100000001", name: "Opp admin", role: "Admin", passwordHash: hash, emailVerified: true, isAdmin: true } });
const admin = await login("e2e-opp-admin@e2e.test");
await passMfa(db, "e2e-opp-admin@e2e.test");
assert.equal((await one("/admin/reviews")).status, 403);
const queue = (await admin("/admin/reviews")).data.reviews;
assert.ok(queue.some((r) => r.id === rev.id && r.reportReason === "unfair"));
assert.equal((await admin(`/admin/reviews/${rev.id}/decide`, { method: "POST", body: { decision: "remove" } })).status, 200);
assert.equal((await anon(`/reviews?businessId=${ids.one}`)).data.count, 0);
assert.ok(!(await admin("/admin/reviews")).data.reviews.some((r) => r.id === rev.id));
ok("admins see reported reviews and can remove one, which takes it off the profile");

const second = await poster("/opportunities", { method: "POST", body: { title: "Bookkeeper", detail: "Monthly books." } });
const secondId = second.data.opportunity.id;
await one(`/opportunities/${secondId}/replies`, { method: "POST", body: { message: "Can do.", ...how } });
const rid = (await poster(`/opportunities/${secondId}`)).data.opportunity.replies[0].id;
await poster(`/opportunities/${secondId}/pick`, { method: "POST", body: { replyId: rid } });
const closed = await poster(`/opportunities/${secondId}/close`, { method: "POST" });
assert.equal(closed.data.opportunity.status, "closed");
assert.equal(await notes(ids.one, "project_cancelled"), 1);
const third = await poster("/opportunities", { method: "POST", body: { title: "Never mind", detail: "x" } });
assert.equal((await poster(`/opportunities/${third.data.opportunity.id}/close`, { method: "POST" })).data.opportunity.status, "closed");
ok("closing after choosing tells the chosen business; closing before just closes");

const activity = await one("/businesses/me/activity");
assert.ok(activity.data.activity.some((a) => a.type === "opportunity_picked" && a.opportunityId === oppId), "activity feed carries opportunityId");
ok("the activity feed returns opportunityId so the notification can link to it");

await db.$disconnect();
console.log(`\n${pass} checks passed.`);
