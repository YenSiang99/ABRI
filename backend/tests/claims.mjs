// Claiming a business, from the claimant's side — POST /businesses/claim,
// the confirm link, rival claims, the admin's part, and claiming again from
// inside the app.
//
// Since 11 Dec 2026 CONFIRMING YOUR EMAIL IS THE CLAIM: the link approves it,
// whatever email the claimant used (the team's call — people change inboxes
// and often can't reach the one we scraped). The business lands on L1 with
// the claimant's number on it, which is the verification queue; ABRI Verified
// stays an admin's decision. A claim nobody confirmed still waits for the
// admin, and a claim left pending from before the change still OWNS NOTHING
// (section 5: middleware/auth.js hides the businessId until approval).
//
// Needs the test API with no mail provider (tests/run-all.mjs blanks
// SMTP_HOST), so link tokens come back in the responses.
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password.js";
import assert from "node:assert";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";
const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-";
const PASSWORD = "e2e-password-123";
let pass = 0; const ok = (m) => { console.log("  ✓", m); pass++; };
for (let i = 1; i <= 6; i++) { try { await db.$queryRaw`select 1`; break; } catch { await new Promise(r=>setTimeout(r,4000)); } }

// A session-carrying client. `cookie` comes from whichever response set it.
function client(cookie) {
  return async (path, o = {}) => {
    const r = await fetch(`${API}${path}`, { method: o.method ?? "GET",
      headers: { ...(cookie ? { cookie } : {}), ...(o.body ? { "Content-Type": "application/json" } : {}) },
      body: o.body ? JSON.stringify(o.body) : undefined });
    return { status: r.status, data: await r.json().catch(() => null), cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  };
}
const anon = client(null);
async function login(email) {
  const r = await anon("/auth/login", { method: "POST", body: { email, password: PASSWORD } });
  return { ...r, as: r.status === 200 ? client(r.cookie) : null };
}

// ── Clean slate: everything this suite made last time ──────────────────────
// The claimants, and the businesses their claims created (ids are slugs of
// the names below, so they share the e2e-claim- prefix).
const claimants = await db.account.findMany({ where: { email: { startsWith: `${P}claim` } } });
await db.deferredConnection.deleteMany({ where: { accountId: { in: claimants.map((a) => a.id) } } });
await db.account.deleteMany({ where: { email: { startsWith: `${P}claim` } } });
const made = await db.business.findMany({ where: { id: { startsWith: `${P}claim-` } }, select: { id: true } });
const madeIds = made.map((b) => b.id);
await db.connection.deleteMany({ where: { OR: [{ businessAId: { in: madeIds } }, { businessBId: { in: madeIds } }] } });
await db.deferredConnection.deleteMany({ where: { businessId: { in: madeIds } } });
await db.card.deleteMany({ where: { businessId: { in: madeIds } } });
await db.networkEvent.deleteMany({ where: { subjectBusinessId: { in: madeIds } } });
await db.activityEvent.deleteMany({ where: { OR: [{ businessId: { in: madeIds } }, { actorBusinessId: { in: madeIds } }] } });
await db.sourceRecord.deleteMany({ where: { sourceId: { startsWith: `${P}claim` } } });
await db.business.deleteMany({ where: { id: { in: madeIds } } });

const hash = await hashPassword(PASSWORD);
await db.account.upsert({
  where: { email: `${P}admin@e2e.test` },
  update: { isAdmin: true, emailVerified: true, passwordHash: hash, businessId: null },
  create: { email: `${P}admin@e2e.test`, phone: "60100000000", name: "E2E Admin", role: "Admin",
            passwordHash: hash, emailVerified: true, isAdmin: true },
});
const admin = (await login(`${P}admin@e2e.test`)).as;
await passMfa(db, "e2e-admin@e2e.test");

const claimBody = (email, extra = {}) => ({
  businessName: "E2E Claim Flow", category: "Law", location: "Petaling Jaya", ssm: "202401000001",
  repName: "Claimant", repEmail: email, repPhone: "60120000000", repRole: "Director", password: PASSWORD,
  ...extra,
});

// ─────────────────────────────────────────────────────────────────────────
console.log("\n1. A claim waits only on the confirm link");
let r = await anon("/businesses/claim", { method: "POST", body: claimBody(`${P}claim-a@e2e.test`, { ssm: "" }) });
assert.equal(r.status, 400, "a claim without an SSM number is refused");
// The claimant tapped a2's card while logged out; the card's token rides
// along (cards.mjs covers what a business id in its place gets).
await db.card.deleteMany({ where: { businessId: `${P}a2` } });
const a2Card = await db.card.create({ data: { businessId: `${P}a2`, token: "e2eClaimsA2CardToken00" } });
r = await anon("/businesses/claim", { method: "POST",
  body: claimBody(`${P}claim-a@e2e.test`, { connectCardToken: a2Card.token }) });
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.equal(r.data.requiresAdminApproval, undefined, "no admin wait any more");
assert.equal(r.data.verificationMethod, "email-confirmed");
assert.equal(r.data.codeEmail, undefined, "and no listing-email code on offer");
assert.ok(r.data.token, "no mail provider in tests, so the confirm token comes back");
const tokenA = r.data.token;
const bizId = r.data.business.id;
assert.ok(bizId.startsWith(`${P}claim-`), `the new listing's id is a slug of its name: ${bizId}`);
ok("claim submitted: pending until the confirm link, with a token");

r = await login(`${P}claim-a@e2e.test`);
assert.equal(r.status, 403, "an unconfirmed email still can't log in");
ok("login is refused until the email is confirmed");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n2. A rival claims the same listing before the first confirms");
r = await anon("/businesses/claim", { method: "POST", body: claimBody(`${P}claim-b@e2e.test`, { businessId: bizId, ssm: "199901000009" }) });
assert.equal(r.status, 201, JSON.stringify(r.data));
const tokenB = r.data.token;
const accountA = await db.account.findUnique({ where: { email: `${P}claim-a@e2e.test` } });
assert.equal(accountA.claimStatus, "pending");
assert.equal(accountA.claimSsm, "202401000001", "the number waits on the claimant's account");
assert.equal((await db.business.findUnique({ where: { id: bizId } })).ssm, null, "not on the business, which nobody owns yet");

// What the registers say: this listing's number is A's, and B's number
// belongs to another listing altogether.
await db.sourceRecord.create({ data: { businessId: bizId, source: "manual", sourceId: `${P}claim-1`, ssm: "202401000001", ssmNormalized: "202401000001" } });
await db.sourceRecord.create({ data: { businessId: `${P}a2`, source: "manual", sourceId: `${P}claim-2`, ssm: "199901000009", ssmNormalized: "199901000009" } });
r = await admin("/admin/claims");
const checkA = r.data.claims.find((x) => x.id === accountA.id).registerCheck;
const checkB = r.data.claims.find((x) => x.email === `${P}claim-b@e2e.test`).registerCheck;
assert.equal(checkA.match, true, "A's number is the one the register lists");
assert.equal(checkB.match, false, "B's isn't");
assert.ok(checkB.elsewhere.some((e) => e.businessId === `${P}a2`), "and the register files B's number under another business");
ok("unconfirmed claims show in Claims review, each number against the registers");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n3. The first to confirm owns it; ABRI Verified is still the admin's");
r = await anon(`/auth/verify-claim/${tokenA}`, { method: "POST" });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.business?.id, bizId, "the click logs them in as the owner");
assert.equal(r.data.business.verificationLevel, "L1", "claimed, not verified");
assert.equal(r.data.business.ssm, "202401000001", "the claimant's number is now the business's");
assert.equal(r.data.claim ?? null, null);
assert.equal((await db.account.findUnique({ where: { id: accountA.id } })).verificationMethod, "email-confirmed");
ok("confirming the email approves the claim at L1");

