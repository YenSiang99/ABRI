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

export { login, logout, getMe, updateMe, uploadMyImage, removeMyImage, verifyClaimToken, resendVerification, forgotPassword, resetPassword };
