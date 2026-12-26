import express, { Router } from "express";
import { randomUUID } from "node:crypto";

import { prisma } from "../prisma.js";
import { hashPassword } from "../lib/password.js";
import { checkPassword, LOGIN_ERROR } from "../lib/loginGuard.js";
import { beginEnrolment, passMfa } from "../lib/mfa.js";
import { SESSION_COOKIE, clearSessionCookie } from "../lib/cookies.js";
import { serializeAccount } from "../lib/serialize.js";
import { loadAccountView } from "../lib/accountView.js";
import { deviceName, sessionView, startSession } from "../lib/session.js";
import { sha256 } from "../lib/secrets.js";
import { requireAuth, requireSession } from "../middleware/auth.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendVerificationEmail, devOnlyToken } from "../lib/mailer.js";
import { findOrCreateClaimTarget, approveClaimAndRejectRivals } from "../lib/businessClaim.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { CLAIM_TOKEN_TTL_MS } from "../lib/tokens.js";
import { documentStoreReady, putObject } from "../lib/documentStore.js";
import { inspectImage, LOGO_CONTENT_TYPES } from "../lib/logoImage.js";
import { sendStoredImage } from "../lib/imageResponse.js";
import { ACCOUNT_IMAGES, ACCOUNT_IMAGE_KINDS, dropAccountImages } from "../lib/accountPhoto.js";
import { googleClientId, verifyGoogleCredential, GoogleAuthError } from "../lib/googleAuth.js";
import { auditAccount, auditMember, diff } from "../lib/audit.js";
import { linkProvider } from "../lib/linkProvider.js";
import {
  facebookOn,
  startFacebook,
  finishFacebook,
  holdSignup,
  heldSignup,
  FacebookAuthError,
} from "../lib/facebookAuth.js";

const router = Router();

const EMAIL_RE = /^\S+@\S+\.\S+$/;

// A bare self-serve signup — not a business claim — so there's no admin or
// domain-match check to wait on, just email ownership. Not expected to be
// clicked in one sitting the way the claim link is, so it gets a longer
// window (24h — see MANUAL_APPROVAL_TOKEN_TTL_MS in routes/admin.js for the
// claim-side equivalent).
const REGISTER_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

// A reset link is as good as the password, so it closes quickly.
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

// The shortest gap between two emails to the same address from the resend
// and reset routes. Checked against the newest token's createdAt rather than
// held in memory, so it holds per address and survives a deploy.
const RESEND_COOLDOWN_MS = 60 * 1000;
const COOLDOWN_ERROR = "We just sent one. Wait a minute before asking again.";

const recentlySent = (newest) => Boolean(newest && Date.now() - newest.createdAt.getTime() < RESEND_COOLDOWN_MS);

// A fresh "confirm your account" link for an account that exists but never
// confirmed. Older unused links for it are cancelled so only the newest one
// in the inbox works.
async function sendAccountConfirmation(account) {
  await prisma.emailVerificationToken.deleteMany({ where: { accountId: account.id, consumed: false } });
  const tokenRecord = await prisma.emailVerificationToken.create({
    data: {
      email: account.email,
      accountId: account.id,
      expiresAt: new Date(Date.now() + REGISTER_TOKEN_TTL_MS),
    },
  });
  await sendVerificationEmail({
    to: account.email,
    subject: "Confirm your ABRI account",
    heading: "Confirm your account",
    message: "Click below to verify your email and log in.",
    link: `${process.env.FRONTEND_URL}/verify-claim/${tokenRecord.token}`,
  });
  return tokenRecord;
}

