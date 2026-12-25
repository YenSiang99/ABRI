import { apiFetch, API_URL } from "./client";

// Mirrors backend/src/routes/auth.js.

function login(email, password) {
  return apiFetch("/auth/login", { method: "POST", body: { email, password } });
}

function logout() {
  return apiFetch("/auth/logout", { method: "POST" });
}

function getMe() {
  return apiFetch("/auth/me");
}

// Your own name and job title: the person printed on your ABRI card.
function updateMe(payload) {
  return apiFetch("/auth/me", { method: "PATCH", body: payload });
}

// Your own photo (not the business's logo) and your card's banner: `kind`
// is "photo" or "banner". Raw bytes, like the logo. All return the same
// shape as GET /auth/me.
async function uploadMyImage(kind, blob) {
  let res;
  try {
    res = await fetch(`${API_URL}/auth/me/${kind}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/octet-stream" },
      body: blob,
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "That picture couldn't be uploaded. Please try again.");
  return data;
}

function removeMyImage(kind) {
  return apiFetch(`/auth/me/${kind}`, { method: "DELETE" });
}

// "Continue with Google" (backend/src/lib/googleAuth.js). The client ID is
// null while the feature is off.
function getGoogleConfig() {
  return apiFetch("/auth/google/config");
}

// Signs in with the ID token Google gave the page. Either a session (the
// same shape as login) or { needsSignup, email, name } when no ABRI account
// has that Google account or email yet.
function googleSignIn(credential) {
  return apiFetch("/auth/google", { method: "POST", body: { credential } });
}

// "Continue with Facebook" (backend/src/lib/facebookAuth.js). The start
// address is a page to visit, not a call: Facebook sends the browser back.
function getFacebookConfig() {
  return apiFetch("/auth/facebook/config");
}

function facebookStartUrl(from) {
  return `${API_URL}/auth/facebook/start${from ? `?from=${encodeURIComponent(from)}` : ""}`;
}

// { email, name } of someone sent to sign-up by Facebook, or nulls.
function getFacebookPending() {
  return apiFetch("/auth/facebook/pending");
}

function verifyClaimToken(token) {
  return apiFetch(`/auth/verify-claim/${token}`, { method: "POST" });
}

// body: { email, password } from the login screen, or { token } from an
// old confirmation link.
function resendVerification(body) {
  return apiFetch("/auth/resend-verification", { method: "POST", body });
}

function forgotPassword(email) {
  return apiFetch("/auth/forgot-password", { method: "POST", body: { email } });
}

// Starts a session, like logging in.
function resetPassword(token, password) {
  return apiFetch(`/auth/reset-password/${token}`, { method: "POST", body: { password } });
}

// The authenticator step of an admin's sign-in (backend/src/lib/mfa.js).
// setup: { secret, uri } for the QR code, first time only.
function setupMfa() {
  return apiFetch("/auth/mfa/setup", { method: "POST" });
}

// Answers like login, plus recoveryCodes the first time, or
// recoveryCodesLeft when a recovery code was used.
function submitMfa(code) {
  return apiFetch("/auth/mfa", { method: "POST", body: { code } });
}

// "Where you're signed in".
function fetchSessions() {
  return apiFetch("/auth/sessions").then((d) => d.sessions);
}

function endSession(id) {
  return apiFetch(`/auth/sessions/${id}`, { method: "DELETE" });
}

function endOtherSessions() {
  return apiFetch("/auth/sessions/others", { method: "DELETE" });
}

export { getFacebookConfig, facebookStartUrl, getFacebookPending, setupMfa, submitMfa, fetchSessions, endSession, endOtherSessions, login, logout, getMe, getGoogleConfig, googleSignIn, updateMe, uploadMyImage, removeMyImage, verifyClaimToken, resendVerification, forgotPassword, resetPassword };
