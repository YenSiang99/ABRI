// "Continue with Google" (lib/googleAuth.js): which tokens are accepted,
// signing in, linking a password account by email, and signing up through a
// claim with no password.
//
// The test API checks tokens against the key set served below instead of
// Google's (run-all.mjs sets GOOGLE_JWKS_URL), so this suite signs its own
// "Google" ID tokens. Its own e2e-google-* accounts and "E2E Google" businesses,
// cleared at its start and end.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import http from "node:http";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { API, TEST_DATABASE_URL, TEST_GOOGLE_CLIENT_ID, TEST_GOOGLE_JWKS_PORT } from "./env.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-google-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

// The stand-in for Google's key set: one key we sign with, served as JWKS.
const KID = "e2e-key-1";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const jwks = { keys: [{ ...publicKey.export({ format: "jwk" }), kid: KID, alg: "RS256", use: "sig" }] };
const server = http
  .createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "public, max-age=60" });
    res.end(JSON.stringify(jwks));
  })
  .listen(TEST_GOOGLE_JWKS_PORT, "127.0.0.1");

function idToken(claims = {}, { key = privateKey, kid = KID, expiresIn = "1h" } = {}) {
  return jwt.sign(
    { iss: "https://accounts.google.com", aud: TEST_GOOGLE_CLIENT_ID, email_verified: true, ...claims },
    key,
    { algorithm: "RS256", keyid: kid, expiresIn },
  );
}

async function call(path, { method = "GET", cookie, body } = {}) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: r.status,
    data: await r.json().catch(() => null),
    cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "),
  };
}

const mail = (who) => `${P}${who}@e2e.test`;
async function clear() {
  const businesses = await db.business.findMany({ where: { name: { startsWith: "E2E Google" } }, select: { id: true } });
  const ids = businesses.map((b) => b.id);
  const accounts = await db.account.findMany({ where: { email: { startsWith: P, mode: "insensitive" } }, select: { id: true } });
  await db.emailVerificationToken.deleteMany({ where: { OR: [{ email: { startsWith: P, mode: "insensitive" } }, { accountId: { in: accounts.map((a) => a.id) } }] } });
  await db.card.deleteMany({ where: { businessId: { in: ids } } });
  await db.networkEvent.deleteMany({ where: { subjectBusinessId: { in: ids } } });
  await db.activityEvent.deleteMany({ where: { businessId: { in: ids } } });
  await db.account.deleteMany({ where: { email: { startsWith: P, mode: "insensitive" } } });
  await db.business.deleteMany({ where: { id: { in: ids } } });
}
await clear();

const claimBody = (extra = {}) => ({
  businessName: `E2E Google ${randomUUID().slice(0, 8)}`,
  category: "Law",
  location: "Petaling Jaya",
  ssm: "202401000001",
  repName: "Google Claimant",
  repPhone: "60120000000",
  repRole: "Director",
  ...extra,
});

// ─────────────────────────────────────────────────────────────────────────
const config = await call("/auth/google/config");
assert.equal(config.data.clientId, TEST_GOOGLE_CLIENT_ID);
ok("the page is told the client ID, so it can draw the button");

const sub = `e2e-sub-${randomUUID()}`;
const signin = (claims, opts) => call("/auth/google", { method: "POST", body: { credential: idToken(claims, opts) } });
const base = { sub, email: mail("new"), name: "Gina Google" };
for (const [why, r] of [
  ["garbage", await call("/auth/google", { method: "POST", body: { credential: "not-a-token" } })],
  ["another app's token", await signin({ ...base, aud: "someone-else.apps.googleusercontent.com" })],
  ["not from Google", await signin({ ...base, iss: "https://evil.example" })],
  ["expired", await signin(base, { expiresIn: -60 })],
  ["signed with a key Google doesn't have", await signin(base, { key: stranger, kid: "unknown" })],
  ["signed with the wrong key under Google's key id", await signin(base, { key: stranger })],
  ["email not verified by Google", await signin({ ...base, email_verified: false })],
]) {
  assert.equal(r.status, 401, `${why}: ${JSON.stringify(r.data)}`);
  assert.ok(!r.cookie.includes("="), `${why}: no session`);
}
ok("tokens that are garbage, for another app, not Google's, expired, forged or unverified are refused");

const unknown = await signin(base);
assert.equal(unknown.status, 200);
assert.deepEqual(unknown.data, { needsSignup: true, email: mail("new"), name: "Gina Google" });
assert.equal(await db.account.count({ where: { email: mail("new") } }), 0, "nothing is created at sign-in");
ok("a Google account with no ABRI account is sent to sign-up, and nothing is created");

