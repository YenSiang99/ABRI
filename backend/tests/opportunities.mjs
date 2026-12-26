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
await db.portfolioEntry.deleteMany({ where: { OR: [{ businessAId: { in: allIds } }, { businessBId: { in: allIds } }] } });
await db.activityEvent.deleteMany({ where: { OR: [{ businessId: { in: allIds } }, { actorBusinessId: { in: allIds } }] } });
await db.endorsement.deleteMany({ where: { fromBusinessId: { in: allIds } } });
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
  body: { title: "Need a contract lawyer for a supplier deal", detail: "About us\nSECRET-ABOUT\n\nWhat we're working on\nSECRET-PROJECT\n\nWhat we need\nReviewing a 3-year supply agreement.\n\nTwo rounds of changes.", category: "Law", budget: "RM 98765", timing: "Within 2 weeks" },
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
assert.equal((await one(`/opportunities/${oppId}`)).data.opportunity.endorsement, null, "each side sees only its own");
ok("only the poster completes; the chosen business is told; the poster's endorsement of them shows once started");

// ── Feedback on the job, from the poster ─────────────────────────────────
const leave = (c, body, id = oppId) => c(`/opportunities/${id}/feedback`, { method: "POST", body });
const good = { tags: ["on_time", "quality"], comment: "Agreement was clear and back in a week." };
const waiting = async (c) => (await c("/portfolio/feedback/waiting")).data.jobs;
assert.equal((await waiting(poster))[0].business.id, ids.one);
assert.equal((await waiting(one)).length, 0, "the business that did the work isn't asked");
assert.equal((await leave(one, good)).status, 403, "nor can it");
assert.equal((await waiting(outsider)).length, 0);
assert.equal((await leave(outsider, good)).status, 403);
assert.equal((await leave(two, good)).status, 403, "replied but wasn't chosen");
assert.equal((await leave(poster, { ...good, tags: ["on_time"] })).status, 400);
assert.equal((await leave(poster, { ...good, tags: ["on_time", "on_time"] })).status, 400, "the same tag twice is one tag");
assert.equal((await leave(poster, { ...good, tags: ["on_time", "quality", "fair_price", "responsive"] })).status, 400);
assert.equal((await leave(poster, { ...good, tags: ["on_time", "pays_on_time"] })).status, 400, "not on the list");
assert.equal((await leave(poster, { ...good, comment: " " })).status, 400);
assert.equal((await leave(poster, { ...good, comment: "x".repeat(141) })).status, 400);
ok("only the poster is asked and can answer, with two or three tags and up to 140 characters");

const left = await leave(poster, good);
assert.equal(left.status, 201, JSON.stringify(left.data));
assert.equal(left.data.opportunity.myFeedback.status, "published", "with no model configured, the check is skipped");
assert.equal(left.data.opportunity.myFeedback.fromRole, "customer");
assert.equal(left.data.opportunity.myFeedback.jobNumber, 1);
assert.equal((await leave(poster, good)).status, 409);
assert.equal(await notes(ids.one, "feedback_received"), 1);
assert.equal((await waiting(poster)).length, 0, "asked once");
let theirs = (await one(`/opportunities/${oppId}`)).data.opportunity;
assert.equal(theirs.theirFeedback.comment, good.comment);
assert.equal(theirs.myFeedback, null);
// One written the other way, from when both sides could.
const { entryId } = await db.feedback.findFirst({ where: { opportunityId: oppId } });
await db.feedback.create({ data: { entryId, opportunityId: oppId, fromBusinessId: ids.one, toBusinessId: ids.poster, fromRole: "vendor", tags: ["responsive"], comment: "Old reply" } });
assert.equal((await poster(`/opportunities/${oppId}`)).data.opportunity.theirFeedback, null);
const seen = (await outsider(`/opportunities/${oppId}`)).data.opportunity;
assert.deepEqual([seen.partner, seen.myFeedback, seen.theirFeedback, seen.problemReported], [null, null, null, false]);
ok("one per job; nobody else sees it on the post");

