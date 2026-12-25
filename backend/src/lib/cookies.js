const SESSION_COOKIE = "abri_session";

// The frontend proxies /api/* to this backend (nginx on the EC2 host), so the
// browser only ever talks to one origin — the backend is never a cross-site
// request from the browser's point of view, in prod or locally. That means
// Lax is always correct (and gives us real CSRF protection, unlike None).
// Secure still needs to track environment: prod is HTTPS-only, but a Secure
// cookie won't be stored over plain local http.
const isProduction = process.env.NODE_ENV === "production";
const baseOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: isProduction,
};

function setSessionCookie(res, token, expiresAt) {
  res.cookie(SESSION_COOKIE, token, { ...baseOptions, expires: expiresAt });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, baseOptions);
}

export { SESSION_COOKIE, baseOptions, setSessionCookie, clearSessionCookie };
