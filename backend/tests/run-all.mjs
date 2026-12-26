import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { TEST_DATABASE_URL, TEST_WEBHOOK_SECRET, TEST_GOOGLE_CLIENT_ID, TEST_GOOGLE_JWKS_PORT, TEST_FACEBOOK_PORT } from "./env.mjs";

// Runs every suite in this directory, in order, against a backend IT STARTS
// ITSELF on TEST_PORT, pointed at TEST_DATABASE_URL.
//
//   npm run db:start        # Postgres
//   npm test                # this — starts its own API, runs, stops it
//
// IT USED TO NEED YOUR DEV SERVER, and that is the thing that changed. The
// suites drove http://localhost:4000, which is the server you run with
// `npm run dev`, which is pointed at the DEVELOPMENT database — so every run
// wrote a fresh copy of every e2e fixture into the directory you were looking
// at in the browser. Nothing was broken; the tests were simply aimed at the wrong
// database, and they were aimed there by every suite independently.
//
// Now there is one database for you and one for them, and neither this file
// nor any suite can reach yours: env.mjs resolves TEST_DATABASE_URL, and the
// API below is started with that as its DATABASE_URL on a port your dev server
// does not use. Run `npm run dev` beside this as much as you like.
//
// Each suite drives the real API over HTTP with real sessions and asserts with
// node:assert. There is no test framework — that is deliberate for now, and
// the cost of it is this file: the ordering knowledge below has to live
// somewhere, and until this existed it lived in whoever last ran them.

const here = path.dirname(fileURLToPath(import.meta.url));

// SEEDED FIRST, ALWAYS. Every suite assumes the ten e2e- businesses exist;
// none of them creates its own from scratch. Not a test, which is why it is
// named fixtures.mjs and is not in the list below.
const FIXTURES = "fixtures.mjs";

// ORDER IS LOAD-BEARING. One real dependency, found the hard way:
//
//   lookup.mjs EXHAUSTS ITS OWN RATE-LIMIT BUDGET. Its last step fires 40
//     anonymous lookups to prove the limiter trips — that is the assertion.
//     The limiter is a 60-second window keyed on IP for anonymous callers, so
//     lookup.mjs waits the window out at its start rather than failing on a
//     second run inside a minute.
//
const SUITES = [
  "feed.mjs",
  "ssm-verification.mjs",
  // The papers sent with an SSM number; resets e2e-t1 and its documents at
  // its start and leaves it at L1 with nothing pending.
  "ssm-documents.mjs",
  "lookup.mjs",
  "directory.mjs",
  "tiers.mjs",
  "map-pin.mjs",
  // This suite creates and confirms portfolio entries between the e2e
  // businesses and cleans none of them up — they are fixtures' rows to remove,
  // not this file's, and teardown-e2e.mjs knows about the table.
  "portfolio.mjs",
  // Creates its own e2e-claim-* listings and claimant accounts, and clears
  // last run's at its start.
  "claims.mjs",
  // Creates and deletes its own e2e-admin-biz-* listings through the admin
  // routes; clears last run's at its start.
  "admin-businesses.mjs",
  // Registers, claims and deletes its own e2e-adminacct* accounts and
  // e2e-admin-acct-* listings; clears last run's at its start.
  "admin-accounts.mjs",
  // Its own e2e-recovery* accounts and e2e-recovery-* listing; clears last
  // run's at its start. Calls forgot-password a handful of times, well
  // under that route's per-IP limit.
  "auth-recovery.mjs",
  // Moves the Founding settings and puts them back (open, no end date).
  "founding.mjs",
  // Stateless; stubs fetch to test the model call in-process.
  "ask.mjs",
  // Signed Resend webhooks → the admin Users "Last email" column. Its own
  // e2e-mail* account and MailEvent rows; clears last run's at its start.
  "mail-events.mjs",
  // Card links and the token a tap needs. Its own e2e-card-* businesses and
  // claimants; clears last run's at its start.
  "cards.mjs",
  // Post → reply → pick → project → timeline → complete/close. Its own
  // e2e-opp-* businesses and accounts; clears last run's at its start.
  "opportunities.mjs",
  // Adding past work, email invitations, photos. Its own e2e-work-* businesses
  // and accounts; clears last run's at its start.
  "past-work.mjs",
  "audit-members.mjs",
  // Follow-up emails: who is due what, the limits, and turning them off. Its
  // own e2e-nudge-* rows; sends nothing.
  "nudges.mjs",
  // The welcome questions. Its own e2e-welcome-* rows.
  "welcome.mjs",
  // The logo route and an owner's upload / removal. Its own e2e-logo-*
  // business; clears last run's at its start.
  "logos.mjs",
  // A member's own photo. Its own e2e-photo-* business and accounts; clears
  // last run's at its start.
  "photos.mjs",
  // "Continue with Google": sign-in, linking, sign-up through a claim. Serves
  // its own key set; its own e2e-google-* rows, cleared at its start.
  "google.mjs",
  // Password lockout, sessions and the admin's authenticator step. Its own
  // e2e-sec-* accounts, cleared at its start and end.
  "security.mjs",
  // The admin activity log: what gets an entry, and which changes refuse to
  // happen without a reason. Its own e2e-audit-* rows.
  "audit.mjs",
  // What each plan may do in a month, upgrade requests, and the emails before
  // a plan ends. Its own e2e-limit-* rows.
  "limits.mjs",
  // "Continue with Facebook", against a stand-in for Facebook. Its own
  // e2e-facebook-* rows.
  "facebook.mjs",
];

