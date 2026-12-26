import { prisma } from "../prisma.js";
import { SESSION_COOKIE, setSessionCookie } from "./cookies.js";
import { loadAccountView } from "./accountView.js";
import { consumeDeferredConnections } from "./connections.js";
import { randomToken, sha256 } from "./secrets.js";

const HOUR = 60 * 60 * 1000;
const MEMBER_SESSION_MS = 7 * 24 * HOUR;
// An admin can change anybody's plan or delete a business, so a forgotten
// browser stops being one within a working day.
const ADMIN_SESSION_MS = 8 * HOUR;
const SEEN_EVERY_MS = 60 * 1000;

const sessionLifetime = (account) => (account.isAdmin ? ADMIN_SESSION_MS : MEMBER_SESSION_MS);

// An admin who has given their password but not their authenticator code.
const needsMfa = (account, session) => account.isAdmin && !session.mfaAt;

// What the browser is told about a session. An admin who still owes a code
// gets their name and email and nothing else.
async function sessionView(account, session) {
  if (needsMfa(account, session)) {
    const { id, name, email, role } = account;
    return {
      account: { id, name, email, role, isAdmin: true, emailVerified: true },
      business: null,
      claim: null,
      mfa: { enrolled: Boolean(account.mfaEnabledAt) },
    };
  }
  return loadAccountView(account.id);
}

// The one way a session starts. Every route that logs someone in goes
// through here, so "what has to happen when a session begins" is answerable
// by reading one function instead of grepping for setSessionCookie.
//
// That matters because of the queued-connection step. Today only the
// manual-review verify branch can be an account's genuine first session —
// login is gated on emailVerified, so a claimant can't reach it first — but
// that's an invariant living two lines away in another file, and if it ever
// changes, a queued connect intent would strand with nothing to report it.
// Running the consume on every session start costs one indexed findMany
// that returns nothing, and consumption is idempotent by construction
// (the rows are deleted), so paying it everywhere buys correctness that
// can't rot.
//
// Awaited, so the client's first GET /connections after this sees the edge.
// Never allowed to throw: a queued connect intent must not be able to fail
// somebody's login. Same rule as pruneActivityEvents in routes/businesses.js
// — housekeeping never fails the request — except logged rather than
// silently swallowed, since a failure here means a connection nobody made.
async function startSession(req, res, accountId, method) {
  await consumeDeferredConnections(accountId).catch((err) => {
    console.error("Failed to consume pending connections", err);
  });

  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
  const token = randomToken();
  const session = await prisma.session.create({
    data: {
      accountId,
      tokenHash: sha256(token),
      method,
      ip: req.ip ?? null,
      userAgent: req.get("user-agent")?.slice(0, 300) ?? null,
      expiresAt: new Date(Date.now() + sessionLifetime(account)),
    },
  });
  await prisma.account.update({ where: { id: accountId }, data: { lastSeenAt: session.createdAt } });
  setSessionCookie(res, token, session.expiresAt);
  return sessionView(account, session);
}

// The session and account behind a request's cookie, or null for every way
// that can fail: no cookie, unknown or signed-out token, expired, account
// deleted. The lifetime is checked against the account as it is now, so
// somebody made an admin doesn't keep a week-long session.
async function findSession(req) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  const row = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { account: true } });
  const now = Date.now();
  if (!row || row.expiresAt.getTime() <= now) return null;
  const { account, ...session } = row;
  if (session.createdAt.getTime() + sessionLifetime(account) <= now) return null;
  if (now - session.lastSeenAt.getTime() > SEEN_EVERY_MS) {
    // updateMany, because either row can be deleted in the meantime.
    prisma
      .$transaction([
        prisma.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date(now), ip: req.ip ?? session.ip } }),
        prisma.account.updateMany({ where: { id: account.id }, data: { lastSeenAt: new Date(now) } }),
      ])
      .catch((err) => console.error("Failed to record session activity", err));
  }
  return { account, session };
}

const BROWSERS = [
  [/Edg/, "Edge"],
  [/OPR|Opera/, "Opera"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];
const SYSTEMS = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "Mac"],
  [/Linux/, "Linux"],
];

// "Chrome on Mac", from the browser's own description of itself.
function deviceName(userAgent) {
  const find = (list) => list.find(([re]) => re.test(userAgent ?? ""))?.[1];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  return browser && system ? `${browser} on ${system}` : (browser ?? system ?? "Unknown device");
}

// Rows for sessions that ran out; findSession already refuses them.
const sweepExpiredSessions = () => prisma.session.deleteMany({ where: { expiresAt: { lte: new Date() } } });

function startSessionSweep() {
  const run = () => sweepExpiredSessions().catch((err) => console.error("[session] sweep failed", err));
  run();
  setInterval(run, HOUR).unref();
}

export { startSession, findSession, sessionView, needsMfa, deviceName, startSessionSweep };