// Scope note: this only creates an Account. It does NOT yet create/claim a
// Business or gate login behind admin approval the way the frontend's
// claimOrRegister does — that whole state machine (claim → pending →
// approved → SSM-verified) is the next piece of work, built on top of this.
router.post("/register", asyncHandler(async (req, res) => {
  const { email, password, name, phone, role } = req.body ?? {};

  if (!email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: "Enter a valid email." });
  }
  if (!password || password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }
  if (!name?.trim() || !phone?.trim() || !role?.trim()) {
    return res.status(400).json({ error: "Name, phone, and role are required." });
  }

  const existing = await prisma.account.findUnique({ where: { email } });
  if (existing) {
    return res.status(409).json({ error: "An account with this email already exists." });
  }

  const passwordHash = await hashPassword(password);
  const account = await prisma.account.create({
    data: { email, phone, name, role, passwordHash },
  });

  // Not logged in yet — login is gated on emailVerified (see /login below),
  // so this mints the same kind of confirmation token as the claim paths,
  // and is also returned directly below (handy for local dev when
  // no mail is set up — see lib/mailer.js devOnlyToken).
  const tokenRecord = await sendAccountConfirmation(account);

  res
    .status(201)
    .json({ requiresEmailVerification: true, account: serializeAccount(account), token: devOnlyToken(tokenRecord.token) });
}));

router.post("/login", asyncHandler(async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  const account = await checkPassword(email, password);
  if (!account) return res.status(401).json({ error: LOGIN_ERROR });
  // Safe to be specific here — they've already proven they own the
  // password, so this can't be used to probe which emails are registered.
  if (!account.emailVerified) {
    return res.status(403).json({ error: "Please verify your email before logging in.", requiresEmailVerification: true });
  }

  res.json(await startSession(req, res, account.id, "password"));
}));

// "Continue with Google" (lib/googleAuth.js). The page asks for the client
// ID first: null means the feature is off and no button is drawn.
router.get("/google/config", (req, res) => {
  res.json({ clientId: googleClientId() });
});

// The page sends the ID token Google gave it. Google has just shown that
// this person owns the email, the same proof our confirmation link gives, so:
//  - an account already linked to this Google account signs in;
//  - an account with the same email (a password account) is linked to it
//    and signs in, its email counts as confirmed, and a claim waiting on that
//    confirmation is approved, as POST /verify-claim does;
//  - no account: nothing is created here. The answer says so, and the page
//    takes them to sign-up with the token, where the claim form makes the
//    account (POST /businesses/claim, googleCredential).
router.post(
  "/google",
  rateLimit({ windowMs: 10 * 60 * 1000, max: 30, message: "Too many sign-in attempts. Wait a few minutes and try again." }),
  asyncHandler(async (req, res) => {
    let google;
    try {
      google = await verifyGoogleCredential(req.body?.credential);
    } catch (err) {
      if (err instanceof GoogleAuthError) return res.status(err.status).json({ error: err.message });
      throw err;
    }

    const account = await linkProvider("google", google);
    if (!account) {
      return res.json({ needsSignup: true, email: google.email, name: google.name });
    }
    res.json(await startSession(req, res, account.id, "google"));
  }),
);

// "Continue with Facebook" (lib/facebookAuth.js). The browser itself visits
// /start and /callback, so both answer with a redirect, never JSON. What
// happens to the person is the same as for Google above.
router.get("/facebook/config", (req, res) => {
  res.json({ enabled: facebookOn() });
});

const facebookLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  message: "Too many sign-in attempts. Wait a few minutes and try again.",
});

router.get("/facebook/start", facebookLimit, (req, res) => {
  if (!facebookOn()) return res.status(503).json({ error: "Facebook sign-in isn't set up yet." });
  res.redirect(startFacebook(res, req.query.from));
});

router.get(
  "/facebook/callback",
  facebookLimit,
  asyncHandler(async (req, res) => {
    if (!facebookOn()) return res.status(503).json({ error: "Facebook sign-in isn't set up yet." });
    const site = process.env.FRONTEND_URL;
    try {
      const { identity, from } = await finishFacebook(req, res);
      const account = await linkProvider("facebook", identity);
      if (account) {
        await startSession(req, res, account.id, "facebook");
        return res.redirect(`${site}${from.startsWith("/app") ? from : "/app"}`);
      }
      // New here: on to the claim form, keeping whatever brought them (the
      // business or card on the /register address).
      holdSignup(res, identity);
      const signup = new URL(from.startsWith("/register") ? from : "/register", site);
      signup.searchParams.set("facebook", "1");
      return res.redirect(signup.href);
    } catch (err) {
      const word = err instanceof FacebookAuthError ? err.word : err.status === 409 ? "linked" : "failed";
      if (word === "failed") console.error("[facebook]", err.message);
      return res.redirect(`${site}/login?error=facebook_${word}`);
    }
  }),
);