// Read with the job it's about, as the profile shows it.
const feedbackOn = async (c, id) => {
  const { topTags, work } = (await c(`/portfolio/for/${id}`)).data;
  const jobs = work.filter((w) => w.received);
  return { count: jobs.filter((w) => !w.received.hidden && w.received.status === "published").length, topTags, work, feedback: jobs.map((w) => w.received) };
};
let onProfile = await feedbackOn(anon, ids.one);
assert.equal(onProfile.count, 1);
assert.deepEqual(onProfile.topTags.map((t) => t.tag).sort(), ["on_time", "quality"]);
const [jobShown] = onProfile.work;
assert.equal(jobShown.title, "Need a contract lawyer for a supplier deal");
assert.deepEqual([jobShown.onAbri, jobShown.role, jobShown.other.id], [true, "vendor", ids.poster]);
assert.equal(jobShown.given, null);
assert.equal(jobShown.received.canDispute, undefined, "a stranger gets no buttons");
assert.equal(jobShown.opportunityId, undefined, "nor the post");
assert.equal(jobShown.note, "Reviewing a 3-year supply agreement.\n\nTwo rounds of changes.", "only what was needed");
assert.equal(jobShown.facts.timing, "Within 2 weeks");
assert.ok(!/SECRET|98765/.test(JSON.stringify(onProfile.work)), "not who posted it, their project or the budget");
assert.equal((await feedbackOn(anon, ids.poster)).count, 0, "nothing about the customer, not even an old one");
ok("the job is past work on both profiles straight away, with the job and what they're most praised for");

// ── Hide and dispute ─────────────────────────────────────────────────────
const fid = onProfile.feedback[0].id;
const act = (c, path, body) => c(`/feedback/${fid}/${path}`, { method: "POST", body: body ?? {} });
assert.equal((await act(outsider, "hide")).status, 403);
assert.equal((await act(poster, "hide")).status, 403, "the writer can't");
assert.equal((await act(one, "hide")).status, 200);
onProfile = await feedbackOn(anon, ids.one);
assert.deepEqual([onProfile.count, onProfile.feedback.length, onProfile.topTags.length], [0, 0, 0]);
assert.equal((await feedbackOn(one, ids.one)).feedback[0].hidden, true, "the owner still sees it");
assert.equal((await act(one, "show")).status, 200);
assert.equal((await feedbackOn(anon, ids.one)).count, 1);
ok("only the business it's about can hide it, and can put it back");

assert.equal((await act(outsider, "dispute", { reason: "untrue" })).status, 403);
assert.equal((await act(one, "dispute", { reason: "nonsense" })).status, 400);
assert.equal((await act(one, "dispute", { reason: "untrue", note: "Wrong business" })).status, 200);
assert.equal((await act(one, "dispute", { reason: "untrue" })).status, 409);
assert.equal((await act(one, "show")).status, 400, "frozen while ABRI looks");
assert.equal((await feedbackOn(anon, ids.one)).count, 0, "off the profile meanwhile");
const giverSide = JSON.stringify((await poster(`/opportunities/${oppId}`)).data);
assert.ok(!giverSide.includes("Wrong business"), "the writer isn't shown the dispute's words");

await db.account.create({ data: { email: "e2e-opp-admin@e2e.test", phone: "60100000001", name: "Opp admin", role: "Admin", passwordHash: hash, emailVerified: true, isAdmin: true } });
const admin = await login("e2e-opp-admin@e2e.test");
await passMfa(db, "e2e-opp-admin@e2e.test");
assert.equal((await one("/admin/feedback")).status, 403);
const decide = (decision) => admin(`/admin/feedback/${fid}/decide`, { method: "POST", body: { decision, reason: "e2e test" } });
const queue = (await admin("/admin/feedback")).data.feedback;
assert.ok(queue.some((f) => f.id === fid && f.disputeNote === "Wrong business"));
assert.equal((await decide("publish")).status, 200);
assert.equal((await feedbackOn(anon, ids.one)).count, 1, "kept, so back on the profile");
assert.equal(await notes(ids.one, "feedback_kept"), 1);
assert.equal((await act(one, "dispute", { reason: "untrue" })).status, 409, "one ruling each");
await db.feedback.update({ where: { id: fid }, data: { status: "held", decidedAt: null } });
assert.equal((await feedbackOn(anon, ids.one)).count, 0, "held isn't public");
assert.equal((await one(`/opportunities/${oppId}`)).data.opportunity.theirFeedback, null, "nor shown to them");
assert.equal((await decide("remove")).status, 200);
assert.equal((await feedbackOn(anon, ids.one)).count, 0);
assert.equal((await db.feedback.findUnique({ where: { id: fid } })).comment, good.comment, "the row stays");
assert.equal((await decide("publish")).status, 404, "decided once");
ok("disputed or held feedback is off the profile until an admin keeps or removes it; the record is never deleted");

