// SSM documents: what an owner uploads with their number, and what an admin
// reads. POST/GET/DELETE /businesses/me/ssm-documents, GET
// /admin/ssm-documents/:id, and the statuses the decisions stamp.
//
// Runs on the disk driver (no S3_BUCKET in tests), so files land in
// backend/.uploads/ under ssm/e2e-t1/.
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password.js";
import assert from "node:assert";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

async function login(email) {
  let res;
  for (let attempt = 1; attempt <= 8; attempt++) {
    res = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "e2e-password-123" }),
    });
    if (res.status !== 503) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  assert.equal(res.status, 200, `login ${email} -> ${res.status}`);
  return res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

function client(cookie) {
  const json = async (path, o = {}) => {
    const r = await fetch(`${API}${path}`, {
      method: o.method ?? "GET",
      headers: { ...(cookie ? { cookie } : {}), ...(o.body ? { "Content-Type": "application/json" } : {}) },
      body: o.body ? JSON.stringify(o.body) : undefined,
    });
    return { status: r.status, data: await r.json().catch(() => null), headers: r.headers };
  };
  const upload = async (kind, filename, bytes, type = "application/octet-stream") => {
    const r = await fetch(
      `${API}/businesses/me/ssm-documents?kind=${kind}&filename=${encodeURIComponent(filename)}`,
      { method: "POST", headers: { ...(cookie ? { cookie } : {}), "Content-Type": type }, body: bytes },
    );
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  const raw = (path) => fetch(`${API}${path}`, { headers: cookie ? { cookie } : {} });
  return { json, upload, raw };
}

// Smallest files each type check accepts.
const PDF = Buffer.from("%PDF-1.4\n% e2e registration document\n%%EOF\n");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(12)]);
const EXE = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(64)]);

const hash = await hashPassword("e2e-password-123");
await db.account.upsert({
  where: { email: `${P}admin@e2e.test` },
  update: { isAdmin: true, emailVerified: true, passwordHash: hash, businessId: null },
  create: { email: `${P}admin@e2e.test`, phone: "60100000000", name: "E2E Admin", role: "Admin",
            passwordHash: hash, emailVerified: true, isAdmin: true },
});
await db.business.update({ where: { id: `${P}t1` }, data: { verificationLevel: "L1", ssm: null, ssmNormalized: null } });
await db.ssmDocument.deleteMany({ where: { businessId: `${P}t1` } });

const t1 = client(await login(`${P}t1@e2e.test`));
const a2 = client(await login(`${P}a2@e2e.test`));
const admin = client(await login(`${P}admin@e2e.test`));
await passMfa(db, "e2e-admin@e2e.test");
const anon = client(null);

// ─────────────────────────────────────────────────────────────────────────
console.log("\n1. Who may upload");
let r = await anon.upload("registration", "x.pdf", PDF);
assert.equal(r.status, 401, `logged out -> ${r.status}`);
r = await a2.upload("registration", "x.pdf", PDF);
assert.equal(r.status, 400, `an already-verified business -> ${r.status}`);
assert.match(r.data.error, /already verified/i);
ok("logged out and already-verified are refused");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n2. What may be uploaded");
r = await t1.upload("registration", "certificate.pdf", EXE, "application/pdf");
assert.equal(r.status, 400, "an .exe labelled as a PDF is refused on its bytes");
assert.match(r.data.error, /PDF, JPG, PNG or HEIC/);
r = await t1.upload("passport", "x.pdf", PDF);
assert.equal(r.status, 400, "an unknown kind is refused");
r = await t1.upload("supporting", "big.pdf", Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]));
assert.equal(r.status, 413, `over 10 MB -> ${r.status}`);
assert.match(r.data.error, /10 MB/);
ok("type is read from the bytes; kind and size are bounded");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n3. A registration document and supporting ones");
r = await t1.upload("registration", "../../etc/Borang A.pdf", PDF);
assert.equal(r.status, 201, JSON.stringify(r.data));
const reg = r.data.document;
assert.equal(reg.status, "draft");
assert.equal(reg.contentType, "application/pdf");
assert.equal(reg.filename, "Borang A.pdf", "the path is stripped from the name");
const row = await db.ssmDocument.findUnique({ where: { id: reg.id } });
assert.equal(row.storageKey, `ssm/${P}t1/${reg.id}`, "the key is built from ids, never the filename");

