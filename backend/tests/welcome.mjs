// The welcome questions (lib/businessAnswers.js): saving a step at a time,
// what is refused, that answers stay private, who gets suggested, and the
// admin's totals. Its own e2e-welcome-* rows, cleared at its start and end.
import { PrismaClient } from "@prisma/client";
import assert from "node:assert";
import { hashPassword } from "../src/lib/password.js";
import { API, TEST_DATABASE_URL } from "./env.mjs";
import { passMfa } from "./admin.mjs";

const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
const P = "e2e-welcome-";
const PASSWORD = "e2e-password-123";
let pass = 0;
const ok = (m) => { console.log("  ✓", m); pass++; };

async function clear() {
  const mine = { startsWith: P };
  await db.auditLog.deleteMany({ where: { businessId: mine } });
  await db.profileView.deleteMany({ where: { OR: [{ viewedId: mine }, { viewerId: mine }] } });
  await db.account.deleteMany({ where: { email: mine } });
  await db.business.deleteMany({ where: { id: mine } });
}
await clear();

const passwordHash = await hashPassword(PASSWORD);
async function member(name, category, { business = {}, account = {} } = {}) {
  const id = P + name;
  await db.business.create({ data: { id, name: `Welcome ${name}`, category, location: "Ijok", verificationLevel: "L1", ...business } });
  await db.account.create({
    data: { email: `${id}@e2e.test`, phone: "0123", name: "Welcome Tester", role: "Owner", passwordHash, emailVerified: true, businessId: id, claimStatus: "approved", ...account },
  });
  const r = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: `${id}@e2e.test`, password: PASSWORD }) });
  assert.equal(r.status, 200);
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (path, method = "GET", body = undefined) => {
    const res = await fetch(`${API}${path}`, { method, headers: { cookie, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}
const put = (as, body) => as("/answers", "PUT", body);

console.log("welcome");
const cafe = await member("cafe", "Food & Beverage");
const law = await member("law", "Law");
const seeker = await member("seeker", "Logistics", { business: { location: "Klang" } });

assert.equal((await cafe("/auth/me")).data.business.answers, null);
let r = await put(cafe, { category: "Events & Entertainment" });
assert.equal(r.status, 200);
assert.equal(r.data.answers.doneAt, null, "not done yet, so it opens again");
await put(cafe, { teamSize: "2-10", sellsTo: ["businesses", "consumers"] });
await put(cafe, { goals: ["customers", "trust"] });
r = await put(cafe, { lookingFor: ["Law", "Accounting & Tax"], done: true });
const mine = (await cafe("/auth/me")).data.business;
assert.ok(mine.answers.doneAt);
assert.deepEqual([mine.answers.category, mine.answers.teamSize, mine.answers.goals.length], ["Events & Entertainment", "2-10", 2], "each step kept the others");
assert.equal(mine.category, "Food & Beverage", "saying so doesn't move their listing");
ok("saved a step at a time, and finished once");

r = await put(cafe, { services: ["Something we do"] });
assert.equal(r.status, 200);
assert.deepEqual((await cafe("/auth/me")).data.business.services, ["Something we do"]);
assert.equal(await db.auditLog.count({ where: { businessId: `${P}cafe`, action: "business.edited" } }), 1);
await put(cafe, { services: ["Something we do"] });
assert.equal(await db.auditLog.count({ where: { businessId: `${P}cafe`, action: "business.edited" } }), 1, "no change, no entry");
ok("services go on their profile, and are logged");

for (const bad of [
  { category: "Wizardry" }, { teamSize: "9" }, { sellsTo: "businesses" }, { sellsTo: ["aliens"] }, { goals: ["hiring"] }, { lookingFor: ["Wizardry"] },
  { lookingFor: ["Law", "Design", "Retail", "Property", "Education", "Logistics"] }, { services: "x" },
]) assert.equal((await put(cafe, bad)).status, 400, JSON.stringify(bad));
assert.equal((await fetch(`${API}/answers`, { method: "PUT" })).status, 401);
ok("only answers from the lists, up to five kinds, signed in");

await put(seeker, { lookingFor: ["Events & Entertainment"], done: true });
const names = async (as) => (await as("/answers/matches")).data.businesses.filter((b) => b.id.startsWith(P)).map((b) => b.id.slice(P.length));
const everyone = (await cafe("/answers/matches")).data.businesses;
assert.equal(everyone[0].id, `${P}law`, "the kind they want, nearest first");
assert.deepEqual(await names(cafe), ["law", "seeker"], "the kind they want, then a member who wants their kind");
assert.deepEqual(await names(law), [], "never asked, nothing to go on");
const [match] = (await cafe("/answers/matches")).data.businesses;
assert.ok(!("answers" in match) && !("logoKey" in match));
ok("suggests who they want to meet, and who wants to meet them");

const seen = JSON.stringify((await law(`/businesses/${P}cafe`)).data) + JSON.stringify((await law("/businesses?membersOnly=true&location=Ijok")).data);
assert.doesNotMatch(seen, /lookingFor|teamSize|sellsTo|"goals"/);
ok("other members can't see the answers");

const boss = await member("boss", "Design", { account: { isAdmin: true, businessId: null, claimStatus: null } });
assert.equal((await cafe("/admin/member-answers")).status, 403);
await passMfa(db, `${P}boss@e2e.test`);
const all = (await boss("/admin/member-answers")).data;
const row = all.latest.find((x) => x.business.id === `${P}cafe`);
assert.equal(row.differs, true, "listed as one thing, says another");
assert.ok(all.totals.goals.some((g) => g.value === "trust") && all.answered <= all.members);
ok("admins see the totals and where a listing looks wrong");

await clear();
console.log(`\n${pass} checks passed.`);
await db.$disconnect();
