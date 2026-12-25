// Card links (abri.asia/c/<token>) and the rule they exist for: a "card tap"
// connection — instant, no approval step — needs the card's secret token.
// A business id, which is public, is never enough.
//
// Its own e2e-card-* businesses and accounts; clears last run's at its start.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-card-";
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

// ── Clean slate ─────────────────────────────────────────────────────────────
const ids = { owner: `${P}owner`, free: `${P}free`, tapper: `${P}tapper` };
const allIds = Object.values(ids);
const claimants = await db.account.findMany({ where: { email: { startsWith: `${P}claimant` } }, select: { id: true, businessId: true } });
const madeIds = [...allIds, ...claimants.map((a) => a.businessId).filter(Boolean)];
const either = { OR: [{ businessAId: { in: madeIds } }, { businessBId: { in: madeIds } }] };
await db.connection.deleteMany({ where: either });
await db.activityEvent.deleteMany({ where: { OR: [{ businessId: { in: madeIds } }, { actorBusinessId: { in: madeIds } }] } });
await db.networkEvent.deleteMany({ where: { subjectBusinessId: { in: madeIds } } });
await db.deferredConnection.deleteMany({ where: { OR: [{ businessId: { in: madeIds } }, { accountId: { in: claimants.map((a) => a.id) } }] } });
await db.card.deleteMany({ where: { businessId: { in: madeIds } } });
await db.emailVerificationToken.deleteMany({ where: { accountId: { in: claimants.map((a) => a.id) } } });
await db.account.deleteMany({ where: { OR: [{ email: { startsWith: P } }, { id: { in: claimants.map((a) => a.id) } }] } });
await db.business.deleteMany({ where: { id: { in: madeIds.filter((id) => id.startsWith(P)) } } });

const hash = await hashPassword(PASSWORD);
for (const [key, tier] of [["owner", "plus"], ["free", "free"], ["tapper", "free"]]) {
  const id = ids[key];
  await db.business.create({ data: { id, name: `E2E Card ${key}`, category: "Law", location: "Petaling Jaya", verificationLevel: "L2", membershipTier: tier, phone: "03-7956 1234", email: `${key}@card.e2e.test`, instagram: "https://www.instagram.com/e2ecard" } });
  await db.account.create({ data: { email: `${id}@e2e.test`, phone: "60100000000", name: `Card ${key}`, role: "Managing Director", passwordHash: hash, emailVerified: true, businessId: id, claimStatus: "approved", verificationMethod: "manual" } });
}
const owner = await login(`${ids.owner}@e2e.test`);
const free = await login(`${ids.free}@e2e.test`);
const tapper = await login(`${ids.tapper}@e2e.test`);
const pairWith = (other) => db.connection.findFirst({ where: { OR: [{ businessAId: ids.tapper, businessBId: other }, { businessAId: other, businessBId: ids.tapper }] } });

// ─────────────────────────────────────────────────────────────────────────
console.log("\n1. The owner's card link");
let r = await owner("/cards/me");
assert.equal(r.status, 200, JSON.stringify(r.data));
const token = r.data.card.token;
assert.match(token, /^[A-Za-z0-9_-]{22}$/, "22 url-safe characters (128 random bits)");
assert.ok(!token.includes(ids.owner), "nothing in it comes from the business id");
assert.ok(r.data.card.url.endsWith(`/c/${token}`));
assert.equal((await owner("/cards/me")).data.card.token, token, "asking again returns the same card");
assert.equal((await free("/cards/me")).status, 403, "a plan without the card gets no link");
ok("one stable, random link per business, behind the plan gate");

r = await anon(`/cards/${token}`);
assert.equal(r.status, 200);
assert.equal(r.data.businessId, ids.owner, "resolves without a session");
assert.equal((await anon(`/cards/${ids.owner}`)).status, 404, "a business id is not a card");
assert.equal((await anon("/cards/AAAAAAAAAAAAAAAAAAAAAA")).status, 404, "nor is a made-up token");
ok("public resolve: the token works, a business id or guess doesn't");

r = await anon(`/cards/${token}`);
assert.deepEqual(r.data.person, { name: "Card owner", role: "Managing Director" }, "the card carries the owner's name and role");
assert.equal(r.data.contact.phone, "03-7956 1234", "and the business's contacts, to whoever holds the card");
assert.equal(r.data.contact.email, "owner@card.e2e.test");
assert.equal(r.data.contact.whatsapp, null, "a landline is not offered as WhatsApp");
assert.ok(!JSON.stringify(r.data).includes("60100000000"), "never the account's own login phone");
assert.ok(!JSON.stringify(r.data).includes(`${ids.owner}@e2e.test`), "nor its login email");
assert.equal((await db.card.findUnique({ where: { token } })).accountId, (await db.account.findUnique({ where: { email: `${ids.owner}@e2e.test` } })).id);
ok("a tap shows the person on the card and the business's contacts");

