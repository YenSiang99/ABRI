import { randomUUID } from "node:crypto";

import { prisma } from "../prisma.js";
import { approveClaimAndRejectRivals } from "./businessClaim.js";
import { auditAccount } from "./audit.js";
import { hashPassword } from "./password.js";

const SUB_FIELD = { google: "googleSub", facebook: "facebookSub" };
const NAME = { google: "Google", facebook: "Facebook" };

// A password nobody knows, for an account that signs in another way.
// "Forgot password" replaces it with a real one.
const unusablePassword = () => hashPassword(`${randomUUID()}${randomUUID()}`);

// Google or Facebook has just shown who this is ({ sub, email }), the same
// proof of an inbox our confirmation link gives. Returns their account:
//  - the one already linked to this Google/Facebook user, or
//  - the one with the same email, now linked, its email counted as confirmed
//    and any claim waiting on that confirmation approved (as POST
//    /auth/verify-claim does), or
//  - null when there is none; nothing is created here.
//
// An account whose email was NEVER confirmed was made by somebody who hadn't
// shown the inbox was theirs, and it may not have been this person: anyone
// can sign up with your address and wait. Whoever that was knows the
// password, so linking replaces it and ends their sessions.
async function linkProvider(provider, { sub, email }) {
  const field = SUB_FIELD[provider];
  const account =
    (await prisma.account.findUnique({ where: { [field]: sub } })) ??
    (await prisma.account.findFirst({ where: { email: { equals: email, mode: "insensitive" } } }));
  if (!account) return null;

  // The email matches but the account is tied to another user there (it
  // changed hands, or was re-created on their side).
  if (account[field] && account[field] !== sub) {
    throw Object.assign(
      new Error(
        `This ABRI account is linked to a different ${NAME[provider]} account. Sign in with that one, or with your email and password.`,
      ),
      { status: 409 },
    );
  }

  const neverConfirmed = !account.emailVerified;
  const passwordHash = neverConfirmed ? await unusablePassword() : null;
  const linked = await prisma.$transaction(async (tx) => {
    const updated = await tx.account.update({
      where: { id: account.id },
      data: {
        [field]: sub,
        emailVerified: true,
        ...(neverConfirmed ? { passwordHash, failedLogins: 0, lockedUntil: null } : {}),
      },
    });
    if (neverConfirmed) await tx.session.deleteMany({ where: { accountId: account.id } });
    if (!account[field]) await auditAccount(tx, account, "account.sign_in_added", { signInMethod: [null, NAME[provider]] });
    return updated;
  });

  if (linked.claimStatus === "pending" && linked.businessId) {
    await approveClaimAndRejectRivals({
      accountId: linked.id,
      businessId: linked.businessId,
      verificationMethod:
        { domain: "domain-auto", "listing-email": "email-match" }[linked.claimMatch] ?? "email-confirmed",
    });
  }
  return linked;
}

export { linkProvider, unusablePassword };