// ─────────────────────────────────────────────────────────────────────────
const signup = await call("/businesses/claim", {
  method: "POST",
  body: claimBody({ googleCredential: idToken(base), repEmail: "ignored@e2e.test" }),
});
assert.equal(signup.status, 201, JSON.stringify(signup.data));
assert.equal(signup.data.signedIn, true);
assert.ok(signup.cookie.includes("="), "signed in on the spot");
const created = await db.account.findFirst({ where: { googleSub: sub } });
assert.equal(created.email, mail("new"), "the email is Google's, not whatever the form sent");
assert.equal(created.emailVerified, true);
assert.equal(created.claimStatus, "approved", "the claim is approved without a confirmation email");
assert.equal(await db.emailVerificationToken.count({ where: { accountId: created.id } }), 0);
const me = await call("/auth/me", { cookie: signup.cookie });
assert.equal(me.status, 200);
assert.equal(me.data.account.google, true);
assert.ok(!JSON.stringify(me.data).includes(sub), "Google's user id stays on the server");
assert.equal((await call("/auth/login", { method: "POST", body: { email: mail("new"), password: PASSWORD } })).status, 401, "no password was set");
ok("sign-up through a claim with Google: no password, email confirmed, claim approved, signed in");

const again = await signin(base);
assert.equal(again.status, 200, JSON.stringify(again.data));
assert.equal(again.data.account.email, mail("new"));
assert.ok(again.cookie.includes("="));
ok("the same Google account signs straight back in");

const dup = await call("/businesses/claim", { method: "POST", body: claimBody({ googleCredential: idToken(base) }) });
assert.equal(dup.status, 409);
assert.equal(await db.account.count({ where: { email: { startsWith: P } } }), 1);
ok("signing up twice with the same Google account is refused");

// ─────────────────────────────────────────────────────────────────────────
// A password claimant who never opened the confirmation email.
const pw = await call("/businesses/claim", { method: "POST", body: claimBody({ repEmail: mail("pw"), password: PASSWORD }) });
assert.equal(pw.status, 201, JSON.stringify(pw.data));
const pending = await db.account.findUnique({ where: { email: mail("pw") } });
assert.equal(pending.claimStatus, "pending");
assert.equal(pending.emailVerified, false);
const pwSub = `e2e-sub-${randomUUID()}`;
const link = await signin({ sub: pwSub, email: mail("pw").toUpperCase(), name: "Pat Password" });
assert.equal(link.status, 200, JSON.stringify(link.data));
assert.ok(link.cookie.includes("="));
const linked = await db.account.findUnique({ where: { email: mail("pw") } });
assert.equal(linked.googleSub, pwSub);
const added = await db.auditLog.findMany({ where: { accountId: linked.id, action: "account.sign_in_added" } });
assert.deepEqual(added.map((e) => e.changes), [{ signInMethod: [null, "Google"] }], "a new way in is written down");
assert.equal(linked.emailVerified, true);
assert.equal(linked.claimStatus, "approved", "Google confirming the email approves the waiting claim");
assert.equal((await call("/auth/login", { method: "POST", body: { email: mail("pw"), password: PASSWORD } })).status, 401);
ok("a never-confirmed account is linked, confirmed, approved and signed in, and the password set by whoever made it stops working");

// The usual case: they confirmed their own email, so the password is theirs.
const own = await call("/auth/register", { method: "POST", body: { email: mail("own"), password: PASSWORD, name: "Olive Own", phone: "60120000000", role: "Director" } });
await call(`/auth/verify-claim/${own.data.token}`, { method: "POST" });
assert.equal((await signin({ sub: `e2e-sub-${randomUUID()}`, email: mail("own"), name: "Olive Own" })).status, 200);
assert.equal((await call("/auth/login", { method: "POST", body: { email: mail("own"), password: PASSWORD } })).status, 200);
ok("a confirmed account keeps its password when it's linked");

const other = await signin({ sub: `e2e-sub-${randomUUID()}`, email: mail("pw"), name: "Someone Else" });
assert.equal(other.status, 409);
assert.equal((await db.account.findUnique({ where: { email: mail("pw") } })).googleSub, pwSub, "the link is unchanged");
ok("an account already linked to one Google account can't be taken by another with the same email");

await clear();
await db.$disconnect();
server.close();
console.log(`\n${pass} checks passed.`);
