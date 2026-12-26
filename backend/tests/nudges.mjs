// Follow-up emails (lib/nudges.js): who is due each of the 16, that each stops
// once the thing is done, the daily and weekly limits, sending hours, and the
// ways to turn them off. Nothing is really sent: the runs here hand each email
// to the test instead.
//
// Its own e2e-nudge-* businesses and accounts, cleared at its start and end.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.FRONTEND_URL ??= "http://localhost:5173";
const { describeNudges, runNudges, dueStep, inSendingHours, RULES } = await import("../src/lib/nudges.js");

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-nudge-";
const PASSWORD = "e2e-password-123";
const CATEGORY = "E2E Nudge Trade";
const DAY = 86_400_000;
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

// A Wednesday, 10am in Malaysia, in the second week of a month.
const NOW = new Date("2026-12-09T02:00:00Z");
const back = (days, from = NOW) => new Date(from.getTime() - days * DAY);

const mine = { startsWith: P };
async function clear() {
  await db.appSetting.deleteMany({ where: { key: { startsWith: "nudges.off." } } });
  await db.auditLog.deleteMany({ where: { action: { startsWith: "email.turned_" } } });
  await db.feedback.deleteMany({ where: { fromBusinessId: mine } });
  await db.portfolioEntry.deleteMany({ where: { proposedById: mine } });
  await db.opportunityReply.deleteMany({ where: { businessId: mine } });
  await db.opportunity.deleteMany({ where: { postedById: mine } });
  await db.connection.deleteMany({ where: { OR: [{ businessAId: mine }, { businessBId: mine }] } });
  await db.activityEvent.deleteMany({ where: { OR: [{ businessId: mine }, { actorBusinessId: mine }] } });
  await db.profileView.deleteMany({ where: { viewedId: mine } });
  await db.usageEvent.deleteMany({ where: { businessId: mine } });
  await db.upgradeRequest.deleteMany({ where: { businessId: mine } });
  await db.auditLog.deleteMany({ where: { OR: [{ businessId: mine }, { otherBusinessId: mine }, { accountEmail: mine }] } });
  await db.emailVerificationToken.deleteMany({ where: { email: mine } });
  await db.emailOptOut.deleteMany({ where: { email: mine } });
  await db.mailEvent.deleteMany({ where: { email: mine } });
  await db.account.deleteMany({ where: { email: mine } });
  await db.business.deleteMany({ where: { id: mine } });
}
await clear();

const passwordHash = await hashPassword(PASSWORD);
let n = 0;
// Complete, verified and seen today, so only what a check sets up is due.
async function member(name, { business = {}, account = {} } = {}) {
  const id = `${P}${name}-${++n}`.toLowerCase().replace(/ /g, "-");
  const b = await db.business.create({
    data: {
      id, name: `Nudge ${name}`, category: CATEGORY, location: "Kuala Lumpur", verificationLevel: "L2", ssm: "202001000001",
      logoKey: "x", description: "A business with a description that is long enough.", services: ["Something"], ...business,
    },
  });
  const a = await db.account.create({
    data: {
      email: `${id}@e2e.test`, phone: "0123", name: "Nudge Tester", role: "Owner", passwordHash, emailVerified: true,
      businessId: b.id, claimStatus: "approved", claimApprovedAt: back(100), createdAt: back(100), lastSeenAt: back(0), ...account,
    },
  });
  return { ...a, business: b };
}
const post = (by, data = {}) =>
  db.opportunity.create({ data: { postedById: by.businessId, title: "Boxes for a launch", detail: "x", category: "Other", createdAt: back(60), ...data } });

// Runs for these accounts only and returns what they'd have been sent.
async function run(accounts, now = NOW, extra = {}) {
  const out = [];
  await runNudges({ now, accountIds: accounts.map((a) => a.id), send: async (account, group, token, mail) => out.push({ to: account.id, group, token, ...mail }), ...extra });
  return out;
}
const one = async (account, now) => {
  const out = await run([account], now);
  assert.ok(out.length <= 1, `one email at most, got ${out.map((m) => m.subject)}`);
  return out[0] ?? null;
};
const none = async (account, now, why) => assert.equal((await one(account, now))?.subject, undefined, why);

