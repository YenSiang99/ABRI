// Past work added by hand: with a business on ABRI, and with one that isn't,
// which is invited by email and has to join before it can confirm. Plus
// photos, taking a job off your profile, and feedback on it.
//
// Its own e2e-work-* businesses and accounts; clears last run's at its start.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";

// Set before the import: the reminder runs in this process, and must use the
// test database and send nothing even when this file is run on its own.
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.SMTP_HOST = "";
const { sendWorkInviteReminders } = await import("../src/lib/workInvites.js");

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-work-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

function client(cookie) {
  return async (path, { method = "GET", body, raw } = {}) => {
    const r = await fetch(`${API}${path}`, {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...(raw ? { "Content-Type": "application/octet-stream" } : {}) },
      body: raw ?? (body ? JSON.stringify(body) : undefined),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    let data = null;
    try { data = JSON.parse(buf); } catch { /* a picture */ }
    return { status: r.status, data, type: r.headers.get("content-type"), cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  };
}
const anon = client(null);
async function login(email) {
  const r = await anon("/auth/login", { method: "POST", body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, `login ${email} -> ${r.status}`);
  return client(r.cookie);
}

// Enough of a PNG for the server to read its size.
function png(w, h) {
  const b = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

const mine = { startsWith: P };
await db.portfolioEntry.deleteMany({ where: { proposedById: mine } });
await db.activityEvent.deleteMany({ where: { OR: [{ businessId: mine }, { actorBusinessId: mine }] } });
await db.networkEvent.deleteMany({ where: { subjectBusinessId: mine } });
await db.usageEvent.deleteMany({ where: { businessId: mine } });
await db.account.deleteMany({ where: { email: mine } });
await db.emailOptOut.deleteMany({ where: { email: mine } });
await db.business.deleteMany({ where: { id: mine } });

const hash = await hashPassword(PASSWORD);
const ids = { a: `${P}a`, b: `${P}b`, c: `${P}c`, listing: `${P}listing` };
for (const [key, id] of Object.entries(ids)) {
  const claimed = key !== "listing";
  await db.business.create({ data: { id, name: `E2E Work ${key}`, category: "Accounting & Tax", location: "Petaling Jaya", verificationLevel: claimed ? "L1" : "L0" } });
  if (claimed) await db.account.create({ data: { email: `${id}@e2e.test`, phone: "60100000000", name: key, role: "Director", passwordHash: hash, emailVerified: true, businessId: id, claimStatus: "approved", verificationMethod: "manual" } });
}
const [a, b, c] = [await login(`${ids.a}@e2e.test`), await login(`${ids.b}@e2e.test`), await login(`${ids.c}@e2e.test`)];
const job = (over = {}) => ({ title: "Office renovation", note: "Two floors, six weeks.", occurredOn: "2026-03-01T00:00:00.000Z", serviceProvidedById: ids.a, ...over });
const add = (who, over) => who("/portfolio", { method: "POST", body: job(over) });
const post = (who, path, body = {}) => who(path, { method: "POST", body });
const shown = async (who, id) => (await who(`/portfolio/for/${id}`)).data;
const notes = (businessId, type) => db.activityEvent.count({ where: { businessId, type } });

console.log("\n1. With a business on ABRI");
assert.equal((await add(a, { businessId: ids.b, title: " " })).status, 400);
assert.equal((await add(a, { businessId: ids.b, title: "x".repeat(81) })).status, 400);
assert.equal((await add(a, { businessId: ids.b, serviceProvidedById: ids.c })).status, 400, "a third business can't have done it");
let r = await add(a, { businessId: ids.b, service: "Bookkeeping" });
assert.equal(r.status, 201, JSON.stringify(r.data));
const first = r.data.entry.id;
assert.equal(await notes(ids.b, "portfolio_proposed"), 1);
assert.equal((await shown(anon, ids.a)).work.length, 0, "not public until confirmed");
assert.equal((await shown(b, ids.a)).work.length, 0, "nor on their profile to the other business");
assert.equal((await shown(a, ids.a)).work[0].pending, true, "the owner sees it waiting");
assert.equal((await post(b, `/portfolio/${first}/feedback`, { tags: ["quality", "on_time"], comment: "Good" })).status, 400, "no feedback yet");

const up = await a(`/portfolio/${first}/photos`, { method: "POST", raw: png(800, 600) });
assert.equal(up.status, 201, JSON.stringify(up.data));
assert.equal((await a(`/portfolio/${first}/photos`, { method: "POST", raw: Buffer.from("not a picture") })).status, 400);
assert.equal((await c(`/portfolio/${first}/photos`, { method: "POST", raw: png(800, 600) })).status, 404);
assert.equal((await anon(up.data.photo.url)).status, 404, "a waiting job's photo isn't public");
assert.equal((await b(up.data.photo.url)).type, "image/png", "the business asked to confirm sees it");
assert.equal((await post(b, `/portfolio/${first}/confirm`)).status, 200);
assert.equal((await anon(up.data.photo.url)).status, 200);
const onA = (await shown(anon, ids.a)).work[0];
const onB = (await shown(anon, ids.b)).work[0];
assert.deepEqual([onA.title, onA.service, onA.role, onA.other.id, onA.photos.length], ["Office renovation", "Bookkeeping", "vendor", ids.b, 1]);
assert.deepEqual([onB.role, onB.other.id, onB.photos.length], ["customer", ids.a, 0], "each side's photos are on its own profile");
assert.equal(onA.pending, undefined);
for (let i = 0; i < 3; i++) assert.equal((await a(`/portfolio/${first}/photos`, { method: "POST", raw: png(800, 600) })).status, 201);
assert.equal((await a(`/portfolio/${first}/photos`, { method: "POST", raw: png(800, 600) })).status, 400, "four at most");
assert.equal((await b(up.data.photo.url, { method: "DELETE" })).status, 404);
assert.equal((await a(up.data.photo.url, { method: "DELETE" })).status, 200);
assert.equal((await anon(up.data.photo.url)).status, 404);
ok("waits for the other side, then shows on both, each with its own photos");

console.log("\n2. Feedback on it, and taking it off your profile");
assert.equal((await b("/portfolio/feedback/waiting")).data.jobs[0].id, first);
assert.equal((await a("/portfolio/feedback/waiting")).data.jobs.length, 0, "only the business that hired is asked");
assert.equal((await post(a, `/portfolio/${first}/feedback`, { tags: ["quality", "on_time"], comment: "Nice client" })).status, 403);
assert.equal((await shown(a, ids.a)).work[0].canLeaveFeedback, false);
r = await post(b, `/portfolio/${first}/feedback`, { tags: ["quality", "on_time"], comment: "Tidy and on schedule." });
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.equal(r.data.feedback.fromRole, "customer");
assert.equal((await post(b, `/portfolio/${first}/feedback`, { tags: ["quality", "on_time"], comment: "Again" })).status, 409);
assert.equal((await post(c, `/portfolio/${first}/feedback`, { tags: ["quality", "on_time"], comment: "Me too" })).status, 404);
let page = await shown(anon, ids.a);
assert.equal(page.work[0].received.comment, "Tidy and on schedule.");
assert.equal(page.topTags.length, 2);
assert.equal((await post(a, `/portfolio/${first}/hide`)).status, 200);
page = await shown(anon, ids.a);
assert.deepEqual([page.work.length, page.topTags.length], [0, 0], "gone, with its feedback");
assert.equal((await shown(anon, ids.b)).work.length, 1, "the other profile keeps it");
assert.equal((await shown(a, ids.a)).work[0].hidden, true);
await post(a, `/portfolio/${first}/show`);
assert.equal((await shown(anon, ids.a)).work.length, 1);
ok("feedback isn't only for ABRI jobs; hiding a job touches only your own profile");

console.log("\n3. With a business that isn't on ABRI");
const guest = `${P}guest@e2e.test`;
assert.equal((await add(a, { inviteName: "Kedai Baru" })).status, 400, "needs an email");
assert.equal((await add(a, { inviteName: "Kedai Baru", inviteEmail: "nope" })).status, 400);
assert.equal((await add(a, { inviteName: "Me", inviteEmail: `${ids.a}@e2e.test` })).status, 400, "not your own");
r = await add(a, { inviteName: "Kedai Baru", inviteEmail: guest.toUpperCase() });
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.ok(!JSON.stringify(r.data).includes("inviteToken"), "the member never gets the link");
const invited = await db.portfolioEntry.findUnique({ where: { id: r.data.entry.id } });
assert.deepEqual([invited.inviteEmail, invited.businessBId, Boolean(invited.inviteSentAt)], [guest, null, true]);
const second = await db.portfolioEntry.findUnique({ where: { id: (await add(a, { title: "Signage", inviteName: "Kedai Baru", inviteEmail: guest })).data.entry.id } });
assert.equal(second.inviteSentAt, null, "one email covers both jobs");
const waitingRow = (await shown(a, ids.a)).work.find((w) => w.id === invited.id);
assert.deepEqual([waitingRow.other.name, waitingRow.invitedEmail], ["Kedai Baru", guest]);
assert.equal((await shown(anon, ids.a)).work.length, 1, "unconfirmed work isn't public");

r = await anon(`/portfolio/invite/${invited.inviteToken}`);
assert.deepEqual([r.status, r.data.invite.title, r.data.invite.from.id, r.data.invite.status], [200, "Office renovation", ids.a, "pending"]);
assert.ok(!JSON.stringify(r.data).includes(guest), "the page doesn't show the address");
assert.equal((await anon("/portfolio/invite/nonsense")).status, 404);
assert.equal((await post(anon, `/portfolio/invite/${invited.inviteToken}/attach`)).status, 401, "a link alone can't confirm");
assert.equal((await post(a, `/portfolio/invite/${invited.inviteToken}/attach`)).status, 400, "nor can the business that asked");

r = await anon("/businesses/claim", { method: "POST", body: {
  businessName: "E2E Work Kedai Baru Sebenar", category: "Law", location: "Petaling Jaya", ssm: "202401000077",
  repName: "Owner", repEmail: guest, repPhone: "60120000000", repRole: "Director", password: PASSWORD } });
assert.equal(r.status, 201, JSON.stringify(r.data));
const guestBiz = r.data.business.id;
assert.equal((await db.portfolioEntry.findUnique({ where: { id: invited.id } })).businessBId, null, "not before they own it");
assert.equal((await anon(`/auth/verify-claim/${r.data.token}`, { method: "POST" })).status, 200);
const g = await login(guest);
const inbox = (await g("/portfolio?status=pending")).data.entries;
assert.deepEqual(inbox.map((e) => e.title).sort(), ["Office renovation", "Signage"], "both jobs are waiting for them");
assert.equal((await shown(a, ids.a)).work.find((w) => w.id === invited.id).other.name, "Kedai Baru", "the member isn't told who that inbox was until they confirm");
assert.equal((await post(g, `/portfolio/${invited.id}/confirm`)).status, 200);
const done = (await shown(anon, ids.a)).work.find((w) => w.id === invited.id);
assert.deepEqual([done.other.id, done.other.name, done.role], [guestBiz, "E2E Work Kedai Baru Sebenar", "vendor"], "their real name, not the typed one");
assert.equal((await shown(anon, guestBiz)).work.length, 1);
ok("they're emailed, join, claim, and only then can confirm; it carries the name they claimed");

console.log("\n4. An unclaimed listing, another address, saying no, and no more emails");
r = await add(a, { businessId: ids.listing });
assert.equal(r.status, 400, "a listing nobody has claimed needs an email too");
r = await add(a, { businessId: ids.listing, inviteEmail: `${P}x@e2e.test`, serviceProvidedById: ids.listing });
assert.equal(r.status, 201, JSON.stringify(r.data));
let row = await db.portfolioEntry.findUnique({ where: { id: r.data.entry.id } });
assert.equal((await anon(`/portfolio/invite/${row.inviteToken}`)).data.invite.listingId, ids.listing);
// Forwarded to somebody already on ABRI under another address.
assert.equal((await post(c, `/portfolio/invite/${row.inviteToken}/attach`)).status, 200);
row = await db.portfolioEntry.findUnique({ where: { id: row.id } });
assert.ok([row.businessAId, row.businessBId].includes(ids.c));
assert.equal(row.serviceProvidedById, ids.c, "who did the work moves with it");
assert.equal((await post(b, `/portfolio/invite/${row.inviteToken}/attach`)).status, 409, "first come");

r = await add(a, { inviteName: "Wrong Co", inviteEmail: `${P}no@e2e.test` });
row = await db.portfolioEntry.findUnique({ where: { id: r.data.entry.id } });
assert.equal((await post(anon, `/portfolio/invite/${row.inviteToken}/decline`)).status, 200);
assert.equal((await post(anon, `/portfolio/invite/${row.inviteToken}/decline`)).status, 409);
assert.equal((await shown(a, ids.a)).work.some((w) => w.id === row.id), false);
assert.equal((await post(anon, `/portfolio/invite/${row.inviteToken}/stop`)).status, 200);
assert.equal((await add(a, { inviteName: "Wrong Co", inviteEmail: `${P}no@e2e.test` })).status, 400, "opted out, by anyone");
assert.equal((await add(b, { inviteName: "Wrong Co", inviteEmail: `${P}no@e2e.test`, serviceProvidedById: ids.b })).status, 400);
ok("the listing's id rides along, a forwarded link still works once, no needs no account, and stop means stop");

console.log("\n5. One reminder, and ten invitations a month");
r = await add(b, { inviteName: "Slow Co", inviteEmail: `${P}slow@e2e.test`, serviceProvidedById: ids.b });
const slow = r.data.entry.id;
await sendWorkInviteReminders(new Date());
assert.equal((await db.portfolioEntry.findUnique({ where: { id: slow } })).inviteRemindedAt, null, "not on day one");
const later = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
await sendWorkInviteReminders(later);
assert.ok((await db.portfolioEntry.findUnique({ where: { id: slow } })).inviteRemindedAt, "once, after a week");
assert.equal(await sendWorkInviteReminders(later), 0, "never twice");
for (let i = 0; i < 9; i++) assert.equal((await add(b, { inviteName: `Co ${i}`, inviteEmail: `${P}n${i}@e2e.test`, serviceProvidedById: ids.b })).status, 201);
r = await add(b, { inviteName: "Co 10", inviteEmail: `${P}n10@e2e.test`, serviceProvidedById: ids.b });
assert.equal(r.status, 402, JSON.stringify(r.data));
assert.match(r.data.error, /10 invitations this month/);
assert.equal((await add(b, { businessId: ids.c, serviceProvidedById: ids.b })).status, 201, "a business on ABRI needs no email");
ok("one reminder after a week, ten invitation emails a month");

console.log(`\n${pass} checks passed.`);
await db.$disconnect();
