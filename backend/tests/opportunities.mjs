// Opportunities: post a need → others reply → the poster picks partners →
// a project starts → its members report progress on a timeline → the poster
// completes or closes it. Plus who may see and do what along the way.
//
// Its own e2e-opp-* businesses and accounts; clears last run's at its start.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";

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

// Last run's rows. Opportunities cascade to replies, projects, participants,
// timeline and their notifications.
await db.opportunity.deleteMany({ where: { postedById: { in: allIds } } });
await db.activityEvent.deleteMany({ where: { OR: [{ businessId: { in: allIds } }, { actorBusinessId: { in: allIds } }] } });
await db.account.deleteMany({ where: { email: { startsWith: P } } });
await db.business.deleteMany({ where: { id: { in: allIds } } });

const hash = await hashPassword(PASSWORD);
for (const [key, id] of Object.entries(ids)) {
  await db.business.create({ data: { id, name: `E2E Opp ${key}`, category: "Law", location: "Petaling Jaya", verificationLevel: "L1" } });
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
assert.equal((await poster(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "me" } })).status, 400);
for (const [c, msg] of [[one, "We do supply agreements weekly."], [two, "Happy to help."], [three, "Interested."]]) {
  const r = await c(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: msg } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
}
assert.equal((await one(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "again" } })).status, 409);
assert.equal(await notes(ids.poster, "opportunity_reply"), 3);
ok("others reply once each (not the poster); the poster is notified per reply");

const asPoster = (await poster(`/opportunities/${oppId}`)).data.opportunity;
assert.equal(asPoster.replies.length, 3);
const asOne = (await one(`/opportunities/${oppId}`)).data.opportunity;
assert.equal(asOne.replies, null, "a replier must not see other replies");
assert.equal(asOne.myReply.message, "We do supply agreements weekly.");
assert.equal(asOne.canReply, false);
const asOutsider = (await outsider(`/opportunities/${oppId}`)).data.opportunity;
assert.equal(asOutsider.replies, null);
assert.equal(asOutsider.replyCount, 3);
assert.equal(asOutsider.canReply, true);
assert.ok((await one("/opportunities?view=working")).data.opportunities.some((o) => o.id === oppId && o.myReplyStatus === "pending"));
ok("only the poster sees every reply; a replier sees their own; everyone sees the count");

const withdrawn = await three(`/opportunities/${oppId}/reply`, { method: "DELETE" });
assert.equal(withdrawn.status, 200);
assert.equal(withdrawn.data.opportunity.myReply, null);
ok("a pending reply can be withdrawn");

// ── Picking → project ────────────────────────────────────────────────────
const replyOf = (biz) => asPoster.replies.find((r) => r.business.id === biz).id;
assert.equal((await one(`/opportunities/${oppId}/pick`, { method: "POST", body: { replyIds: [replyOf(ids.one)] } })).status, 403);
assert.equal((await poster(`/opportunities/${oppId}/pick`, { method: "POST", body: { replyIds: [] } })).status, 400);
ok("only the poster picks, and must pick someone");

const picked = await poster(`/opportunities/${oppId}/pick`, { method: "POST", body: { replyIds: [replyOf(ids.one)] } });
assert.equal(picked.status, 200, JSON.stringify(picked.data));
let o = picked.data.opportunity;
assert.equal(o.status, "in_progress");
assert.equal(o.project.status, "active");
assert.deepEqual(o.project.participants.map((p) => [p.business.id, p.role]), [[ids.poster, "owner"], [ids.one, "partner"]]);
assert.deepEqual(o.project.updates.map((u) => u.type), ["started", "joined"]);
assert.equal(await notes(ids.one, "opportunity_picked"), 1);
const event = await db.activityEvent.findFirst({ where: { businessId: ids.one, type: "opportunity_picked" } });
assert.equal(event.opportunityId, oppId, "notification must point at the opportunity");
ok("picking starts the project with poster + picked partner, notifies them, and links the notification");

assert.equal((await outsider(`/opportunities/${oppId}/replies`, { method: "POST", body: { message: "late" } })).status, 400);
assert.equal((await one(`/opportunities/${oppId}/reply`, { method: "DELETE" })).status, 400);
assert.equal((await poster(`/opportunities/${oppId}/pick`, { method: "POST", body: { replyIds: [replyOf(ids.one)] } })).status, 400);
ok("once in progress: no new replies, a picked reply can't be withdrawn or picked twice");