// `npm test -- google security` runs just those, in the order above.
const wanted = process.argv.slice(2);
const unknownSuites = wanted.filter((w) => !SUITES.includes(`${w}.mjs`));
if (unknownSuites.length) {
  console.error(`No such suite: ${unknownSuites.join(", ")}`);
  process.exit(1);
}
const TO_RUN = wanted.length ? SUITES.filter((s) => wanted.includes(s.replace(/\.mjs$/, ""))) : SUITES;

function run(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, file)], {
      // Inherited so a failing assertion prints its own stack where you can
      // read it. Capturing and re-printing would bury the one line that says
      // which assertion went.
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ code, out }));
  });
}

const label = (f) => f.replace(/\.mjs$/, "").padEnd(28);

// Not 4000. A dev server on the default port must be able to keep running
// beside this, against its own database, without either noticing the other.
const TEST_PORT = Number(process.env.TEST_PORT ?? 4010);
const TEST_API_URL = `http://localhost:${TEST_PORT}`;

// Passed to every suite through the environment rather than written into a
// file, so nothing here can leave a checkout pointed at the test database.
//
// DATABASE_URL and DIRECT_URL are set here too, not just TEST_DATABASE_URL, and
// that is load-bearing rather than belt-and-braces. Two suites import a src/
// module directly (tiers.mjs reaches for notifyWatchers), and those modules
// construct a bare `new PrismaClient()` that resolves its own connection —
// which lands on the DEVELOPMENT database unless the variable it reads is
// already pointing elsewhere. The symptom when it is not is silent and
// baffling: the suite writes a row through the API, reads it back through its
// own client, and the src/ module sees no row at all, because the three are
// not all looking at the same database.
const childEnv = {
  ...process.env,
  TEST_DATABASE_URL,
  TEST_API_URL,
  DATABASE_URL: TEST_DATABASE_URL,
  DIRECT_URL: TEST_DATABASE_URL,
};