// Who the sign-up form is for, after /callback sent them there.
router.get("/facebook/pending", (req, res) => {
  const held = heldSignup(req);
  res.json({ email: held?.email ?? null, name: held?.name ?? null });
});

// "Send a new confirmation link", from two places a person gets stuck:
//  - { email, password }: the login screen, after "please verify". The
//    password is checked first, so this can't be used to flood a stranger's
//    inbox or to find out which emails are registered.
//  - { token }: the page an old link lands on. Having the link proves the
//    inbox, so the new one goes to the same address with nothing to type.
//    An auto-approve claim link (claimPayload) is re-sent as the same claim;
//    nothing was created for it yet, so it only ever needed a new expiry.
router.post("/resend-verification", asyncHandler(async (req, res) => {
  const { email, password, token } = req.body ?? {};

  let account;
  if (token) {
    const record = await prisma.emailVerificationToken.findUnique({ where: { token: String(token) } });
    if (!record) return res.status(404).json({ error: "This verification link is invalid." });
    if (record.consumed) {
      return res.status(400).json({ error: "This link has already been used. Log in instead." });
    }

    if (record.claimPayload) {
      if (await prisma.account.findUnique({ where: { email: record.email } })) {
        return res.status(409).json({ error: "An account with this email already exists. Log in instead." });
      }
      const newest = await prisma.emailVerificationToken.findFirst({
        where: { email: record.email }, orderBy: { createdAt: "desc" },
      });
      if (recentlySent(newest)) return res.status(429).json({ error: COOLDOWN_ERROR });

      await prisma.emailVerificationToken.deleteMany({
        // Claim links are the ones with no account behind them yet.
        where: { email: record.email, consumed: false, accountId: null },
      });
      const fresh = await prisma.emailVerificationToken.create({
        data: {
          email: record.email,
          businessId: record.businessId,
          claimPayload: record.claimPayload,
          expiresAt: new Date(Date.now() + CLAIM_TOKEN_TTL_MS),
        },
      });
      const businessName = record.claimPayload.businessName ?? "your business";
      await sendVerificationEmail({
        to: record.email,
        subject: `Confirm your claim on ${businessName}`,
        heading: "Confirm your claim",
        message: `Here is a new link for your claim on ${businessName}. Click below to verify your email and log in.`,
        link: `${process.env.FRONTEND_URL}/verify-claim/${fresh.token}`,
      });
      return res.json({ ok: true, token: devOnlyToken(fresh.token) });
    }

    account = await prisma.account.findUnique({ where: { id: record.accountId } });
    if (!account) return res.status(404).json({ error: "Account not found." });
  } else {
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    // The same check and the same answer as /login: a second door with its
    // own rules would be the one people guess at.
    account = await checkPassword(email, password);
    if (!account) return res.status(401).json({ error: LOGIN_ERROR });
  }

  if (account.emailVerified) {
    return res.status(400).json({ error: "Your email is already confirmed. Log in instead." });
  }
  const newest = await prisma.emailVerificationToken.findFirst({
    where: { email: account.email }, orderBy: { createdAt: "desc" },
  });
  if (recentlySent(newest)) return res.status(429).json({ error: COOLDOWN_ERROR });

  const tokenRecord = await sendAccountConfirmation(account);
  res.json({ ok: true, token: devOnlyToken(tokenRecord.token) });
}));