console.log("nudges");

{
  assert.equal(RULES.length, 16);
  assert.equal(inSendingHours(new Date("2026-12-09T00:59:00Z")), false, "8:59");
  assert.equal(inSendingHours(new Date("2026-12-09T01:00:00Z")), true, "9:00");
  assert.equal(inSendingHours(new Date("2026-12-09T10:00:00Z")), false, "18:00");
  assert.equal(inSendingHours(new Date("2026-12-12T04:00:00Z")), false, "Saturday");
  assert.equal(inSendingHours(new Date("2026-12-13T17:30:00Z")), false, "Monday 1:30am here, still Sunday in UTC");
  ok("weekdays 9am to 6pm, Malaysia time");

  assert.equal(dueStep([1, 3], back(0.5), [], NOW), 0);
  assert.equal(dueStep([1, 3], back(1), [], NOW), 1);
  assert.equal(dueStep([1, 3], back(3), [{ step: 1, sentAt: back(2) }], NOW), 2);
  assert.equal(dueStep([1, 3], back(3), [{ step: 1, sentAt: back(0.5) }], NOW), 0, "keeps the gap when the first was late");
  assert.equal(dueStep([1, 3], back(9), [{ step: 2, sentAt: back(5) }], NOW), 0, "never a third");
  assert.equal(dueStep([1, 3], back(40), [], NOW), 0, "too old to bring up");
  ok("two reminders at most, spaced out, and none about old things");
}