async function startApi() {
  const server = spawn(process.execPath, [path.join(here, "..", "src", "index.js")], {
    env: {
      ...childEnv,
      DATABASE_URL: TEST_DATABASE_URL,
      DIRECT_URL: TEST_DATABASE_URL,
      PORT: String(TEST_PORT),
      // The suites drive the API directly, never a browser, so no origin ever
      // needs to be allowed through CORS.
      FRONTEND_URL: TEST_API_URL,
      // No mail provider: nothing is sent to the e2e- addresses, and link
      // tokens come back in API responses (lib/mailer.js devOnlyToken), which
      // is how the claim suites open their own confirmation links. Set, not
      // deleted, because dotenv never overrides a variable that exists.
      SMTP_HOST: "",
      // No model: ask.mjs checks the route's validation and its "not set up"
      // answer, and a run never spends real quota. Blank for the same dotenv
      // reason as SMTP_HOST.
      GEMINI_API_KEY: "",
      // Encrypts authenticator secrets (lib/secrets.js); security.mjs.
      ENCRYPTION_KEY: "e2e-encryption-key-not-real",
      // mail-events.mjs signs its webhook deliveries with this.
      RESEND_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
      // google.mjs signs its own "Google" ID tokens with keys it serves here.
      GOOGLE_CLIENT_ID: TEST_GOOGLE_CLIENT_ID,
      GOOGLE_JWKS_URL: `http://127.0.0.1:${TEST_GOOGLE_JWKS_PORT}/certs`,
      FACEBOOK_APP_ID: "e2e-facebook-app",
      FACEBOOK_APP_SECRET: "e2e-facebook-secret-not-real",
      FACEBOOK_REDIRECT_URI: "",
      FACEBOOK_GRAPH_URL: `http://127.0.0.1:${TEST_FACEBOOK_PORT}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));

  // Poll rather than sleep: startup is fast when Postgres is warm and slow the
  // first time Prisma opens a pool, and a fixed wait has to be long enough for
  // the second on every single run.
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      console.error(log);
      throw new Error(`Test API exited with code ${server.exitCode} before it was ready.`);
    }
    try {
      const res = await fetch(`${TEST_API_URL}/health/db`);
      if (res.ok) return server;
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  server.kill("SIGKILL");
  console.error(log);
  throw new Error(`Test API did not become healthy on ${TEST_API_URL} within 30s.`);
}

console.log(`Starting test API on ${TEST_API_URL} (database: ${new URL(TEST_DATABASE_URL).pathname.slice(1)})…`);
const api = await startApi();

// Killed on every exit path, including Ctrl-C, so an interrupted run does not
// leave a server holding the port and the test database open.
const stopApi = () => {
  if (!api.killed) api.kill("SIGTERM");
};
process.on("exit", stopApi);
process.on("SIGINT", () => {
  stopApi();
  process.exit(130);
});

// The fictional base listings (tests/base-listings.mjs), which several suites assume exist rather than create:
// directory.mjs needs the row count to be able to exceed its paging cap, and
// lookup.mjs searches names it does not own. They were always there when the
// tests ran against the development database; on a database of their own they
// have to be put there. Idempotent upserts, so this is free on every run after
// the first.
console.log("Seeding base listings…");
const listings = await new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(here, "base-listings.mjs")], {
    env: { ...childEnv, DATABASE_URL: TEST_DATABASE_URL, DIRECT_URL: TEST_DATABASE_URL },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  child.on("close", (code) => resolve({ code, out }));
});
if (listings.code !== 0) {
  console.error(listings.out);
  console.error("\nCould not seed the base listings into the test database.");
  stopApi();
  process.exit(1);
}

console.log("Seeding fixtures…");
const seeded = await run(FIXTURES);
if (seeded.code !== 0) {
  console.error(seeded.out);
  console.error("\nCould not seed fixtures. Is the database up (npm run db:start)?");
  stopApi();
  process.exit(1);
}

const results = [];
for (const suite of TO_RUN) {
  const { code, out } = await run(suite);
  // Every suite ends with "N checks passed.", but fall back to the exit code
  // rather than insisting on a format none of them agreed to — a suite that
  // prints its own summary is still allowed to pass.
  const passed = out.match(/(\d+) checks passed\./)?.[1];
  const ok = code === 0;
  results.push({ suite, ok, passed, out });
  console.log(
    `  ${ok ? "✓" : "✗"} ${label(suite)}${ok ? (passed ? `${passed} checks` : "ok") : "FAILED"}`,
  );
}

// Failures are printed AFTER the whole run, not on first sight, and the run
// never stops early. These suites are largely independent; halting on the
// first would hide the state of the other nine, which is exactly what you
// want to know when something has broken widely.
const failed = results.filter((r) => !r.ok);
for (const r of failed) {
  console.error(`\n${"─".repeat(60)}\n${r.suite}\n${"─".repeat(60)}`);
  console.error(r.out.trimEnd());
}

const total = results.reduce((n, r) => n + Number(r.passed ?? 0), 0);
console.log(
  `\n${results.length - failed.length}/${results.length} suites passed · ${total} checks`,
);
process.exit(failed.length === 0 ? 0 : 1);