let a = (await login(`${P}claim-a@e2e.test`)).as;
r = await a("/businesses/me", { method: "PATCH", body: { description: "Ours now" } });
assert.equal(r.status, 200, `edit own page after approval -> ${r.status}`);
const edge = await db.connection.findFirst({ where: { OR: [{ businessAId: bizId, businessBId: `${P}a2` }, { businessAId: `${P}a2`, businessBId: bizId }] } });
assert.ok(edge, "the queued connect intent fired at the first session after approval");
ok("they can edit their page, and the queued connection landed");

r = await admin("/admin/ssm-reviews");
assert.ok(r.data.businesses.some((x) => x.id === bizId), "the business waits in the verification queue");
r = await a("/endorsements", { method: "POST", body: { toBusinessId: `${P}target`, testimonial: "x".repeat(40) } });
assert.ok(r.status >= 400 && r.status < 500, `endorsing before ABRI Verified -> ${r.status}`);
r = await admin(`/admin/businesses/${bizId}/verify-ssm`, { method: "POST" });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal((await db.business.findUnique({ where: { id: bizId } })).verificationLevel, "L2");
ok("it sits in the verification queue, can't endorse, and an admin makes it ABRI Verified");

r = await anon(`/auth/verify-claim/${tokenB}`, { method: "POST" });
assert.equal(r.status, 200, "the rival's link still confirms their email");
assert.equal(r.data.business, null, "but they own nothing");
assert.equal(r.data.claim.status, "rejected", "their claim lost when the first one was approved");
const b = (await login(`${P}claim-b@e2e.test`)).as;
assert.ok(b, "and they can log in — rejected, not deleted");
ok("the rival's claim is rejected and their account kept");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n4. Claiming from inside the app is approved on the spot");
r = await b("/businesses/me/claim", { method: "POST", body: { businessId: bizId, businessName: "E2E Claim Flow", category: "Law", location: "Petaling Jaya", ssm: "202401000002" } });
assert.equal(r.status, 400, "an owned listing can't be claimed again");
r = await b("/businesses/me/claim", { method: "POST", body: { businessName: "E2E Claim Second", category: "Law", location: "Petaling Jaya", ssm: "202401000002" } });
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.ok(r.data.business?.id, "a confirmed account owns its claim at once");
assert.equal(r.data.business.verificationLevel, "L1");
assert.equal(r.data.claim ?? null, null);
assert.equal((await db.account.findUnique({ where: { email: `${P}claim-b@e2e.test` } })).verificationMethod, "email-confirmed");
ok("a logged-in claim is approved at L1");