{
  const res = await fetch(`${API}/cards/${token}/contact.vcf`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/vcard/);
  assert.match(res.headers.get("content-disposition"), /attachment; filename="Card owner\.vcf"/);
  const raw = await res.text();
  assert.ok(raw.split("\r\n").every((l) => Buffer.byteLength(l) <= 75), "lines folded at 75 octets");
  const vcf = raw.replace(/\r\n /g, ""); // unfolded
  assert.ok(vcf.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\n") && vcf.endsWith("END:VCARD\r\n"), "a well-formed vCard 3.0");
  assert.match(vcf, /\r\nFN:Card owner\r\n/);
  assert.match(vcf, /\r\nTITLE:Managing Director\r\n/);
  assert.match(vcf, /\r\nORG:E2E Card owner\r\n/);
  assert.match(vcf, /\r\nTEL;TYPE=WORK,VOICE:\+60379561234\r\n/, "the number in +60 form, dialable anywhere");
  assert.match(vcf, /\r\nEMAIL;TYPE=WORK,INTERNET:owner@card\.e2e\.test\r\n/);
  assert.ok(vcf.includes(`/c/${token}`), "and the card link, back to ABRI");
  assert.match(vcf, /\r\nX-SOCIALPROFILE;TYPE=instagram:https:\/\/www\.instagram\.com\/e2ecard\r\n/, "and its socials");
  assert.equal((await fetch(`${API}/cards/AAAAAAAAAAAAAAAAAAAAAA/contact.vcf`)).status, 404, "no card, no contact");
  const iphone = await fetch(`${API}/cards/${token}/contact.vcf`, {
    headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1" },
  });
  assert.match(iphone.headers.get("content-disposition"), /^inline;/, "inline on an iPhone, so Safari opens the contact sheet");
}
ok("Save contact: the card downloads as a .vcf");

await db.business.update({ where: { id: ids.owner }, data: { phone: "012-345 6789" } });
assert.equal((await anon(`/cards/${token}`)).data.contact.whatsapp, "60123456789", "a mobile number doubles as WhatsApp");
await db.business.update({ where: { id: ids.owner }, data: { whatsapp: "60198765432" } });
assert.equal((await anon(`/cards/${token}`)).data.contact.whatsapp, "60198765432", "but the business's own WhatsApp wins");
await db.business.update({ where: { id: ids.owner }, data: { phone: "03-7956 1234", whatsapp: null } });
ok("WhatsApp: the business's own number, else its mobile");

r = await owner("/businesses/me", { method: "PATCH", body: { instagram: "@e2e.card", tiktok: "e2ecard", linkedin: "linkedin.com/company/e2e-card" } });
assert.equal(r.status, 200, JSON.stringify(r.data));
let row = await db.business.findUnique({ where: { id: ids.owner } });
assert.equal(row.instagram, "https://www.instagram.com/e2e.card", "a handle becomes the profile URL");
assert.equal(row.tiktok, "https://www.tiktok.com/@e2ecard");
assert.equal(row.linkedin, "https://linkedin.com/company/e2e-card");
assert.equal((await owner("/businesses/me", { method: "PATCH", body: { facebook: "https://evil.example/facebook.com" } })).status, 400, "another site can't pose as Facebook");
assert.equal((await owner("/businesses/me", { method: "PATCH", body: { linkedin: "e2e-card" } })).status, 400, "LinkedIn needs the full link");
assert.equal((await anon(`/businesses/${ids.owner}`)).data.business?.instagram ?? (await anon(`/businesses/${ids.owner}`)).data.instagram, "https://www.instagram.com/e2e.card", "socials are public, like the website");
ok("owners add social links; handles become links, other sites are refused");

r = await owner("/auth/me", { method: "PATCH", body: { name: "  Card   Owner Tan ", role: "Founder" } });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.account.name, "Card Owner Tan", "trimmed, spaces collapsed");
assert.deepEqual((await anon(`/cards/${token}`)).data.person, { name: "Card Owner Tan", role: "Founder" }, "the card shows the new name and title");
assert.equal((await owner("/auth/me", { method: "PATCH", body: { role: "  " } })).status, 400, "a title can't be blanked");
assert.equal((await owner("/auth/me", { method: "PATCH", body: { email: "x@y.z" } })).status, 400, "email isn't edited here");
assert.equal((await anon("/auth/me", { method: "PATCH", body: { name: "X" } })).status, 401, "needs a session");
await owner("/auth/me", { method: "PATCH", body: { name: "Card owner", role: "Managing Director" } });
ok("a member edits their own name and job title, and their card follows");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n2. A tap needs the token");
r = await tapper("/connections", { method: "POST", body: { businessId: ids.owner, source: "nfc_scan" } });
assert.equal(r.status, 400, `nfc_scan with a business id -> ${r.status}`);
assert.equal(await pairWith(ids.owner), null, "and nothing was created");
r = await tapper("/connections", { method: "POST", body: { cardToken: "AAAAAAAAAAAAAAAAAAAAAA" } });
assert.equal(r.status, 404, `a bad token -> ${r.status}`);
ok("claiming to be a tap, without the card, is refused");

