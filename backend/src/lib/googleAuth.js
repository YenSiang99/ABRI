import { createPublicKey } from "node:crypto";
import jwt from "jsonwebtoken";

// "Continue with Google" (Google Identity Services). The browser shows
// Google's own button; when someone picks their account Google hands the
// page a signed ID token (a JWT), the page sends it here, and this checks it
// came from Google, for OUR app, and is still fresh. Its email is then as
// good as one confirmed by our own link, which is what a sign-in, an account
// link and (since 11 Dec 2026) a claim approval rest on.
//
// GOOGLE_CLIENT_ID is the app's OAuth client ID from Google Cloud (public,
// not a secret). Unset: the feature is off, the button isn't shown and these
// routes answer 503.
//
// Google's signing keys are fetched from GOOGLE_JWKS_URL (Google's own by
// default) and cached for as long as Google says. The suites point it at a
// local key set so they can sign test tokens: same checks, other keys.

const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const DEFAULT_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

class GoogleAuthError extends Error {
  constructor(message, status = 401) {
    super(message);
    this.status = status;
  }
}

function googleClientId() {
  return process.env.GOOGLE_CLIENT_ID?.trim() || null;
}

let cache = { keys: new Map(), expires: 0 };

async function loadKeys(force = false) {
  if (!force && cache.expires > Date.now() && cache.keys.size) return cache.keys;
  const res = await fetch(process.env.GOOGLE_JWKS_URL?.trim() || DEFAULT_JWKS_URL);
  if (!res.ok) throw new GoogleAuthError("Couldn't reach Google to check your sign-in. Please try again.", 503);
  const { keys = [] } = await res.json();
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  cache = {
    keys: new Map(keys.map((jwk) => [jwk.kid, createPublicKey({ key: jwk, format: "jwk" })])),
    expires: Date.now() + maxAge * 1000,
  };
  return cache.keys;
}

// The identity in a Google ID token: { sub, email, name }. Throws a
// GoogleAuthError (with an HTTP status) for anything that doesn't hold up.
async function verifyGoogleCredential(credential) {
  const clientId = googleClientId();
  if (!clientId) throw new GoogleAuthError("Google sign-in isn't set up yet.", 503);
  if (typeof credential !== "string" || credential.split(".").length !== 3) {
    throw new GoogleAuthError("That Google sign-in didn't work. Please try again.");
  }

  const kid = jwt.decode(credential, { complete: true })?.header?.kid;
  let key = (await loadKeys()).get(kid);
  // Google rotates its keys; one we haven't seen may be new.
  if (!key) key = (await loadKeys(true)).get(kid);
  if (!key) throw new GoogleAuthError("That Google sign-in didn't work. Please try again.");

  let payload;
  try {
    payload = jwt.verify(credential, key, { algorithms: ["RS256"], audience: clientId, issuer: GOOGLE_ISSUERS });
  } catch {
    throw new GoogleAuthError("That Google sign-in has expired or isn't valid. Please try again.");
  }
  if (!payload.sub || !payload.email || payload.email_verified !== true) {
    throw new GoogleAuthError("Your Google account's email isn't verified, so it can't be used to sign in.");
  }
  return { sub: String(payload.sub), email: String(payload.email).trim(), name: payload.name ? String(payload.name).trim() : "" };
}

export { googleClientId, verifyGoogleCredential, GoogleAuthError };
