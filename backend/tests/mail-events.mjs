// Resend delivery webhooks and the admin Users "Last email" column: a signed
// report is stored and shown on the account it was for, the newest one wins,
// and an unsigned, wrongly signed or stale request is refused.
//
// Needs the test API started by run-all.mjs, which sets RESEND_WEBHOOK_SECRET
// to TEST_WEBHOOK_SECRET.
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password.js";
import assert from "node:assert";
import { API, TEST_DATABASE_URL, TEST_WEBHOOK_SECRET } from "./env.mjs";
import { passMfa } from "./admin.mjs";
const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const PASSWORD = "e2e-password-123";
let pass = 0; const ok = (m) => { console.log("  ✓", m); pass++; };

const hash = await hashPassword(PASSWORD);
const adminEmail = "e2e-admin@e2e.test";
await db.account.upsert({
  where: { email: adminEmail },
  update: { isAdmin: true, emailVerified: true, passwordHash: hash, businessId: null },
  create: { email: adminEmail, phone: "60100000000", name: "E2E Admin", role: "Admin",
            passwordHash: hash, emailVerified: true, isAdmin: true },
});
const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: adminEmail, password: PASSWORD }) });
const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
await passMfa(db, adminEmail);
const admin = async (path) => (await fetch(`${API}${path}`, { headers: { cookie } })).json();

// ── Clean slate ──
const EMAIL = "e2e-mail-events@e2e.test";
await db.mailEvent.deleteMany({ where: { email: { startsWith: "e2e-mail" } } });
await db.account.deleteMany({ where: { email: EMAIL } });
await db.account.create({ data: { email: EMAIL, phone: "60120000000", name: "E2E Mail", role: "Director", passwordHash: hash } });

function sign(body, { secret = TEST_WEBHOOK_SECRET, at = Math.floor(Date.now() / 1000) } = {}) {
  const id = `msg_${crypto.randomUUID()}`;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const sig = crypto.createHmac("sha256", key).update(`${id}.${at}.${body}`).digest("base64");
  return { "svix-id": id, "svix-timestamp": String(at), "svix-signature": `v1,${sig}` };
}
async function deliver(event, opts = {}) {
  const body = JSON.stringify(event);
  const headers = { "Content-Type": "application/json", ...(opts.headers ?? sign(body, opts)) };
  const r = await fetch(`${API}/webhooks/resend`, { method: "POST", headers, body });
  return { status: r.status, data: await r.json().catch(() => null) };
}
const event = (type, extra = {}) => ({ type, created_at: new Date().toISOString(),
  data: { email_id: crypto.randomUUID(), to: [EMAIL.toUpperCase()], subject: "Confirm your ABRI account", ...extra } });
const lastMail = async () => (await admin(`/admin/accounts?email=${encodeURIComponent(EMAIL)}`)).accounts[0].lastMail;

// ─────────────────────────────────────────────────────────────────────────
console.log("\n1. Nothing sent yet");
assert.equal(await lastMail(), null);
ok("an account with no mail history shows no last email");

console.log("\n2. Signatures");
let r = await deliver(event("email.delivered"), { headers: {} });
assert.equal(r.status, 401);
r = await deliver(event("email.delivered"), { secret: "whsec_" + Buffer.from("someone-else").toString("base64") });
assert.equal(r.status, 401);
r = await deliver(event("email.delivered"), { at: Math.floor(Date.now() / 1000) - 3600 });
assert.equal(r.status, 401);
assert.equal(await db.mailEvent.count({ where: { email: EMAIL } }), 0);
ok("unsigned, wrongly signed and hour-old deliveries are refused and store nothing");

console.log("\n3. Reports land on the account");
r = await deliver(event("email.delivered"));
assert.equal(r.status, 200);
let m = await lastMail();
assert.equal(m.status, "delivered");
assert.equal(m.subject, "Confirm your ABRI account");
ok("a delivered report shows on the account, matched case-insensitively");

await new Promise((res) => setTimeout(res, 20));
r = await deliver(event("email.bounced", { bounce: { type: "Permanent", subType: "General", message: "550 5.7.1 Message rejected by policy" } }));
assert.equal(r.status, 200);
m = await lastMail();
assert.equal(m.status, "bounced");
assert.match(m.detail, /Message rejected by policy/);
ok("a later bounce replaces it, with the receiving server's reason");

console.log("\n4. Events that say nothing about delivery");
r = await deliver(event("email.opened"));
assert.equal(r.status, 200);
assert.equal(r.data.ignored, "email.opened");
assert.equal((await lastMail()).status, "bounced");
ok("opened/clicked are acknowledged and not stored");

await db.mailEvent.deleteMany({ where: { email: EMAIL } });
await db.account.deleteMany({ where: { email: EMAIL } });
await db.$disconnect();
console.log(`\n${pass} checks passed.`);