// The same answer whether or not the email has an account, so this can't be
// used to find out who is registered. The per-IP limit is for someone
// trying many addresses; the per-account cooldown is for one inbox.
router.post(
  "/forgot-password",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "Too many reset requests. Wait a few minutes and try again.",
  }),
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email ?? "").trim();
    if (!email || !EMAIL_RE.test(email)) {
      return res.status(400).json({ error: "Enter a valid email." });
    }
    const sent = { ok: true, message: "If an account exists for that email, we've sent a link to reset your password." };

    const account = await prisma.account.findUnique({ where: { email } });
    if (!account) return res.json(sent);
    const newest = await prisma.passwordResetToken.findFirst({
      where: { accountId: account.id }, orderBy: { createdAt: "desc" },
    });
    if (recentlySent(newest)) return res.json(sent);

    await prisma.passwordResetToken.deleteMany({ where: { accountId: account.id, consumed: false } });
    const record = await prisma.passwordResetToken.create({
      data: { accountId: account.id, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
    });
    await sendVerificationEmail({
      to: account.email,
      subject: "Reset your ABRI password",
      heading: "Reset your password",
      message: "Click below to choose a new password. The link works for one hour. If you didn't ask for this, you can ignore this email.",
      link: `${process.env.FRONTEND_URL}/reset-password/${record.token}`,
    });
    res.json({ ...sent, token: devOnlyToken(record.token) });
  }),
);

// Opening the link proves the inbox, so this also confirms the email: an
// account that never clicked its confirmation link is unstuck by a reset.
router.post("/reset-password/:token", asyncHandler(async (req, res) => {
  const record = await prisma.passwordResetToken.findUnique({ where: { token: req.params.token } });
  if (!record) return res.status(404).json({ error: "This reset link is invalid." });
  if (record.consumed || record.expiresAt < new Date()) {
    return res.status(400).json({ error: "This reset link has expired or was already used.", expired: true });
  }
  const { password } = req.body ?? {};
  if (!password || password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }

  // Every other session ends: somebody resetting because their password got
  // out needs whoever has it to be signed out too.
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const account = await tx.account.update({
      where: { id: record.accountId },
      data: { passwordHash, emailVerified: true, failedLogins: 0, lockedUntil: null },
    });
    await tx.session.deleteMany({ where: { accountId: record.accountId } });
    await tx.passwordResetToken.updateMany({ where: { accountId: record.accountId }, data: { consumed: true } });
    await auditAccount(tx, account, "account.password_reset");
  });
  res.json(await startSession(req, res, record.accountId, "email-link"));
}));

router.post("/logout", asyncHandler(async (req, res) => {
  const token = req.cookies[SESSION_COOKIE];
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  clearSessionCookie(res);
  res.json({ ok: true });
}));

router.get("/me", requireSession, asyncHandler(async (req, res) => {
  res.json(await sessionView(req.account, req.session));
}));

// The authenticator step of an admin's sign-in (lib/mfa.js). Members have no
// second step yet, so these answer 403 for them.
const adminOnly = (req, res, next) =>
  req.account.isAdmin ? next() : res.status(403).json({ error: "Admin access required." });

router.post("/mfa/setup", requireSession, adminOnly, asyncHandler(async (req, res) => {
  res.json(await beginEnrolment(req.account));
}));

router.post("/mfa", requireSession, adminOnly, asyncHandler(async (req, res) => {
  const { session, ...result } = await passMfa(req.account, req.session, req.body?.code);
  res.json({ ...(await sessionView(req.account, session)), ...result });
}));

// "Where you're signed in" in Settings.
router.get("/sessions", requireAuth, asyncHandler(async (req, res) => {
  const sessions = await prisma.session.findMany({
    where: { accountId: req.account.id, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
  });
  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      current: s.id === req.session.id,
      device: deviceName(s.userAgent),
      method: s.method,
      ip: s.ip,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
    })),
  });
}));

