import { createHmac, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";

import { baseOptions } from "./cookies.js";
import { randomToken } from "./secrets.js";

// "Continue with Facebook". Unlike Google's, this is a round trip: the
// browser goes to Facebook, which sends it back to our callback with a code,
// and this swaps the code for who the person is. (Pattern from Meta's manual
// login flow: the state is what ties the answer to the browser that asked.)
//
// Off until FACEBOOK_APP_ID and FACEBOOK_APP_SECRET are set: the button isn't
// drawn and the routes answer 503. The callback address below must be listed
// in the Meta app under Facebook Login → Valid OAuth Redirect URIs.
//
// FACEBOOK_GRAPH_URL is only for the test suite, which stands in for Facebook.

// word: goes on the login page's address as ?error=facebook_<word>, where
// pages/auth/Login.jsx turns it into a sentence.
class FacebookAuthError extends Error {
  constructor(word, message = word) {
    super(message);
    this.word = word;
  }
}

const VERSION = "v27.0";
const STATE_COOKIE = "abri_fb_state";
const SIGNUP_COOKIE = "abri_fb_signup";
const STATE_TTL_MS = 10 * 60 * 1000;
const SIGNUP_TTL_MS = 60 * 60 * 1000;

const appId = () => process.env.FACEBOOK_APP_ID?.trim() || null;
const appSecret = () => process.env.FACEBOOK_APP_SECRET?.trim() || null;
const facebookOn = () => Boolean(appId() && appSecret());

// The site proxies /api/* here (frontend/nginx.conf); a developer's machine
// has no proxy, so the browser comes back to this server directly.
const redirectUri = () =>
  process.env.FACEBOOK_REDIRECT_URI?.trim() ||
  (process.env.NODE_ENV === "production"
    ? `${process.env.FRONTEND_URL}/api/auth/facebook/callback`
    : `http://localhost:${process.env.PORT || 4000}/auth/facebook/callback`);

// Where to send them afterwards. Only our own app or sign-up pages, so the
// link can't be used to bounce somebody to another site.
const safeFrom = (from) =>
  typeof from === "string" && from.length < 500 && /^\/(app|register)([/?]|$)/.test(from) ? from : "/app";

// Starts the round trip: remembers this browser, returns Facebook's address.
function startFacebook(res, from) {
  const state = randomToken();
  res.cookie(STATE_COOKIE, `${state}.${Buffer.from(safeFrom(from)).toString("base64url")}`, {
    ...baseOptions,
    maxAge: STATE_TTL_MS,
  });
  const query = new URLSearchParams({
    client_id: appId(),
    redirect_uri: redirectUri(),
    state,
    response_type: "code",
    scope: "public_profile,email",
    // Asks again for the email if they turned it off last time.
    auth_type: "rerequest",
  });
  return `https://www.facebook.com/${VERSION}/dialog/oauth?${query}`;
}

async function graph(path, query) {
  const base = process.env.FACEBOOK_GRAPH_URL?.trim() || `https://graph.facebook.com/${VERSION}`;
  let res;
  try {
    res = await fetch(`${base}${path}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new FacebookAuthError("failed", "Facebook didn't answer");
  }
  const data = await res.json().catch(() => null);
  // Meta's code only: never the address, which carries the secret.
  if (!res.ok || !data || data.error) {
    throw new FacebookAuthError("failed", `Facebook refused ${path}: ${data?.error?.code ?? res.status}`);
  }
  return data;
}

function sameState(a, b) {
  const [x, y] = [Buffer.from(String(a ?? "")), Buffer.from(String(b ?? ""))];
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

// Reads Facebook's answer. Returns { identity: { sub, email, name }, from }.
async function finishFacebook(req, res) {
  const [state, from] = String(req.cookies?.[STATE_COOKIE] ?? "").split(".");
  res.clearCookie(STATE_COOKIE, baseOptions);
  if (!sameState(state, req.query.state)) throw new FacebookAuthError("failed", "State didn't match");
  if (req.query.error) throw new FacebookAuthError("cancelled");

  const { access_token: token } = await graph("/oauth/access_token", {
    client_id: appId(),
    client_secret: appSecret(),
    redirect_uri: redirectUri(),
    code: String(req.query.code ?? ""),
  });
  const me = await graph("/me", {
    fields: "id,name,email",
    access_token: token,
    appsecret_proof: createHmac("sha256", appSecret()).update(String(token)).digest("hex"),
  });
  if (!me.id) throw new FacebookAuthError("failed", "Facebook sent no id");
  // They have none, haven't confirmed it, or said no to sharing it.
  if (!me.email) throw new FacebookAuthError("no_email");
  return {
    identity: { sub: String(me.id), email: String(me.email).trim(), name: String(me.name ?? "").trim() },
    from: safeFrom(Buffer.from(from ?? "", "base64url").toString()),
  };
}

// Somebody new: nothing is created until they've claimed a business, so who
// Facebook said they are waits in a signed cookie that the claim form uses
// (POST /businesses/claim, facebook: true).
function holdSignup(res, identity) {
  const ticket = jwt.sign(identity, process.env.JWT_SECRET, { audience: SIGNUP_COOKIE, expiresIn: SIGNUP_TTL_MS / 1000 });
  res.cookie(SIGNUP_COOKIE, ticket, { ...baseOptions, maxAge: SIGNUP_TTL_MS });
}

function heldSignup(req) {
  try {
    const { sub, email, name } = jwt.verify(req.cookies?.[SIGNUP_COOKIE] ?? "", process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      audience: SIGNUP_COOKIE,
    });
    return { sub, email, name };
  } catch {
    return null;
  }
}

const dropSignup = (res) => res.clearCookie(SIGNUP_COOKIE, baseOptions);

export { facebookOn, startFacebook, finishFacebook, holdSignup, heldSignup, dropSignup, FacebookAuthError };
