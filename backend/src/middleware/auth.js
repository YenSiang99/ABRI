import { findSession, needsMfa } from "../lib/session.js";
import { asyncHandler } from "../lib/asyncHandler.js";

// The half both middlewares below share: resolve the session cookie to an
// Account row, or null. Never throws and never responds — every way a session
// can fail (lib/session.js findSession) collapses to null here, so the caller
// is the one that decides whether that's a 401 or simply "nobody is logged in".
//
// AN ADMIN WHO STILL OWES THEIR AUTHENTICATOR CODE IS NOBODY. Decided here
// rather than in requireAdmin, so a stolen admin password opens nothing at
// all: not the admin routes, and not the member ones either. The only routes
// that see such a session are the ones that finish it (requireSession below).
//
// A CLAIM THAT ISN'T APPROVED OWNS NOTHING. A pending claimant can log in
// (they confirm their own email and wait for the admin with the app open),
// and their Account row carries the businessId they are claiming. Nearly
// every route reads req.account.businessId as "the business I act as", and
// only PATCH /businesses/me and POST /businesses/me/ssm ever checked
// claimStatus. So the business is hidden HERE, once, rather than in fifty
// handlers: until claimStatus is "approved", req.account.businessId is null
// and every route treats them exactly like an account with no business.
// The claim itself is still readable as claimBusinessId, which only
// routes about the claim (lib/accountView.js, POST /businesses/me/claim)
// should touch.
async function accountFromSession(req) {
  const found = await findSession(req);
  if (!found || needsMfa(found.account, found.session)) return null;
  req.session = found.session;
  const { account } = found;
  if (account.claimStatus === "approved") return account;
  return { ...account, businessId: null, claimBusinessId: account.businessId };
}

// For the few routes that work on the session itself and must also accept an
// admin who hasn't entered their code yet: GET /auth/me and /auth/mfa.
const requireSession = asyncHandler(async (req, res, next) => {
  const found = await findSession(req);
  if (!found) return res.status(401).json({ error: "Not authenticated." });
  Object.assign(req, found);
  next();
});

// Loads the account for the session cookie onto req.account. 401s if there's
// no valid session — use this on any route that needs a logged-in account.
// For a route that only needs to *know* whether someone's logged in, see
// optionalAuth below.
const requireAuth = asyncHandler(async (req, res, next) => {
  const account = await accountFromSession(req);
  if (!account) {
    return res.status(401).json({ error: "Not authenticated." });
  }

  req.account = account;
  next();
});

// The non-401ing variant, for routes that are PUBLIC but behave differently
// once they know who's asking. Today that's GET /businesses/:id, which
// withholds a paying member's contact details from anonymous visitors as an
// anti-scraping measure — see lib/contactVisibility.js.
//
// Sets req.account to null rather than leaving it undefined, so a handler can
// tell "optionalAuth ran and nobody is logged in" apart from "the middleware
// isn't mounted on this route".
//
// The footgun this creates is real and worth naming: under requireAuth,
// req.account is guaranteed truthy, and handlers in routes/businesses.js
// reach straight into req.account.businessId. Anything running under THIS
// middleware must use req.account?.something instead. That is the reason the
// contact rule is a function taking (business, viewer) rather than an inline
// check reading req.account at the call site — one place to get it right.
//
// An expired cookie on a public page has to render the page, not error, so
// there is deliberately no failure branch here at all.
const optionalAuth = asyncHandler(async (req, res, next) => {
  req.account = await accountFromSession(req);
  next();
});

export { requireAuth, optionalAuth, requireSession };
