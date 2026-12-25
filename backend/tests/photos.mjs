// A member's own photo (the person, not the business logo) and card banner:
// upload, replace, remove, who can fetch them, and that they go when the
// account does.
//
// Its own e2e-photo-* business and accounts; clears last run's at its start.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { existsSync } from "node:fs";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-photo-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };
// The test API has no bucket, so files are on disk under backend/.uploads.
const onDisk = (key) => existsSync(new URL(`../.uploads/${key}`, import.meta.url));

// A PNG header is all the server reads: signature, then IHDR width/height.
function png(w, h) {
  const b = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "ascii");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

// The header of a lossy WebP ("VP8 "), what the app sends from browsers
// that can write WebP: width and height at bytes 26 and 28.
function webp(w, h) {
  const b = Buffer.alloc(64);
  b.write("RIFF", 0, "ascii");
  b.writeUInt32LE(56, 4);
  b.write("WEBPVP8 ", 8, "ascii");
  b.writeUInt16LE(w, 26);
  b.writeUInt16LE(h, 28);
  return b;
}

async function call(path, { method = "GET", cookie, body, raw } = {}) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(raw ? { "Content-Type": "application/octet-stream" } : body ? { "Content-Type": "application/json" } : {}),
    },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const type = r.headers.get("content-type") ?? "";
  return {
    status: r.status,
    headers: r.headers,
    data: type.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()),
    cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "),
  };
}

const id = `${P}owner`;
const mail = (who) => `${P}${who}@e2e.test`;
async function clear() {
  await db.card.deleteMany({ where: { businessId: { startsWith: P } } });
  await db.networkEvent.deleteMany({ where: { subjectBusinessId: { startsWith: P } } });
  await db.activityEvent.deleteMany({ where: { businessId: { startsWith: P } } });
  await db.account.deleteMany({ where: { email: { startsWith: P } } });
  await db.business.deleteMany({ where: { id: { startsWith: P } } });
}
await clear();

await db.business.create({
  data: { id, name: "E2E Photo Owner", category: "Law", location: "Petaling Jaya", verificationLevel: "L2", membershipTier: "pro" },
});
const passwordHash = await hashPassword(PASSWORD);
const base = { phone: "60100000000", role: "Director", passwordHash, emailVerified: true };
const owner = await db.account.create({
  data: { ...base, email: mail("owner"), name: "Photo Owner", businessId: id, claimStatus: "approved", verificationMethod: "manual" },
});
await db.account.create({ data: { ...base, email: mail("admin"), name: "Photo Admin", isAdmin: true } });
const login = async (who) => (await call("/auth/login", { method: "POST", body: { email: mail(who), password: PASSWORD } })).cookie;
const cookie = await login("owner");
const photoKey = async () => (await db.account.findUnique({ where: { id: owner.id } })).photoKey;

const card = await call("/cards/me", { cookie });
assert.equal(card.status, 200, JSON.stringify(card.data));
const token = card.data.card.token;

assert.equal((await call("/auth/me", { cookie })).data.account.photoUrl, null);
assert.ok(!("photoUrl" in (await call(`/cards/${token}`)).data.person));
assert.equal((await call("/auth/me/photo", { cookie })).status, 404);
assert.equal((await call(`/cards/${token}/photo`)).status, 404);
ok("with no photo there is no URL, and both photo routes 404");

assert.equal((await call("/auth/me/photo", { method: "POST", raw: png(128, 128) })).status, 401);
assert.equal((await call("/auth/me/photo", { method: "POST", cookie, raw: Buffer.from("not an image at all") })).status, 400);
assert.equal((await call("/auth/me/photo", { method: "POST", cookie, raw: png(40, 40) })).status, 400);
assert.equal((await call("/auth/me/photo", { method: "POST", cookie, raw: Buffer.concat([png(128, 128), Buffer.alloc(1024 * 1024)]) })).status, 413);
assert.equal(await photoKey(), null);
ok("upload needs a session, a real image, at least 64px and at most 1 MB");

const up = await call("/auth/me/photo", { method: "POST", cookie, raw: png(256, 256) });
assert.equal(up.status, 200, JSON.stringify(up.data));
const first = await photoKey();
assert.ok(first.startsWith(`photos/${owner.id}/`));
assert.match(up.data.account.photoUrl, /^\/auth\/me\/photo\?v=/);
assert.ok(!JSON.stringify(up.data).includes("photoKey"), "the storage key must not reach the client");
assert.equal((await db.business.findUnique({ where: { id } })).logoKey, null, "the business logo is untouched");
const mine = await call(up.data.account.photoUrl, { cookie });
assert.equal(mine.status, 200);
assert.equal(mine.headers.get("content-type"), "image/png");
assert.ok(mine.data.equals(png(256, 256)));
assert.equal((await call(up.data.account.photoUrl)).status, 401, "not without the owner's session");
ok("the owner's photo is saved and served to them, separate from the business logo");

