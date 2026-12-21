// Business logos: the public logo route, and an owner replacing or removing
// the logo of the business they claimed. (scripts/fetch-logos.mjs reaches
// out to real websites, so it isn't exercised here; its "never touch an
// owner's choice" rule is checked through the logoSource values it reads.)
//
// Its own e2e-logo-* business and account; clears last run's at its start.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { existsSync } from "node:fs";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-logo-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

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
await db.account.deleteMany({ where: { email: { startsWith: P } } });
await db.business.deleteMany({ where: { id: { startsWith: P } } });

// Starts with a "fetched" logo, the way scripts/fetch-logos.mjs leaves a row.
await db.business.create({
  data: {
    id, name: "E2E Logo Owner", category: "Law", location: "Petaling Jaya", verificationLevel: "L2",
    logoKey: "logos/e2e-fetched-shared.png", logoSource: "https://example.test/apple-touch-icon.png", logoCheckedAt: new Date(),
  },
});
await db.account.create({
  data: {
    email: `${id}@e2e.test`, phone: "60100000000", name: "Logo owner", role: "Director",
    passwordHash: await hashPassword(PASSWORD), emailVerified: true, businessId: id, claimStatus: "approved", verificationMethod: "manual",
  },
});
const login = await call("/auth/login", { method: "POST", body: { email: `${id}@e2e.test`, password: PASSWORD } });
const cookie = login.cookie;

const pub = await call(`/businesses/${id}`);
assert.match(pub.data.logoUrl ?? pub.data.business?.logoUrl ?? "", new RegExp(`^/businesses/${id}/logo\\?v=`));
assert.ok(!JSON.stringify(pub.data).includes("logoKey"), "the storage key must not reach the public");
ok("a listing with a logo exposes logoUrl, never the storage key");

assert.equal((await call(`/businesses/${id}/logo`)).status, 404, "a key with no file behind it is a 404, not a crash");
assert.equal((await call(`/businesses/${P}nobody/logo`)).status, 404);
ok("the logo route 404s cleanly for a missing file or business");

assert.equal((await call("/businesses/me/logo", { method: "POST", raw: png(128, 128) })).status, 401);
assert.equal((await call("/businesses/me/logo", { method: "POST", cookie, raw: Buffer.from("not an image at all") })).status, 400);
assert.equal((await call("/businesses/me/logo", { method: "POST", cookie, raw: png(40, 40) })).status, 400);
ok("upload needs a session, a real image, and at least 64px");

const up = await call("/businesses/me/logo", { method: "POST", cookie, raw: png(256, 256) });
assert.equal(up.status, 200, JSON.stringify(up.data));
const row = await db.business.findUnique({ where: { id } });
assert.equal(row.logoSource, "owner");
assert.ok(row.logoKey.startsWith(`logos/owner/${id}/`) && row.logoKey.endsWith(".png"));
assert.ok(up.data.business.logoUrl, "the owner's view carries the new logoUrl");
const served = await call(up.data.business.logoUrl);
assert.equal(served.status, 200);
assert.equal(served.headers.get("content-type"), "image/png");
assert.equal(served.headers.get("x-content-type-options"), "nosniff");
assert.ok(served.data.equals(png(256, 256)), "serves exactly the uploaded bytes");
ok("an owner's upload replaces the fetched logo, is marked as theirs, and is served back");

const second = await call("/businesses/me/logo", { method: "POST", cookie, raw: png(300, 300) });
assert.equal(second.status, 200);
const row2 = await db.business.findUnique({ where: { id } });
assert.notEqual(row2.logoKey, row.logoKey);
// The test API has no bucket, so files are on disk under backend/.uploads.
assert.ok(!existsSync(new URL(`../.uploads/${row.logoKey}`, import.meta.url)), "the owner's previous file is deleted");
assert.ok(existsSync(new URL(`../.uploads/${row2.logoKey}`, import.meta.url)));
ok("replacing it again deletes the owner's previous file");

const removed = await call("/businesses/me/logo", { method: "DELETE", cookie });
assert.equal(removed.status, 200);
assert.equal(removed.data.business.logoUrl, null);
const row3 = await db.business.findUnique({ where: { id } });
assert.equal(row3.logoKey, null);
assert.equal(row3.logoSource, "owner-removed", "marked so the fetch script leaves it alone");
ok("removing it shows initials and marks the row so the fetch script won't refill it");

// Profile completeness: the owner sees a percentage and what's missing,
// never the weights behind it.
const without = removed.data.business.profileCompleteness;
assert.deepEqual(Object.keys(without).sort(), ["done", "missing", "percent"]);
assert.ok(
  [...without.missing, ...without.done].every((m) => Object.keys(m).sort().join() === "key,label"),
  "no points reach the client",
);
assert.ok(!without.done.some((d) => without.missing.some((m) => m.key === d.key)),
  "done and missing never overlap");
assert.equal(without.missing[0].key, "logo", "the biggest gap comes first");
const withLogo = (await call("/businesses/me/logo", { method: "POST", cookie, raw: png(128, 128) })).data.business.profileCompleteness;
assert.ok(withLogo.percent > without.percent);
assert.ok(!withLogo.missing.some((m) => m.key === "logo"));
assert.ok(withLogo.done.some((d) => d.key === "logo"), "and it moves to done");
const described = await call("/businesses/me", { method: "PATCH", cookie, body: { description: "We draft and review commercial contracts for SMEs." } });
assert.ok(described.data.business.profileCompleteness.percent > withLogo.percent);
assert.ok(!JSON.stringify((await call(`/businesses/${id}`)).data).includes("profileCompleteness"), "the checklist is the owner's, not public");
ok("the owner sees a percentage and missing items (no weights) that a logo and a description move");

await db.account.deleteMany({ where: { email: { startsWith: P } } });
await db.business.deleteMany({ where: { id: { startsWith: P } } });
await db.$disconnect();
console.log(`\n${pass} checks passed.`);