r = await t1.upload("registration", "second.pdf", PDF);
assert.equal(r.status, 400, "only one registration document at a time");
r = await t1.upload("supporting", "shopfront.heic", HEIC, "image/heic");
const [logged] = await db.auditLog.findMany({ where: { businessId: `${P}t1`, action: "verification.document_added" }, orderBy: { at: "desc" } });
assert.deepEqual(logged.changes, { document: [null, "supporting"] }, "which kind, not the file's name");
assert.equal(r.status, 201, JSON.stringify(r.data));
assert.equal(r.data.document.contentType, "image/heic", "an iPhone photo is accepted");
r = await t1.upload("supporting", "letterhead.png", PNG);
assert.equal(r.status, 201);
const letterhead = r.data.document;

r = await t1.json(`/businesses/me/ssm-documents/${letterhead.id}`, { method: "DELETE" });
assert.equal(r.status, 200, "a draft can be removed");
r = await a2.json(`/businesses/me/ssm-documents/${reg.id}`, { method: "DELETE" });
assert.equal(r.status, 404, "but not by another business");
r = await t1.json("/businesses/me/ssm-documents");
assert.deepEqual(r.data.documents.map((d) => d.filename), ["Borang A.pdf", "shopfront.heic"]);
ok("one registration document, supporting ones, drafts removable by their owner only");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n4. Submitting sends the papers with the number");
r = await t1.json("/businesses/me/ssm", { method: "POST", body: { ssm: "202301234567" } });
assert.equal(r.status, 200, JSON.stringify(r.data));
const statuses = await db.ssmDocument.findMany({ where: { businessId: `${P}t1` }, select: { status: true } });
assert.ok(statuses.every((d) => d.status === "submitted"), "every draft is now submitted");
r = await t1.json(`/businesses/me/ssm-documents/${reg.id}`, { method: "DELETE" });
assert.equal(r.status, 400, "a submitted document can't be withdrawn");

const queue = await admin.json("/admin/ssm-reviews");
const entry = queue.data.businesses.find((b) => b.id === `${P}t1`);
assert.ok(entry, "the business is in the review queue");
assert.deepEqual(entry.documents.map((d) => d.kind), ["registration", "supporting"]);
ok("drafts flip to submitted, and the admin queue carries them");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n5. Only an admin can open a file");
let file = await admin.raw(`/admin/ssm-documents/${reg.id}`);
assert.equal(file.status, 200);
assert.equal(file.headers.get("content-type"), "application/pdf");
assert.equal(file.headers.get("x-content-type-options"), "nosniff");
assert.match(file.headers.get("content-disposition"), /^inline/);
assert.ok(Buffer.from(await file.arrayBuffer()).equals(PDF), "the bytes come back unchanged");
file = await t1.raw(`/admin/ssm-documents/${reg.id}`);
assert.equal(file.status, 403, "the owner can't read it through the admin route");
file = await anon.raw(`/admin/ssm-documents/${reg.id}`);
assert.equal(file.status, 401);
ok("admin-only, served as what it is");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n6. A rejection keeps the papers, marked");
r = await admin.json(`/admin/businesses/${P}t1/reject-ssm`, { method: "POST", body: { reason: "e2e test" } });
assert.equal(r.status, 200);
let docs = await db.ssmDocument.findMany({ where: { businessId: `${P}t1` } });
assert.equal(docs.length, 2, "nothing is deleted");
assert.ok(docs.every((d) => d.status === "rejected" && d.decidedAt), "both stamped rejected");
r = await t1.json("/businesses/me/ssm-documents");
assert.equal(r.data.documents.length, 0, "and the member starts a fresh round");
r = await t1.json("/businesses/me/ssm", { method: "POST", body: { ssm: "202301234567" } });
assert.equal(r.status, 400, "which needs a new registration document");
ok("rejected files are kept but don't count towards the next round");

// ─────────────────────────────────────────────────────────────────────────
console.log("\n7. Verification stamps the round it was decided on");
r = await t1.upload("registration", "Section 17.pdf", PDF);
assert.equal(r.status, 201);
r = await t1.json("/businesses/me/ssm", { method: "POST", body: { ssm: "202301234567" } });
assert.equal(r.status, 200);
r = await admin.json(`/admin/businesses/${P}t1/verify-ssm`, { method: "POST" });
assert.equal(r.status, 200, JSON.stringify(r.data));
docs = await db.ssmDocument.findMany({ where: { businessId: `${P}t1` }, orderBy: { createdAt: "asc" } });
assert.deepEqual(docs.map((d) => d.status), ["rejected", "rejected", "verified"]);
ok("the new round is verified; the old one stays rejected");

// Back to L1 with nothing pending, for whichever suite touches e2e-t1 next.
await db.business.update({ where: { id: `${P}t1` }, data: { verificationLevel: "L1", ssm: null, ssmNormalized: null } });

console.log(`\n${pass} checks passed.`);
await db.$disconnect();
