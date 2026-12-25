// "Continue with Facebook" (lib/facebookAuth.js): the round trip and its
// state check, linking by email, no email shared, and signing up through a
// claim. This suite plays Facebook's Graph API on its own port. Its own
// e2e-facebook-* accounts and "E2E Facebook" businesses.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import http from "node:http";
import { createHmac, randomUUID } from "node:crypto";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL, TEST_FACEBOOK_PORT } from "./env.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-facebook-";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

// The code in the callback names the person: "code-<key>" → people[key].
const people = {};
const asked = [];
const server = http
  .createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    asked.push(url);
    const send = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (url.pathname === "/oauth/access_token") {
      const key = url.searchParams.get("code").replace("code-", "");
      if (!people[key] || url.searchParams.get("client_secret") !== "e2e-facebook-secret-not-real") return send(400, { error: { code: 100 } });
      return send(200, { access_token: `token-${key}` });
    }
    const token = url.searchParams.get("access_token");
    const proof = createHmac("sha256", "e2e-facebook-secret-not-real").update(token).digest("hex");
    if (url.searchParams.get("appsecret_proof") !== proof) return send(400, { error: { code: 100 } });
    send(200, people[token.replace("token-", "")]);
  })
  .listen(TEST_FACEBOOK_PORT, "127.0.0.1");

const cookiesOf = (r) => r.headers.getSetCookie().map((c) => c.split(";")[0]).filter((c) => !c.endsWith("=")).join("; ");
const visit = (path, cookie) => fetch(`${API}${path}`, { redirect: "manual", headers: cookie ? { cookie } : {} });
async function start(from) {
  const r = await visit(`/auth/facebook/start${from ? `?from=${encodeURIComponent(from)}` : ""}`);
  assert.equal(r.status, 302);
  const to = new URL(r.headers.get("location"));
  return { to, state: to.searchParams.get("state"), cookie: cookiesOf(r) };
}
async function signIn(key, from) {
  const { state, cookie } = await start(from);
  const r = await visit(`/auth/facebook/callback?code=code-${key}&state=${state}`, cookie);
  const to = new URL(r.headers.get("location"));
  return { path: to.pathname + to.search, cookie: cookiesOf(r) };
}
const me = async (cookie) => (await fetch(`${API}/auth/me`, { headers: { cookie } })).json();

const mail = (who) => `${P}${who}@e2e.test`;
async function clear() {
  const ids = (await db.business.findMany({ where: { name: { startsWith: "E2E Facebook" } }, select: { id: true } })).map((b) => b.id);
  await db.card.deleteMany({ where: { businessId: { in: ids } } });
  await db.networkEvent.deleteMany({ where: { subjectBusinessId: { in: ids } } });
  await db.activityEvent.deleteMany({ where: { businessId: { in: ids } } });
  await db.auditLog.deleteMany({ where: { businessId: { in: ids } } });
  await db.account.deleteMany({ where: { email: { startsWith: P } } });
  await db.business.deleteMany({ where: { id: { in: ids } } });
}
await clear();

const { to } = await start();
assert.equal(to.origin, "https://www.facebook.com");
assert.equal(to.searchParams.get("scope"), "public_profile,email");
assert.match(to.searchParams.get("redirect_uri"), /\/auth\/facebook\/callback$/);
ok("sends the browser to Facebook, asking only for name and email");

people.ann = { id: "fb-ann", name: "Ann", email: mail("ann") };
await db.account.create({ data: { email: mail("ann"), phone: "1", name: "Ann", role: "Director", passwordHash: await hashPassword("e2e-password-123"), emailVerified: true } });
const mineState = await start();
const theirs = await start();
const before = asked.length;
for (const [query, cookie] of [
  [`code=code-ann&state=${theirs.state}`, mineState.cookie],
  [`code=code-ann&state=${theirs.state}`, ""],
  ["code=code-ann", mineState.cookie],
]) {
  const r = await visit(`/auth/facebook/callback?${query}`, cookie);
  assert.match(r.headers.get("location"), /\/login\?error=facebook_failed$/);
  assert.equal(cookiesOf(r), "");
}
assert.equal(asked.length, before, "Facebook was never asked");
ok("an answer that this browser didn't ask for is refused");

const cancelled = await start();
let r = await visit(`/auth/facebook/callback?error=access_denied&state=${cancelled.state}`, cancelled.cookie);
assert.match(r.headers.get("location"), /error=facebook_cancelled$/);
people.shy = { id: "fb-shy", name: "Shy" };
assert.equal((await signIn("shy")).path, "/login?error=facebook_no_email");
assert.equal((await signIn("nobody")).path, "/login?error=facebook_failed");
ok("cancelling, sharing no email and a refused code each come back to login saying so");

let s = await signIn("ann", "/app/opportunities");
assert.equal(s.path, "/app/opportunities");
const { account } = await me(s.cookie);
assert.equal(account.email, mail("ann"));
assert.equal(account.facebook, true);
people.ann.email = mail("ann-moved");
s = await signIn("ann");
assert.equal((await me(s.cookie)).account.email, mail("ann"), "found by Facebook id once linked");
ok("the account with the same email is linked and signed in, and lands where it was going");

people.other = { id: "fb-other", name: "Other", email: mail("ann") };
assert.equal((await signIn("other")).path, "/login?error=facebook_linked");
for (const bad of ["https://evil.test", "//evil.test", "/login", "/app.evil.test", "/apple"]) {
  assert.equal((await signIn("ann", bad)).path, "/app");
}
ok("another Facebook account can't take it over; nobody can be sent off the site");

people.new = { id: "fb-new", name: "Newton", email: mail("new") };
s = await signIn("new", "/register?business=abc&card=xyz");
assert.equal(s.path, "/register?business=abc&card=xyz&facebook=1");
assert.equal(await db.account.count({ where: { email: mail("new") } }), 0);
assert.deepEqual(await (await visit("/auth/facebook/pending", s.cookie)).json(), { email: mail("new"), name: "Newton" });
assert.deepEqual(await (await visit("/auth/facebook/pending")).json(), { email: null, name: null });
const claim = (cookie, extra = {}) =>
  fetch(`${API}/businesses/claim`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ businessName: `E2E Facebook ${randomUUID().slice(0, 8)}`, category: "Law", location: "Petaling Jaya", ssm: "202401000001", repName: "Newton", repPhone: "60120000000", repRole: "Director", facebook: true, ...extra }),
  });
assert.equal((await claim("")).status, 401, "not without Facebook's answer");
r = await claim(s.cookie, { repEmail: "someone-else@e2e.test" });
assert.equal(r.status, 201);
const signedIn = await me(cookiesOf(r));
assert.equal(signedIn.account.email, mail("new"), "the email is Facebook's, not the form's");
assert.equal(signedIn.account.facebook, true);
assert.equal(signedIn.account.claimStatus, "approved");
assert.equal((await claim(s.cookie)).status, 409);
ok("someone new goes to the claim form, and claiming signs them in with no password");

await clear();
await db.$disconnect();
server.close();
console.log(`\n${pass} checks passed.`);