// ── A private report ─────────────────────────────────────────────────────
const problem = (c, body) => c(`/opportunities/${oppId}/problem`, { method: "POST", body });
const wrong = { reason: "payment", note: "Second invoice still unpaid." };
assert.equal((await problem(outsider, wrong)).status, 403);
assert.equal((await problem(one, { ...wrong, reason: "x" })).status, 400);
assert.equal((await problem(one, { ...wrong, note: "" })).status, 400);
const before = await db.activityEvent.count({ where: { businessId: ids.poster } });
const told = await problem(one, wrong);
assert.equal(told.status, 201, JSON.stringify(told.data));
assert.equal(told.data.opportunity.problemReported, true);
assert.equal((await problem(one, wrong)).status, 409);
theirs = (await poster(`/opportunities/${oppId}`)).data;
assert.equal(theirs.opportunity.problemReported, false);
assert.ok(!JSON.stringify(theirs).includes("unpaid"));
assert.equal(await db.activityEvent.count({ where: { businessId: ids.poster } }), before, "no notification");
assert.equal((await one("/admin/problem-reports")).status, 403);
const report = (await admin("/admin/problem-reports")).data.reports.find((r) => r.opportunity.id === oppId);
assert.equal(report.againstBusiness.id, ids.poster);
assert.equal(report.againstTotal, 1);
assert.equal(report.note, undefined, "the list says nothing they wrote");
assert.equal((await one(`/admin/problem-reports/${report.id}/open`, { method: "POST" })).status, 403);
assert.match((await admin(`/admin/problem-reports/${report.id}/open`, { method: "POST" })).data.note, /unpaid/);
assert.equal(await db.auditLog.count({ where: { action: "problem.opened", businessId: ids.poster } }), 1, "reading it is written down");
const close = (body) => admin(`/admin/problem-reports/${report.id}/close`, { method: "POST", body });
assert.equal((await close({})).status, 400);
assert.equal((await close({ note: "Called both; paid on Friday." })).status, 200);
assert.ok(!(await admin("/admin/problem-reports")).data.reports.some((r) => r.id === report.id));
ok("a problem goes to ABRI only: the other business is neither told nor shown; admins close it with a note");

// ── A second job for the same pair ───────────────────────────────────────
const again = (await poster("/opportunities", { method: "POST", body: { title: "Another contract", detail: "As before." } })).data.opportunity.id;
await one(`/opportunities/${again}/replies`, { method: "POST", body: { message: "Happy to.", ...how } });
const againReply = (await poster(`/opportunities/${again}`)).data.opportunity.replies[0].id;
await poster(`/opportunities/${again}/pick`, { method: "POST", body: { replyId: againReply } });
assert.equal((await leave(poster, good, again)).status, 400, "not before it's completed");
await poster(`/opportunities/${again}/complete`, { method: "POST" });
const more = await leave(poster, good, again);
assert.equal(more.status, 201, JSON.stringify(more.data));
assert.equal(more.data.opportunity.myFeedback.jobNumber, 2);
assert.equal(more.data.opportunity.endorsement.status, "pending", "still the one endorsement");
ok("each job gets its own feedback, numbered; the endorsement stays one per pair");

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