// Ends some of the account's own sessions; how many there were.
const signOutDevices = (req, which) =>
  prisma.$transaction(async (tx) => {
    const { count } = await tx.session.deleteMany({ where: { AND: [{ accountId: req.account.id }, which] } });
    if (count) await auditAccount(tx, req.account, "account.devices_signed_out", { devices: [null, count] });
    return count;
  });

// Before /sessions/:id, or "others" would be read as an id.
router.delete("/sessions/others", requireAuth, asyncHandler(async (req, res) => {
  const count = await signOutDevices(req, { id: { not: req.session.id } });
  res.json({ signedOut: count });
}));

router.delete("/sessions/:id", requireAuth, asyncHandler(async (req, res) => {
  const count = await signOutDevices(req, { id: req.params.id });
  if (!count) return res.status(404).json({ error: "That device is already signed out." });
  res.json({ ok: true });
}));

// The member's own name and job title: the person on their ABRI card
// (lib/cards.js cardHolder). Both were set once at sign-up and had no way to
// change after. Only these two: email and phone are the login identity and
// change through their own flows, not a profile edit. PATCH semantics: a key
// left out is left alone; neither may be blanked, since a card needs a name.
const ACCOUNT_MAX = { name: 80, role: 80 };
router.patch("/me", requireAuth, asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const unknown = Object.keys(body).filter((k) => !(k in ACCOUNT_MAX));
  if (unknown.length) {
    return res.status(400).json({ error: `Only your name and job title can be changed here (not ${unknown.join(", ")}).` });
  }
  const data = {};
  for (const [key, label] of [["name", "Name"], ["role", "Job title"]]) {
    if (!(key in body)) continue;
    const value = typeof body[key] === "string" ? body[key].trim().replace(/\s+/g, " ") : "";
    if (!value) return res.status(400).json({ error: `${label} can't be empty.` });
    if (value.length > ACCOUNT_MAX[key]) {
      return res.status(400).json({ error: `${label} is too long (max ${ACCOUNT_MAX[key]}).` });
    }
    data[key] = value;
  }
  const changes = diff(req.account, { ...req.account, ...data }, Object.keys(data));
  if (changes) {
    await prisma.$transaction(async (tx) => {
      await tx.account.update({ where: { id: req.account.id }, data });
      await auditAccount(tx, req.account, "account.edited", changes);
    });
  }
  res.json(await loadAccountView(req.account.id));
}));

// The member's own photo and card banner (lib/accountPhoto.js): the same
// three routes for each, /auth/me/photo and /auth/me/banner.
const IMAGE_TYPES = new Set(["jpg", "png", "webp"]);

for (const kind of ACCOUNT_IMAGE_KINDS) {
  const { keyField, atField, folder, minW, minH, maxBytes } = ACCOUNT_IMAGES[kind];

  router.get(`/me/${kind}`, requireAuth, asyncHandler(async (req, res) => {
    await sendStoredImage(res, req.account[keyField], "private, max-age=86400");
  }));

  router.post(
    `/me/${kind}`,
    requireAuth,
    rateLimit({ windowMs: 10 * 60 * 1000, max: 20, message: "Too many uploads. Wait a few minutes and try again." }),
    express.raw({ type: () => true, limit: maxBytes }),
    asyncHandler(async (req, res) => {
      if (!documentStoreReady()) {
        return res.status(503).json({ error: "Picture upload isn't set up yet. Please try again later." });
      }
      const buf = Buffer.isBuffer(req.body) ? req.body : null;
      const info = buf ? inspectImage(buf) : null;
      if (!info || !IMAGE_TYPES.has(info.ext)) {
        return res.status(400).json({ error: "Upload a JPG, PNG or WebP picture." });
      }
      if (info.w < minW || info.h < minH) {
        return res.status(400).json({ error: `That picture is too small. Use one at least ${minW}×${minH} pixels.` });
      }
      const key = `${folder}/${req.account.id}/${randomUUID()}.${info.ext}`;
      await putObject(key, buf, LOGO_CONTENT_TYPES[info.ext]);
      await prisma.account.update({ where: { id: req.account.id }, data: { [keyField]: key, [atField]: new Date() } });
      await dropAccountImages(req.account, [kind]);
      res.json(await loadAccountView(req.account.id));
    }),
  );

  router.delete(`/me/${kind}`, requireAuth, asyncHandler(async (req, res) => {
    await prisma.account.update({ where: { id: req.account.id }, data: { [keyField]: null, [atField]: null } });
    await dropAccountImages(req.account, [kind]);
    res.json(await loadAccountView(req.account.id));
  }));
}