const person = (await call(`/cards/${token}`)).data.person;
assert.equal(person.name, "Photo Owner");
assert.ok(person.photoUrl.startsWith(`/cards/${token}/photo?v=`));
assert.equal((await call(person.photoUrl)).status, 200, "whoever holds the card sees it");
assert.ok(!/photo(Url|Key|UpdatedAt)/.test(JSON.stringify((await call(`/businesses/${id}`)).data)), "it is not on the public business profile");
const reissued = (await call("/cards/me/reissue", { method: "POST", cookie })).data.card.token;
assert.equal((await call(`/cards/${token}/photo`)).status, 404, "a replaced card stops showing it");
assert.equal((await call(`/cards/${reissued}/photo`)).status, 200);
ok("a live card shows the photo; a replaced card and the public profile don't");

assert.equal((await call("/auth/me/photo", { method: "POST", cookie, raw: png(300, 300) })).status, 200);
const second = await photoKey();
assert.notEqual(second, first);
assert.ok(!onDisk(first) && onDisk(second));
ok("replacing it deletes the old file");

const removed = await call("/auth/me/photo", { method: "DELETE", cookie });
assert.equal(removed.data.account.photoUrl, null);
assert.equal(await photoKey(), null);
assert.ok(!onDisk(second));
ok("removing it deletes the file and goes back to initials");

const bannerKey = async () => (await db.account.findUnique({ where: { id: owner.id } })).bannerKey;
assert.equal((await call("/auth/me", { cookie })).data.account.bannerUrl, null);
assert.equal((await call("/auth/me/banner", { method: "POST", cookie, raw: png(256, 256) })).status, 400, "a photo-sized picture is too small for a banner");
const banner = await call("/auth/me/banner", { method: "POST", cookie, raw: png(1200, 600) });
assert.equal(banner.status, 200, JSON.stringify(banner.data));
assert.match(banner.data.account.bannerUrl, /^\/auth\/me\/banner\?v=/);
assert.equal(banner.data.account.photoUrl, null, "the banner doesn't touch the photo");
assert.ok((await bannerKey()).startsWith(`banners/${owner.id}/`));
assert.ok(!JSON.stringify(banner.data).includes("bannerKey"));
const cardPerson = (await call(`/cards/${reissued}`)).data.person;
assert.ok(cardPerson.bannerUrl.startsWith(`/cards/${reissued}/banner?v=`));
assert.equal((await call(cardPerson.bannerUrl)).status, 200);
assert.equal((await call(`/cards/${token}/banner`)).status, 404);
assert.ok(!/banner(Url|Key|UpdatedAt)/.test(JSON.stringify((await call(`/businesses/${id}`)).data)));
const asWebp = await call("/auth/me/banner", { method: "POST", cookie, raw: webp(1200, 600) });
assert.equal(asWebp.status, 200, JSON.stringify(asWebp.data));
assert.ok((await bannerKey()).endsWith(".webp"));
assert.equal((await call(asWebp.data.account.bannerUrl, { cookie })).headers.get("content-type"), "image/webp");
const oldBanner = await bannerKey();
await call("/auth/me/banner", { method: "POST", cookie, raw: png(1500, 750) });
assert.ok(!onDisk(oldBanner) && onDisk(await bannerKey()));
const noBanner = await call("/auth/me/banner", { method: "DELETE", cookie });
assert.equal(noBanner.data.account.bannerUrl, null);
assert.ok(!("bannerUrl" in (await call(`/cards/${reissued}`)).data.person));
ok("the card banner: WebP accepted, its own size floor, on the live card only, replaced and removed like the photo");

await call("/auth/me/photo", { method: "POST", cookie, raw: png(200, 200) });
await call("/auth/me/banner", { method: "POST", cookie, raw: png(1200, 600) });
const last = await photoKey();
const lastBanner = await bannerKey();
assert.ok(onDisk(last) && onDisk(lastBanner));
const adminCookie = await login("admin");
await passMfa(db, mail("admin"));
const gone = await call(`/admin/accounts/${owner.id}`, { method: "DELETE", cookie: adminCookie, body: { releaseBusiness: true, reason: "e2e test" } });
assert.equal(gone.status, 200, JSON.stringify(gone.data));
assert.ok(!onDisk(last) && !onDisk(lastBanner));
ok("deleting the account deletes their photo and banner");

await clear();
await db.$disconnect();
console.log(`\n${pass} checks passed.`);