r = await tapper("/connections", { method: "POST", body: { cardToken: token, businessId: ids.free } });
assert.equal(r.status, 201, JSON.stringify(r.data));
let edge = await pairWith(ids.owner);
assert.equal(edge?.status, "accepted", "a real tap connects outright");
assert.equal(edge.source, "nfc_scan");
assert.equal(await pairWith(ids.free), null, "and the card decides who — a businessId sent alongside is ignored");
ok("a tap with the token connects instantly, to the card's business");

r = await tapper("/connections", { method: "POST", body: { businessId: ids.free, source: "directory" } });
assert.equal(r.status, 201);
assert.equal((await pairWith(ids.free)).status, "pending", "a directory connect still waits");
ok("directory connects are unchanged");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n3. Replacing a leaked link");
r = await owner("/cards/me/reissue", { method: "POST" });
assert.equal(r.status, 200);
const token2 = r.data.card.token;
assert.notEqual(token2, token);
assert.equal((await anon(`/cards/${token}`)).status, 404, "the old link stops working");
assert.equal((await anon(`/cards/${token2}`)).status, 200, "the new one works");
assert.equal((await anon(`/cards/${token2}`)).data.person?.name, "Card owner", "and still carries the owner");
assert.equal(await db.card.count({ where: { businessId: ids.owner, revokedAt: null } }), 1, "exactly one active card");
r = await tapper("/connections", { method: "POST", body: { cardToken: token } });
assert.equal(r.status, 404, "an old card can't be used to connect");
ok("reissue revokes the old token and mints one new one");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n4. Tapping while logged out, then registering");
const claimBody = (email, cardToken) => ({
  businessName: `E2E Card Claimant ${email.split("@")[0].slice(-1)}`, category: "Law", location: "Petaling Jaya", ssm: "202401000001",
  repName: "Claimant", repEmail: email, repPhone: "60120000000", repRole: "Director", password: PASSWORD,
  connectCardToken: cardToken,
});
const admin = await (async () => {
  await db.account.upsert({
    where: { email: "e2e-admin@e2e.test" },
    update: { isAdmin: true, emailVerified: true, passwordHash: hash, businessId: null },
    create: { email: "e2e-admin@e2e.test", phone: "60100000000", name: "E2E Admin", role: "Admin", passwordHash: hash, emailVerified: true, isAdmin: true },
  });
  const as = await login("e2e-admin@e2e.test");
  await passMfa(db, "e2e-admin@e2e.test");
  return as;
})();

async function claimAndApprove(email, cardToken, beforeApprove) {
  const res = await anon("/businesses/claim", { method: "POST", body: claimBody(email, cardToken) });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  const account = await db.account.findUnique({ where: { email } });
  await beforeApprove?.();
  const ap = await admin(`/admin/claims/${account.id}/approve`, { method: "POST", body: { confirmEmail: true } });
  assert.equal(ap.status, 200, JSON.stringify(ap.data));
  await login(email);
  return account.businessId;
}
const connectedTo = async (a, b) =>
  db.connection.findFirst({ where: { OR: [{ businessAId: a, businessBId: b }, { businessAId: b, businessBId: a }] } });

let bizX = await claimAndApprove(`${P}claimantx@e2e.test`, token2);
edge = await connectedTo(bizX, ids.owner);
assert.equal(edge?.status, "accepted", "the queued tap connected at the first session after approval");
ok("a card tapped before registering connects once the claim is approved");

const bizY = await claimAndApprove(`${P}claimanty@e2e.test`, token2, () => owner("/cards/me/reissue", { method: "POST" }));
assert.equal(await connectedTo(bizY, ids.owner), null, "the card was replaced while the claim waited, so no connection");
ok("revoking the card cancels connects queued off it");

const bizZ = await claimAndApprove(`${P}claimantz@e2e.test`, ids.owner);
assert.equal(await connectedTo(bizZ, ids.owner), null, "a business id in place of a token queues nothing");
ok("registering with a business id instead of a token connects nothing");

await db.$disconnect();
console.log(`\n${pass} checks passed.`);
