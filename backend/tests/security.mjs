// Signing in: wrong-password pauses, sessions a member can see and end, and
// the authenticator step every admin goes through (lib/loginGuard.js,
// lib/session.js, lib/mfa.js). Its own e2e-sec-* accounts, cleared at its
// start and end.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { currentStep, totpAt } from "../src/lib/totp.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-sec-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

async function call(path, { method = "GET", cookie, body, agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130 Safari/537" } = {}) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { "user-agent": agent, ...(cookie ? { cookie } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null), cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
}
const mail = (who) => `${P}${who}@e2e.test`;
const login = (who, password = PASSWORD, extra = {}) =>
  call("/auth/login", { method: "POST", body: { email: mail(who), password }, ...extra });
const clear = () => db.account.deleteMany({ where: { email: { startsWith: P } } });
await clear();
const base = { phone: "60120000000", role: "Director", passwordHash: await hashPassword(PASSWORD), emailVerified: true };
const member = await db.account.create({ data: { ...base, email: mail("member"), name: "Mel Member" } });
const admin = await db.account.create({ data: { ...base, email: mail("admin"), name: "Ada Admin", isAdmin: true } });

console.log("\n1. Wrong passwords");
for (let i = 0; i < 4; i++) assert.equal((await login("member", "wrong")).status, 401);
assert.equal((await login("member")).status, 200, "four wrong tries don't pause anything");
for (let i = 0; i < 5; i++) assert.equal((await login("member", "wrong")).status, 401, "the right password cleared the count");
let r = await login("member");
assert.equal(r.status, 401, "after five, even the right password waits");
const unknown = await login("nobody");
assert.equal(unknown.data.error, r.data.error, "an email with no account gets the same words");
assert.equal((await call("/auth/resend-verification", { method: "POST", body: { email: mail("member"), password: PASSWORD } })).status, 401, "the other door that takes a password is paused too");
await db.account.update({ where: { id: member.id }, data: { lockedUntil: new Date(Date.now() - 1000) } });
assert.equal((await login("member")).status, 200, "and works again once the pause is over");
ok("five wrong passwords pause sign-in, and no answer says which emails exist");

console.log("\n2. Sessions");
const mac = (await login("member")).cookie;
const phone = (await login("member", PASSWORD, { agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18 Safari/604" })).cookie;
r = await call("/auth/sessions", { cookie: mac });
assert.equal(r.status, 200);
assert.equal(r.data.sessions.filter((s) => s.current).length, 1);
assert.equal(r.data.sessions.find((s) => s.current).device, "Chrome on Mac");
const other = r.data.sessions.find((s) => s.device === "Safari on iPhone");
assert.ok(other);
assert.ok(!JSON.stringify(r.data).includes("tokenHash"));
const token = mac.split("=")[1];
assert.equal(await db.session.count({ where: { tokenHash: token } }), 0, "the cookie's value isn't in the database");
const stranger = await db.account.create({ data: { ...base, email: mail("stranger"), name: "Sam Stranger" } });
const strangerCookie = (await login("stranger")).cookie;
assert.equal((await call(`/auth/sessions/${other.id}`, { method: "DELETE", cookie: strangerCookie })).status, 404, "you can only end your own");
assert.equal((await call(`/auth/sessions/${other.id}`, { method: "DELETE", cookie: mac })).status, 200);
assert.equal((await call("/auth/me", { cookie: phone })).status, 401, "that phone is signed out");
ok("a member sees their devices and can sign one out");

await login("member");
r = await call("/auth/sessions/others", { method: "DELETE", cookie: mac });
assert.ok(r.data.signedOut >= 1);
assert.equal((await call("/auth/sessions", { cookie: mac })).data.sessions.length, 1);
assert.equal((await call("/auth/logout", { method: "POST", cookie: mac })).status, 200);
assert.equal((await call("/auth/me", { cookie: mac })).status, 401, "a copied cookie dies with the sign-out");
ok("sign out everywhere else, and signing out really ends the session");

const before = (await login("member")).cookie;
const reset = await call("/auth/forgot-password", { method: "POST", body: { email: mail("member") } });
r = await call(`/auth/reset-password/${reset.data.token}`, { method: "POST", body: { password: "brand-new-password" } });
assert.equal(r.status, 200);
assert.equal((await call("/auth/me", { cookie: before })).status, 401);
assert.equal((await call("/auth/me", { cookie: r.cookie })).status, 200);
ok("a password reset signs out every other device");

r = await login("stranger");
await db.session.updateMany({ where: { accountId: stranger.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
assert.equal((await call("/auth/me", { cookie: r.cookie })).status, 401);
ok("an expired session is refused");

console.log("\n3. An admin's authenticator app");
r = await login("admin");
assert.equal(r.status, 200);
assert.deepEqual(r.data.mfa, { enrolled: false });
assert.equal(r.data.account.phone, undefined, "nothing beyond their name and email yet");
let cookie = r.cookie;
assert.equal((await call("/admin/claims", { cookie })).status, 401, "admin data is shut");
assert.equal((await call("/opportunities", { cookie })).status, 401, "so is everything a member can see");
assert.equal((await call("/auth/sessions", { cookie })).status, 401);
assert.equal((await call("/auth/mfa", { method: "POST", cookie, body: { code: "123456" } })).status, 400, "no code before the QR");
const setup = await call("/auth/mfa/setup", { method: "POST", cookie });
assert.match(setup.data.uri, /^otpauth:\/\/totp\/ABRI/);
assert.equal((await call("/auth/mfa/setup", { method: "POST", cookie })).data.secret, setup.data.secret, "reloading shows the same QR");
const stored = await db.account.findUnique({ where: { id: admin.id } });
assert.ok(!stored.mfaSecret.includes(setup.data.secret), "the secret is encrypted in the database");
const { secret } = setup.data;
const step = currentStep();
r = await call("/auth/mfa", { method: "POST", cookie, body: { code: totpAt(secret, step) } });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.recoveryCodes.length, 8);
assert.equal(r.data.mfa, undefined);
const { recoveryCodes } = r.data;
assert.equal((await call("/admin/claims", { cookie })).status, 200);
ok("first sign-in: nothing opens until a code from the QR checks out, then 8 recovery codes");

r = await call("/auth/me", { cookie });
for (const word of ["mfaSecret", "mfaRecoveryHashes", "failedLogins", "passwordHash", "facebookSub"]) assert.ok(!(word in r.data.account), word);
assert.equal((await call("/auth/mfa/setup", { method: "POST", cookie })).status, 400, "the QR is never shown again");
ok("no sign-in secret reaches the browser");

cookie = (await login("admin")).cookie;
assert.equal((await call("/admin/claims", { cookie })).status, 401, "each sign-in needs its own code");
assert.equal((await call("/auth/mfa", { method: "POST", cookie, body: { code: totpAt(secret, step) } })).status, 400, "a used code doesn't work twice");
r = await call("/auth/mfa", { method: "POST", cookie, body: { code: recoveryCodes[0].toLowerCase().replace("-", " ") } });
assert.equal(r.status, 200);
assert.equal(r.data.recoveryCodesLeft, 7);
cookie = (await login("admin")).cookie;
assert.equal((await call("/auth/mfa", { method: "POST", cookie, body: { code: recoveryCodes[0] } })).status, 400, "nor does a used recovery code");
ok("codes and recovery codes work once");

for (let i = 0; i < 5; i++) await call("/auth/mfa", { method: "POST", cookie, body: { code: "000000" } });
r = await call("/auth/mfa", { method: "POST", cookie, body: { code: recoveryCodes[1] } });
assert.equal(r.status, 429);
ok("five wrong codes pause the step for 15 minutes");

const [row] = await db.session.findMany({ where: { accountId: admin.id }, orderBy: { createdAt: "desc" }, take: 1 });
assert.ok(row.expiresAt - row.createdAt <= 8 * 60 * 60 * 1000 + 1000, "an admin session lasts 8 hours");
const memberCookie = (await login("stranger")).cookie;
assert.equal((await call("/auth/mfa/setup", { method: "POST", cookie: memberCookie })).status, 403);
await db.account.update({ where: { id: stranger.id }, data: { isAdmin: true } });
assert.equal((await call("/opportunities", { cookie: memberCookie })).status, 401, "a member made an admin needs the code at once");
ok("admin sessions are short, and becoming an admin turns the step on");

await clear();
await db.$disconnect();
console.log(`\n${pass} checks passed.`);
