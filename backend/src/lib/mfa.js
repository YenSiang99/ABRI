import { randomInt } from "node:crypto";

import { prisma } from "../prisma.js";
import { audit } from "./audit.js";
import { open, seal, sha256 } from "./secrets.js";
import { newTotpSecret, totpUri, verifyTotp } from "./totp.js";

// The second step of an admin's sign-in: a code from an authenticator app.
// Required for every admin on every way in, which is enforced by
// middleware/auth.js (a session without mfaAt is nobody). This file is only
// how a session earns its mfaAt.
const PURPOSE = "admin-totp";
const TRIES = 5;
const PAUSE_MS = 15 * 60 * 1000;
const RECOVERY_CODES = 8;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

// First sign-in: the secret for the QR code. The same one is shown until a
// code from it checks out, so reloading the page doesn't orphan the entry
// they just scanned. Once enrolled it is never shown again.
async function beginEnrolment(account) {
  if (account.mfaEnabledAt) fail(400, "Your authenticator app is already set up.");
  let secret;
  if (account.mfaSecret) {
    secret = open(PURPOSE, account.id, account.mfaSecret);
  } else {
    secret = newTotpSecret();
    const { count } = await prisma.account.updateMany({
      where: { id: account.id, mfaSecret: null },
      data: { mfaSecret: seal(PURPOSE, account.id, secret) },
    });
    // Two tabs asked at once; show the one that was stored.
    if (!count) {
      return beginEnrolment(await prisma.account.findUniqueOrThrow({ where: { id: account.id } }));
    }
  }
  return { secret, uri: totpUri(secret, account.email) };
}

// No 0/O or 1/I/L, since these get written on paper.
const RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newRecoveryCode() {
  const pick = () => Array.from({ length: 5 }, () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]).join("");
  return `${pick()}-${pick()}`;
}
const recoveryHash = (code) => sha256(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));

// Checks what they typed and marks the session as passed. Returns the
// recovery codes when this was the enrolment (the only time they are shown),
// and how many are left when one was spent.
async function passMfa(account, session, input) {
  const code = String(input ?? "").replace(/\s/g, "");
  if (!account.mfaSecret) fail(400, "Scan the QR code first.");
  if (account.mfaLockedUntil && account.mfaLockedUntil > new Date()) {
    fail(429, "Too many wrong codes. Wait 15 minutes and try again.");
  }

  const passed = { mfaFailures: 0, mfaLockedUntil: null };
  let result = null;
  const step = verifyTotp(open(PURPOSE, account.id, account.mfaSecret), code, account.mfaLastStep);
  if (step !== null) {
    const recoveryCodes = account.mfaEnabledAt ? null : Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    // Conditional on the last step, so one code can't pass two requests.
    const { count } = await prisma.account.updateMany({
      where: { id: account.id, mfaSecret: account.mfaSecret, mfaLastStep: account.mfaLastStep },
      data: {
        ...passed,
        mfaLastStep: step,
        ...(recoveryCodes ? { mfaEnabledAt: new Date(), mfaRecoveryHashes: recoveryCodes.map(recoveryHash) } : {}),
      },
    });
    if (count) {
      result = recoveryCodes ? { recoveryCodes } : {};
      if (recoveryCodes) await audit(prisma, { actor: account, action: "admin.mfa_enabled", account });
    }
  } else if (account.mfaEnabledAt && account.mfaRecoveryHashes.includes(recoveryHash(code))) {
    const left = account.mfaRecoveryHashes.filter((h) => h !== recoveryHash(code));
    const { count } = await prisma.account.updateMany({
      where: { id: account.id, mfaRecoveryHashes: { equals: account.mfaRecoveryHashes } },
      data: { ...passed, mfaRecoveryHashes: left },
    });
    if (count) result = { recoveryCodesLeft: left.length };
  }

  if (!result) {
    const { mfaFailures } = await prisma.account.update({
      where: { id: account.id },
      data: { mfaFailures: { increment: 1 } },
      select: { mfaFailures: true },
    });
    if (mfaFailures >= TRIES) {
      await prisma.account.update({
        where: { id: account.id },
        data: { mfaFailures: 0, mfaLockedUntil: new Date(Date.now() + PAUSE_MS) },
      });
    }
    fail(400, "That code didn't work. Codes change every 30 seconds, so try the newest one.");
  }

  const mfaAt = new Date();
  await prisma.session.update({ where: { id: session.id }, data: { mfaAt } });
  return { ...result, session: { ...session, mfaAt } };
}

export { beginEnrolment, passMfa };
