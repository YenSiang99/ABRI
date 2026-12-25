import fs from "node:fs";

// Where the suites read and write, resolved in ONE place.
//
// WHY THIS FILE EXISTS. Every suite used to carry its own copy of
//
//   fs.readFileSync(new URL("../.env", …)).match(/^DIRECT_URL=(.*)$/m)[1]…
//
// which meant eleven files independently decided which database the tests hit,
// and they all decided "the development one". That is how a browser tab ended
// up showing `e2e-primary` and its fixtures beside real businesses: the suites were never wrong, they were pointed at the wrong
// database, and every `npm test` added another copy of their rows.
//
// TEST_DATABASE_URL is that database now. DIRECT_URL stays as the fallback so
// a checkout without the new .env line still runs — it just runs where it used
// to, which is the behaviour to keep working rather than to fail loudly on.

function fromEnvFile(key) {
  const path = new URL("../.env", import.meta.url);
  if (!fs.existsSync(path)) return null;
  const match = fs
    .readFileSync(path, "utf8")
    .match(new RegExp(`^${key}=(.*)$`, "m"));
  return match ? match[1].trim().replace(/^["']|["']$/g, "") : null;
}

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? fromEnvFile("TEST_DATABASE_URL") ?? fromEnvFile("DIRECT_URL");

if (!TEST_DATABASE_URL) {
  throw new Error(
    "No TEST_DATABASE_URL or DIRECT_URL in backend/.env — see tests/README.md.",
  );
}

// The API the suites drive. run-all.mjs starts a backend of its own against the
// test database and points this at it, so the two never share a port with the
// server you are running in another terminal.
const API = process.env.TEST_API_URL ?? "http://localhost:4000";

// The Resend webhook signing secret the test API is started with
// (run-all.mjs), so mail-events.mjs can sign its own deliveries. Not a real
// secret: it only ever signs requests to the test API.
const TEST_WEBHOOK_SECRET = "whsec_" + Buffer.from("abri-e2e-webhook-secret-not-real").toString("base64");

// "Continue with Google" in the test API: a made-up client ID, and Google's
// signing keys swapped for a local key set that google.mjs serves on this
// port, so the suite can sign its own ID tokens (lib/googleAuth.js).
const TEST_GOOGLE_CLIENT_ID = "e2e-google-client.apps.googleusercontent.com";
const TEST_GOOGLE_JWKS_PORT = 4019;

// "Continue with Facebook": facebook.mjs stands in for Facebook's Graph API on
// this port.
const TEST_FACEBOOK_PORT = 4018;

export { TEST_DATABASE_URL, API, TEST_WEBHOOK_SECRET, TEST_GOOGLE_CLIENT_ID, TEST_GOOGLE_JWKS_PORT, TEST_FACEBOOK_PORT };