const added = await poster(`/opportunities/${oppId}/pick`, { method: "POST", body: { replyIds: [replyOf(ids.two)] } });
assert.equal(added.status, 200);
assert.equal(added.data.opportunity.project.participants.length, 3);
ok("the poster can add a partner later from the earlier replies");

// ── Timeline ─────────────────────────────────────────────────────────────
const upd = await one(`/opportunities/${oppId}/updates`, { method: "POST", body: { body: "First draft of the agreement sent." } });
assert.equal(upd.status, 201, JSON.stringify(upd.data));
assert.equal(await notes(ids.poster, "project_update"), 1);
assert.equal(await notes(ids.two, "project_update"), 1);
assert.equal(await notes(ids.one, "project_update"), 0, "the author isn't notified of their own update");
assert.equal((await outsider(`/opportunities/${oppId}/updates`, { method: "POST", body: { body: "hi" } })).status, 403);
assert.equal((await one(`/opportunities/${oppId}/updates`, { method: "POST", body: { body: "  " } })).status, 400);
ok("any member posts an update; the other members are notified; outsiders can't post");

const timeline = (await two(`/opportunities/${oppId}`)).data.opportunity.project;
assert.deepEqual(timeline.updates.map((u) => u.type), ["started", "joined", "joined", "update"]);
assert.equal(timeline.updates.at(-1).body, "First draft of the agreement sent.");
const outsiderView = (await outsider(`/opportunities/${oppId}`)).data.opportunity.project;
assert.equal(outsiderView.updates, null, "the timeline is for members only");
assert.equal(outsiderView.participants.length, 3);
ok("members read the timeline in order; outsiders see who's on it but not the timeline");

// ── Finishing ────────────────────────────────────────────────────────────
assert.equal((await one(`/opportunities/${oppId}/complete`, { method: "POST" })).status, 403);
const done = await poster(`/opportunities/${oppId}/complete`, { method: "POST", body: { note: "Signed. Thanks all." } });
assert.equal(done.status, 200);
o = done.data.opportunity;
assert.equal(o.status, "completed");
assert.equal(o.project.status, "completed");
assert.equal(o.project.updates.at(-1).type, "completed");
assert.equal(await notes(ids.one, "project_completed"), 1);
assert.equal((await one(`/opportunities/${oppId}/updates`, { method: "POST", body: { body: "late" } })).status, 400);
assert.ok(!(await outsider("/opportunities")).data.opportunities.some((x) => x.id === oppId), "a finished one leaves the open board");
ok("only the poster completes; members are told; the timeline closes; it leaves the open board");

const second = await poster("/opportunities", { method: "POST", body: { title: "Bookkeeper", detail: "Monthly books." } });
const secondId = second.data.opportunity.id;
await one(`/opportunities/${secondId}/replies`, { method: "POST", body: { message: "Can do." } });
const rid = (await poster(`/opportunities/${secondId}`)).data.opportunity.replies[0].id;
await poster(`/opportunities/${secondId}/pick`, { method: "POST", body: { replyIds: [rid] } });
const closed = await poster(`/opportunities/${secondId}/close`, { method: "POST" });
assert.equal(closed.data.opportunity.status, "closed");
assert.equal(closed.data.opportunity.project.status, "cancelled");
assert.equal(await notes(ids.one, "project_cancelled"), 1);
const third = await poster("/opportunities", { method: "POST", body: { title: "Never mind", detail: "x" } });
assert.equal((await poster(`/opportunities/${third.data.opportunity.id}/close`, { method: "POST" })).data.opportunity.status, "closed");
ok("closing cancels an active project and tells its members; closing with no project just closes");

const activity = await one("/businesses/me/activity");
assert.ok(activity.data.activity.some((a) => a.type === "opportunity_picked" && a.opportunityId === oppId), "activity feed carries opportunityId");
ok("the activity feed returns opportunityId so the notification can link to it");

await db.$disconnect();
console.log(`\n${pass} checks passed.`);