r = await b("/businesses/me/claim", { method: "POST", body: { businessName: "E2E Claim Third", category: "Law", location: "Petaling Jaya", ssm: "202401000003" } });
assert.equal(r.status, 409, "an owner can't claim a second business");
r = await admin("/businesses/me/claim", { method: "POST", body: { businessName: "E2E Claim Third", category: "Law", location: "Petaling Jaya", ssm: "202401000003" } });
assert.equal(r.status, 403, "nor can an admin");
ok("owners and admins can't use the in-app claim");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n5. A claim left pending from before the change owns nothing");
// Made by hand: the API no longer leaves a confirmed account pending.
await db.business.create({ data: { id: `${P}claim-code`, name: "E2E Claim code", category: "Law",
  location: "Petaling Jaya", email: "owner@code.e2e.test" } });
const legacy = await db.account.create({ data: { email: `${P}claim-c@e2e.test`, phone: "60120000000", name: "Legacy",
  role: "Director", passwordHash: hash, emailVerified: true, businessId: `${P}claim-code`, claimStatus: "pending", claimSsm: "202401000005" } });
const c = (await login(`${P}claim-c@e2e.test`)).as;
r = await c("/auth/me");
assert.equal(r.data.business, null, "a pending claim is not a business");
assert.equal(r.data.account.businessId, null, "and the account doesn't say otherwise");
assert.equal(r.data.claim?.status, "pending");
for (const key of ["membershipTier", "isFoundingMember", "phone", "email", "ssm", "ssmNormalized"]) {
  assert.ok(!(key in r.data.claim.business), `the claimed listing is shown in its public view (no ${key})`);
}
r = await c("/businesses/me", { method: "PATCH", body: { description: "Taking over this listing" } });
assert.equal(r.status, 403, `edit own page -> ${r.status}`);
r = await c("/businesses/me/ssm", { method: "POST", body: { ssm: "202401000001" } });
assert.equal(r.status, 403, `submit SSM -> ${r.status}`);
r = await c("/connections", { method: "POST", body: { businessId: `${P}a2`, source: "directory" } });
assert.ok(r.status >= 400 && r.status < 500, `connect -> ${r.status}`);
r = await c("/follows", { method: "POST", body: { businessId: `${P}a2` } });
assert.ok(r.status >= 400 && r.status < 500, `follow -> ${r.status}`);
r = await c("/endorsements", { method: "POST", body: { toBusinessId: `${P}target`, testimonial: "x".repeat(40) } });
assert.ok(r.status >= 400 && r.status < 500, `endorsement -> ${r.status}`);
assert.equal((await c(`/businesses/${P}a2`)).status, 200, "profiles still load");
ok("edit, SSM, connect, follow and endorse are refused; profiles load");

