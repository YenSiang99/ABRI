import { prisma } from "../prisma.js";
import { hashPassword, verifyPassword } from "./password.js";

// The one place a password is checked. After FREE_TRIES wrong ones in a row
// the account stops accepting passwords for a while: 1 minute, then 2, 4, 8…
// up to an hour. Counted on the account, not the address it comes from,
// because guesses at one person's password arrive from many addresses.
//
// Google, Facebook and "Forgot password" still work while it is paused, so
// somebody guessing at your account can't keep you out of it.
const FREE_TRIES = 5;
const MAX_PAUSE_MINUTES = 60;

// One sentence for every failure: wrong password, no such account, paused.
// Telling them apart would confirm which emails are registered, so the pause
// is mentioned every time instead.
const LOGIN_ERROR = "Incorrect email or password. After 5 wrong tries, sign-in pauses for a few minutes.";

// Compared against when the email has no account, so that answer takes as
// long as a wrong password does.
const decoyHash = hashPassword("no-such-account");

// The account, or null.
async function checkPassword(email, password) {
  const account = await prisma.account.findUnique({ where: { email: String(email) } });
  const right = await verifyPassword(String(password), account?.passwordHash ?? (await decoyHash));
  if (!account) return null;
  // Guesses during the pause don't count, or a script could hold it forever.
  if (account.lockedUntil && account.lockedUntil > new Date()) return null;
  if (right) {
    if (account.failedLogins) {
      await prisma.account.update({ where: { id: account.id }, data: { failedLogins: 0, lockedUntil: null } });
    }
    return account;
  }
  const { failedLogins } = await prisma.account.update({
    where: { id: account.id },
    data: { failedLogins: { increment: 1 } },
    select: { failedLogins: true },
  });
  if (failedLogins >= FREE_TRIES) {
    const minutes = Math.min(2 ** (failedLogins - FREE_TRIES), MAX_PAUSE_MINUTES);
    await prisma.account.update({
      where: { id: account.id },
      data: { lockedUntil: new Date(Date.now() + minutes * 60_000) },
    });
  }
  return null;
}

export { checkPassword, LOGIN_ERROR };