// Consumes a confirmation link (see EmailVerificationToken in schema.prisma
// for the two shapes):
//  - accountId set: every link minted today. The account exists; this
//    confirms the email and logs in, and approves its pending claim.
//  - claimPayload set: the old domain/listing-email links, minted before a
//    matching claim created its account at submit. Nothing exists yet; this
//    creates the account/business, auto-approves and logs in. Kept so links
//    already in inboxes at deploy still work (they live 15 minutes, and
//    resend-verification can renew one); safe to remove after that.
router.post("/verify-claim/:token", asyncHandler(async (req, res) => {
  const record = await prisma.emailVerificationToken.findUnique({
    where: { token: req.params.token },
  });
  if (!record) {
    return res.status(404).json({ error: "This verification link is invalid." });
  }
  if (record.consumed) {
    return res.status(400).json({ error: "This verification link has already been used." });
  }
  if (record.expiresAt < new Date()) {
    return res.status(400).json({ error: "This verification link has expired.", expired: true });
  }

  await prisma.emailVerificationToken.update({
    where: { token: record.token },
    data: { consumed: true },
  });

  if (record.claimPayload) {
    const {
      businessId,
      businessName,
      category,
      location,
      ssm,
      repName,
      repEmail,
      repPhone,
      repRole,
      passwordHash,
      // Tokens minted before email-match existed carry none: domain-match.
      verificationMethod = "domain-auto",
    } = record.claimPayload;

    const targetBusiness = await findOrCreateClaimTarget({ businessId, businessName, category, location, ssm });

    const pendingAccount = await prisma.account.create({
      data: {
        email: repEmail,
        phone: repPhone,
        name: repName,
        role: repRole,
        passwordHash,
        businessId: targetBusiness.id,
        claimStatus: "pending",
        claimSsm: ssm ? String(ssm).trim() : null,
        emailVerified: true,
        phoneVerified: false,
      },
    });

    await auditMember(prisma, pendingAccount, targetBusiness, "claim.submitted", {
      account: pendingAccount,
      changes: { ssm: [null, pendingAccount.claimSsm] },
    });

    // Confirming the email is all a claim needs (since 11 Dec 2026).
    const { account } = await approveClaimAndRejectRivals({
      accountId: pendingAccount.id,
      businessId: targetBusiness.id,
      verificationMethod,
    });

    // A connectTargetId in an old payload is NOT queued. It is a typed
    // business id, not a card token, and a queued tap connects without an
    // approval step (see the Card model). These links predate cards and
    // expire within a day, so the hint is simply dropped.

    return res.json(await startSession(req, res, account.id, "email-link"));
  }

  const account = await prisma.account.findUnique({ where: { id: record.accountId } });
  if (!account) {
    return res.status(404).json({ error: "Account not found." });
  }

  const verified = await prisma.account.update({
    where: { id: account.id },
    data: { emailVerified: true },
  });

  // Confirming the email approves a pending claim (since 11 Dec 2026; it used
  // to need the email to match the listing). A claim that lost to a rival in
  // the meantime is no longer pending, so it is left alone.
  if (verified.claimStatus === "pending" && verified.businessId) {
    await approveClaimAndRejectRivals({
      accountId: verified.id,
      businessId: verified.businessId,
      verificationMethod:
        { domain: "domain-auto", "listing-email": "email-match" }[verified.claimMatch] ?? "email-confirmed",
    });
  }

  res.json(await startSession(req, res, verified.id, "email-link"));
}));

export { router as authRouter };