// ── A. Started, not finished ───────────────────────────────────────────────
{
  const a = await member("Unconfirmed", { account: { emailVerified: false, claimStatus: "pending", createdAt: back(1.1) } });
  const token = await db.emailVerificationToken.create({ data: { email: a.email, accountId: a.id, expiresAt: back(0.1) } });
  const m = await one(a);
  assert.equal(m.subject, "One click left to claim Nudge Unconfirmed");
  assert.equal(m.path, `/verify-claim/${token.token}`);
  assert.ok((await db.emailVerificationToken.findUnique({ where: { token: token.token } })).expiresAt > NOW, "the link works again");
  await none(a, NOW, "not the same one twice");
  assert.ok(await one(a, back(-2)), "and once more on day 3");
  await none(a, back(-5), "then no more");
  ok("email not confirmed: day 1 and day 3, with a link that works");

  const b = await member("Confirmed", { account: { emailVerified: false, claimStatus: "pending", createdAt: back(1.1) } });
  await db.account.update({ where: { id: b.id }, data: { emailVerified: true } });
  await none(b, NOW);
  ok("nothing once it's confirmed");
}
{
  const a = await member("Nobody", { account: { businessId: null, claimStatus: null, createdAt: back(1.1) } });
  assert.equal((await one(a)).subject, "Is your business already on ABRI?");
  const b = await member("Claiming", { account: { claimStatus: "pending", createdAt: back(1.1) } });
  await none(b, NOW, "a claim is waiting for us, not for them");
  ok("no business claimed");
}
{
  const a = await member("Papers", { business: { verificationLevel: "L1", ssm: null }, account: { claimApprovedAt: back(2.1) } });
  assert.equal((await one(a)).subject, "You're one document away from ABRI Verified");
  await db.business.update({ where: { id: a.businessId }, data: { ssm: "202001000002" } });
  await none(a, back(-6), "sent them: no second reminder");
  ok("no SSM documents, and quiet once they're sent");
}
{
  const other = await member("Poster");
  const o = await post(other);
  const a = await member("Drafter");
  const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: a.email, password: PASSWORD }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const call = (path, method, body) => fetch(`${API}${path}`, { method, headers: { cookie, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const age = (days) => db.unfinishedAction.updateMany({ where: { accountId: a.id }, data: { at: back(days) } });

  assert.equal((await call("/mail/unfinished", "POST", { kind: "reply", key: "nope" })).status, 404);
  assert.equal((await call("/mail/unfinished", "POST", { kind: "other" })).status, 400);
  assert.equal((await call("/mail/unfinished", "POST", { kind: "reply", key: o.id })).status, 200);
  await age(1.1);
  const m = await one(a);
  assert.equal(m.subject, "Your reply hasn't been sent yet");
  assert.equal(m.path, `/app/opportunities/${o.id}`);
  await db.nudge.deleteMany({ where: { accountId: a.id } });
  const sent = await call(`/opportunities/${o.id}/replies`, "POST", { message: "We can do this.", contactMethod: "whatsapp", contactValue: "0123456789" });
  assert.equal(sent.status, 201, await sent.text());
  assert.equal(await db.unfinishedAction.count({ where: { accountId: a.id } }), 0, "sending it clears the note");

  await call("/mail/unfinished", "POST", { kind: "post" });
  await age(1.1);
  assert.equal((await one(a)).subject, "Your opportunity is still waiting to be posted");
  await db.nudge.deleteMany({ where: { accountId: a.id } });
  await db.business.update({ where: { id: a.businessId }, data: { verificationLevel: "L1" } });
  await none(a, NOW, "couldn't post it yet");
  await db.business.update({ where: { id: a.businessId }, data: { verificationLevel: "L2" } });
  await call("/mail/unfinished", "POST", { kind: "post", done: true });
  await none(a, NOW, "they cleared it");
  ok("a post or reply left unsent, and quiet once sent, cleared or not possible");

  // Preferences and the link in the email, on the same signed-in member.
  await db.unfinishedAction.create({ data: { accountId: a.id, kind: "post", at: back(1.1) } });
  const mail = await one(a);
  const anon = (path, method = "GET", body = undefined, type = "application/json") =>
    fetch(`${API}/mail/stop/${path}`, { method, headers: { "Content-Type": type }, body });
  const prefs = async () => (await (await call("/mail/preferences", "GET")).json()).preferences;
  assert.deepEqual(await prefs(), { waiting: true, reminders: true, news: true });
  assert.equal((await (await anon(mail.token)).json()).group, "reminders");
  assert.equal((await prefs()).reminders, true, "opening the link changes nothing");
  assert.equal((await anon(`${mail.token}/one-click`, "POST", "List-Unsubscribe=One-Click", "application/x-www-form-urlencoded")).status, 200);
  assert.deepEqual(await prefs(), { waiting: true, reminders: false, news: true });
  assert.equal((await anon(mail.token, "POST", JSON.stringify({ all: true }))).status, 200);
  assert.deepEqual(await prefs(), { waiting: false, reminders: false, news: false });
  assert.equal((await anon("made-up-token")).status, 404);
  await db.nudge.deleteMany({ where: { accountId: a.id } });
  await none(a, NOW, "switched off");
  assert.equal((await call("/mail/preferences", "PUT", { group: "reminders", on: true })).status, 200);
  assert.ok(await one(a), "and back on");
  assert.equal((await call("/mail/preferences", "PUT", { group: "isAdmin", on: true })).status, 400);
  assert.equal((await fetch(`${API}/mail/preferences`)).status, 401);
  ok("stopping them: the page, the mail app's button, all at once, and Settings");
}
{
  const look = (a) => db.unfinishedAction.create({ data: { accountId: a.id, kind: "plan", at: back(2.1) } });
  const a = await member("Looker"); await look(a);
  const m = await one(a);
  assert.equal(m.subject, "Still thinking about Plus?");
  assert.match(m.message, /^20 replies a month instead of 2/);
  await none(a, back(-4), "once only");
  const founder = await member("Founder", { business: { isFoundingMember: true } }); await look(founder);
  await none(founder, NOW, "never a Founding member");
  const asked = await member("Asked"); await look(asked);
  await db.upgradeRequest.create({ data: { businessId: asked.businessId, accountId: asked.id, tier: "plus" } });
  await none(asked, NOW, "already asked");
  ok("looked at a plan: once, never Founding members or someone who asked");
}

// ── B. Somebody is waiting ─────────────────────────────────────────────────
const reply = async (o, by, at, data = {}) => {
  await db.opportunityReply.create({ data: { opportunityId: o.id, businessId: by.businessId, message: "x", createdAt: at, ...data } });
  await db.activityEvent.create({ data: { businessId: o.postedById, actorBusinessId: by.businessId, type: "opportunity_reply", opportunityId: o.id, createdAt: at } });
};
const [v1, v2, v3] = [await member("V1"), await member("V2"), await member("V3")];
{
  const a = await member("Replied");
  const o = await post(a);
  await reply(o, v1, back(0.1)); await reply(o, v2, back(0.1)); await reply(o, v3, back(0.05));
  const m = await one(a);
  assert.equal(m.subject, "3 businesses replied to your opportunity");
  assert.equal(m.group, "waiting");
  await none(a, back(-0.1), "one a day");
  await none(a, back(-1), "nothing new since");
  await db.opportunityReply.deleteMany({ where: { opportunityId: o.id, businessId: v3.businessId } });
  assert.equal((await one(a, back(-7.2))).subject, "2 businesses are waiting to hear from you");
  await db.opportunity.update({ where: { id: o.id }, data: { status: "closed" } });
  await db.nudge.deleteMany({ where: { accountId: a.id } });
  await none(a, back(-7.2), "closed");
  ok("new replies in one email; nobody chosen after a week");

  const b = await member("Read");
  await reply(await post(b), v1, back(0.1));
  await db.activityEvent.updateMany({ where: { businessId: b.businessId }, data: { readAt: NOW } });
  await none(b, NOW, "already seen in the app");
  ok("not about replies they've already seen");
}
{
  const buyer = await member("Buyer");
  const a = await member("Chosen");
  const o = await post(buyer, { status: "in_progress" });
  const sunday = new Date("2026-12-06T14:00:00Z");
  await reply(o, a, back(1, sunday), { status: "picked", pickedAt: sunday });
  const m = await one(a, sunday);
  assert.equal(m.subject, "Nudge Buyer chose you");
  await none(a, new Date(sunday.getTime() + 3_600_000), "once");
  ok("chosen: straight away, even on a Sunday night");
}
{
  const a = await member("Asked for");
  const connect = (by, days) => db.connection.create({ data: { source: "request", status: "pending", requestedById: by.businessId, businessAId: a.businessId, businessBId: by.businessId, createdAt: back(days) } });
  await connect(v1, 3.5); await connect(v2, 4); await connect(v3, 1);
  await db.portfolioEntry.create({ data: { status: "pending", businessAId: v1.businessId, businessBId: a.businessId, proposedById: v1.businessId, occurredOn: back(30), createdAt: back(5) } });
  assert.equal((await one(a)).subject, "Waiting for your answer: 2 connection requests and 1 past job to confirm");
  await none(a, back(-1), "said already");
  assert.equal((await one(a, back(-2.2))).subject, "Waiting for your answer: 1 connection request", "only the newer one");
  ok("requests waiting three days, in one email, each mentioned once");
}

// ── C. The job is done ─────────────────────────────────────────────────────
{
  const a = await member("Hirer");
  const o = await post(a, { status: "in_progress" });
  await reply(o, v1, back(35), { status: "picked", pickedAt: back(31) });
  await db.activityEvent.updateMany({ where: { businessId: a.businessId }, data: { createdAt: back(35) } });
  assert.equal((await one(a)).subject, "Is the job with Nudge V1 finished?");
  await db.opportunity.update({ where: { id: o.id }, data: { status: "completed" } });
  const entry = await db.portfolioEntry.create({
    data: { status: "confirmed", businessAId: a.businessId, businessBId: v1.businessId, proposedById: a.businessId, serviceProvidedById: v1.businessId, opportunityId: o.id, title: "Boxes", occurredOn: back(1), confirmedAt: back(3.1, back(-2)) },
  });
  const both = await run([a, v1], back(-2));
  assert.deepEqual(both.map((m) => [m.to, m.subject]), [[a.id, "How did Nudge V1 do?"]], "only the business that hired");
  await db.nudge.deleteMany({ where: { accountId: a.id } });
  await db.feedback.create({ data: { entryId: entry.id, fromBusinessId: a.businessId, toBusinessId: v1.businessId, fromRole: "customer", jobNumber: 1, tags: ["on_time", "quality"], comment: "Good." } });
  await none(a, back(-2), "left already");
  ok("job not marked completed; feedback asked only of the business that hired");
}

// ── D. Bring them back ─────────────────────────────────────────────────────
{
  const a = await member("Verified now");
  await db.activityEvent.create({ data: { businessId: a.businessId, type: "ssm_verified", createdAt: back(0.01) } });
  assert.equal((await one(a)).subject, "You're ABRI Verified");
  await db.nudge.deleteMany({ where: { accountId: a.id } });
  await db.business.update({ where: { id: a.businessId }, data: { verificationLevel: "L1", ssm: "1" } });
  await none(a, NOW, "taken back since");
  ok("just verified");
}
{
  const a = await member("Bare", { business: { logoKey: null, services: [] }, account: { claimApprovedAt: back(5.1) } });
  assert.equal((await one(a)).subject, "Nudge Bare is missing a logo and services");
  await none(a, back(-8), "once");
  ok("profile missing a logo, description or services");
}
{
  const first = new Date("2027-01-04T02:00:00Z");
  const a = await member("Viewed", { account: { lastSeenAt: first } });
  for (const v of [v1, v2]) await db.profileView.create({ data: { viewedId: a.businessId, viewerId: v.businessId, lastViewedAt: back(5, first) } });
  assert.equal((await one(a, first)).subject, "2 businesses viewed you this month");
  await none(a, back(-1, first), "once a month");
  await none(a, back(-14, first), "only in the first week");
  await db.nudge.deleteMany({ where: { accountId: a.id } });
  await db.profileView.deleteMany({ where: { viewedId: a.businessId } });
  await none(a, first, "nobody looked");
  ok("profile views, monthly and only if there were some");
}
{
  const a = await member("Caterer");
  const o = await post(v1, { category: CATEGORY, title: "Lunch for 40", createdAt: back(2) });
  await post(a, { category: CATEGORY, title: "My own", createdAt: back(2) });
  const m = await one(a);
  assert.equal(m.subject, `1 new opportunity in ${CATEGORY}`);
  assert.equal(m.path, `/app/opportunities/${o.id}`);
  await none(a, back(-2), "weekly");
  await none(a, back(-7), "the same one isn't news again");
  ok("new opportunities in their category, weekly, not their own");

  const gone = await member("Gone", { account: { lastSeenAt: back(31) } });
  assert.equal((await one(gone)).subject, `2 new opportunities came up in ${CATEGORY} while you were away`);
  await none(gone, back(-8), "once, and no weekly news while they're away");
  await db.opportunity.deleteMany({ where: { category: CATEGORY } });
  const quiet = await member("Quiet", { account: { lastSeenAt: back(31) } });
  await none(quiet, NOW, "nothing happened, so nothing to say");
  ok("away a month: once, and only with something to show");
}

// ── Limits ─────────────────────────────────────────────────────────────────
{
  const a = await member("Busy", { business: { logoKey: null }, account: { claimApprovedAt: back(5.1) } });
  await db.unfinishedAction.create({ data: { accountId: a.id, kind: "plan", at: back(2.1) } });
  await db.unfinishedAction.create({ data: { accountId: a.id, kind: "post", at: back(1.1) } });
  const got = [];
  for (let day = 0; day < 9; day++) for (const hour of [0, 3]) got.push(...(await run([a], back(-day - hour / 24))).map((m) => [day, m.subject]));
  assert.deepEqual(got.map(([d]) => d), [0, 1, 7], "Wednesday, Thursday, then the week after");
  ok("one a day and two in seven days; the third waits");

  const o = await post(a);
  await reply(o, v1, back(0.01));
  await db.nudge.deleteMany({ where: { accountId: a.id } });
  const subjects = (await run([a])).map((m) => m.subject);
  assert.equal(subjects.length, 2, "a reply and one reminder");
  assert.ok(subjects.includes("1 business replied to your opportunity"));
  ok("a new reply doesn't use up the limit");
}
{
  const bare = () => member("Unlucky", { business: { logoKey: null }, account: { claimApprovedAt: back(5.1) } });
  const bounced = await bare();
  await db.mailEvent.create({ data: { email: bounced.email, status: "bounced", createdAt: back(10) } });
  await none(bounced, NOW);
  const out = await bare();
  await db.emailOptOut.create({ data: { email: out.email } });
  await none(out, NOW);
  const admin = await bare();
  await db.account.update({ where: { id: admin.id }, data: { isAdmin: true } });
  await none(admin, NOW);
  const fake = await bare();
  let touched = 0;
  await runNudges({ now: NOW, send: async (account) => { if (account.id === fake.id) touched++; } });
  assert.equal(touched, 0, "a made-up address is never written to");
  await none(await bare(), new Date("2026-12-12T04:00:00Z"), "Saturday");
  const twice = await bare();
  const both = await Promise.all([run([twice]), run([twice])]);
  assert.equal(both.flat().length, 1, "two runs at once send it once");
  ok("not to bounced, opted-out, admin or made-up addresses, nor at weekends, nor twice");
}

// ── The admin's switches ───────────────────────────────────────────────────
{
  const all = await describeNudges(NOW);
  assert.deepEqual(all.emails.map((e) => e.kind).sort(), RULES.map((r) => r.kind).sort(), "every rule has words and a preview");
  for (const e of all.emails) for (const p of e.previews) assert.doesNotMatch(p.subject + p.html, /undefined|null|NaN|\[object/, e.kind);
  assert.equal(all.emails.find((e) => e.kind === "documents").previews.length, 2, "both reminders");
  ok("all 16 can be previewed");

  const a = await member("Switched", { business: { logoKey: null }, account: { claimApprovedAt: back(5.1) } });
  const boss = await member("Boss", { account: { isAdmin: true, businessId: null, claimStatus: null } });
  const signIn = async (who) => {
    const r = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: who.email, password: PASSWORD }) });
    const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    return (path, method = "GET", body = undefined) => fetch(`${API}/admin/emails${path}`, { method, headers: { cookie, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  };
  const asMember = await signIn(a);
  assert.equal((await asMember("")).status, 403);
  assert.equal((await asMember("/all", "PUT", { on: false })).status, 403);
  const admin = await signIn(boss);
  await passMfa(db, boss.email);
  const flip = async (kind, on) => {
    const r = await admin(`/${kind}`, "PUT", { on });
    assert.equal(r.status, 200);
    return r.json();
  };
  assert.equal((await flip("profile", false)).emails.find((e) => e.kind === "profile").on, false);
  await flip("profile", false);
  await none(a, NOW, "this one is off");
  await flip("profile", true);
  assert.equal((await flip("all", false)).on, false);
  await none(a, NOW, "all are off");
  await flip("all", true);
  assert.equal((await one(a)).subject, "Nudge Switched is missing a logo");
  assert.equal((await admin("/nope", "PUT", { on: false })).status, 404);
  assert.equal((await admin("/profile", "PUT", {})).status, 400);
  const log = await db.auditLog.findMany({ where: { actorId: boss.id, action: { startsWith: "email." } }, orderBy: { at: "asc" } });
  assert.deepEqual(log.map((l) => [l.action, l.about]), [
    ["email.turned_off", "Profile not finished"],
    ["email.turned_on", "Profile not finished"],
    ["email.turned_off", "All follow-up emails"],
    ["email.turned_on", "All follow-up emails"],
  ], "one entry per real change");
  ok("an admin turns one or all off, it stops, and it's logged; members can't");
}

await clear();
console.log(`\n${pass} checks passed.`);
await db.$disconnect();