r = await c("/auth/me");
assert.equal(r.data.claim.codeEmail, "o***@code.e2e.test", "the listing-email code is offered, masked");
r = await c("/businesses/me/claim/email-code", { method: "POST" });
assert.equal(r.status, 200, JSON.stringify(r.data));
const code = r.data.code;
const stored = await db.claimCode.findFirst({ where: { businessId: `${P}claim-code` } });
assert.ok(stored && stored.codeHash !== code && !stored.codeHash.includes(code), "only a hash is stored");
r = await c("/businesses/me/claim/email-code/verify", { method: "POST", body: { code: code === "000000" ? "111111" : "000000" } });
assert.equal(r.status, 400);
assert.equal(r.data.attemptsLeft, 4);
r = await c("/businesses/me/claim/email-code/verify", { method: "POST", body: { code } });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.business?.id, `${P}claim-code`);
assert.equal(r.data.business.verificationLevel, "L1");
assert.equal((await db.account.findUnique({ where: { id: legacy.id } })).verificationMethod, "email-code");
ok("it can still be won with the listing-email code (hashed, counted, L1)");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n6. A confirmation that never arrives: the admin can approve");
// A company mail filter bounces everything from us, so the claimant never
// clicks. The claim is in Claims review, and the admin can approve it and
// let them in.
await db.business.create({ data: { id: `${P}claim-bounced`, name: "E2E Claim bounced", category: "Law",
  location: "Petaling Jaya", domain: "claim-bounced.e2e.test" } });
const bouncedEmail = `${P}claim-owner@claim-bounced.e2e.test`;
r = await anon("/businesses/claim", { method: "POST", body: claimBody(bouncedEmail, { businessId: `${P}claim-bounced`, businessName: "E2E Claim bounced" }) });
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.equal(r.data.verificationMethod, "domain-auto", "a domain match is still recorded, for the admin's information");
const bounced = await db.account.findUnique({ where: { email: bouncedEmail } });
r = await admin("/admin/claims");
const queued = r.data.claims.find((x) => x.id === bounced.id);
assert.ok(queued, "the unconfirmed claim is in Claims review");
assert.equal(queued.emailVerified, false);
assert.equal((await login(bouncedEmail)).status, 403, "and they can't log in before anything happens");

r = await admin(`/admin/claims/${bounced.id}/approve`, { method: "POST", body: { confirmEmail: true } });
assert.equal(r.status, 200, JSON.stringify(r.data));
const approvedBounced = await db.account.findUnique({ where: { email: bouncedEmail } });
assert.equal(approvedBounced.claimStatus, "approved");
assert.equal(approvedBounced.emailVerified, true, "the admin confirmed the email with the approval");
assert.equal(await db.emailVerificationToken.count({ where: { accountId: bounced.id, consumed: false } }), 0,
  "the unopened link is cancelled");
assert.equal((await login(bouncedEmail)).status, 200, "they log in with their password, no email needed");
ok("an unconfirmed claim reaches the admin, who can approve it and let them log in");

// Without the flag, approval leaves the email to be confirmed, as before.
await db.business.create({ data: { id: `${P}claim-bounced2`, name: "E2E Claim bounced2", category: "Law",
  location: "Petaling Jaya" } });
const bounced2Email = `${P}claim-owner2@e2e.test`;
r = await anon("/businesses/claim", { method: "POST", body: claimBody(bounced2Email, { businessId: `${P}claim-bounced2`, businessName: "E2E Claim bounced2" }) });
const bounced2 = await db.account.findUnique({ where: { email: bounced2Email } });
r = await admin(`/admin/claims/${bounced2.id}/approve`, { method: "POST" });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal((await db.account.findUnique({ where: { email: bounced2Email } })).emailVerified, false);
assert.equal((await login(bounced2Email)).status, 403, "login still waits for the confirmation link");
ok("a plain approval still asks an unconfirmed claimant to confirm their email");

// An unconfirmed claim the admin turns down.
await db.business.create({ data: { id: `${P}claim-denied`, name: "E2E Claim denied", category: "Law", location: "Petaling Jaya" } });
r = await anon("/businesses/claim", { method: "POST", body: claimBody(`${P}claim-d@e2e.test`, { businessId: `${P}claim-denied`, businessName: "E2E Claim denied" }) });
const tokenD = r.data.token;
const accountD = await db.account.findUnique({ where: { email: `${P}claim-d@e2e.test` } });
assert.equal((await admin(`/admin/claims/${accountD.id}/reject`, { method: "POST", body: { reason: "e2e test" } })).status, 200);
r = await anon(`/auth/verify-claim/${tokenD}`, { method: "POST" });
assert.equal(r.status, 200);
assert.equal(r.data.business, null, "confirming afterwards doesn't bring a rejected claim back");
assert.equal(r.data.claim.status, "rejected");
ok("a claim the admin rejected stays rejected when the link is opened later");

console.log(`\n${pass} checks passed.`);
await db.$disconnect();
