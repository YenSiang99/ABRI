// For an admin who has lost both their phone and their recovery codes: clears
// their authenticator app and signs them out, so the next login shows a new
// QR code. Check it's really them first; this is the way around the code.
//
// Usage: node scripts/reset-admin-mfa.js someone@example.com
import { prisma } from "../src/prisma.js";
import { audit } from "../src/lib/audit.js";

const email = process.argv[2];
if (!email) {
  console.error("Usage: node scripts/reset-admin-mfa.js <email>");
  process.exit(1);
}

const account = await prisma.account.findUniqueOrThrow({ where: { email } });
await prisma.$transaction([
  prisma.account.update({
    where: { id: account.id },
    data: {
      mfaSecret: null,
      mfaEnabledAt: null,
      mfaLastStep: null,
      mfaRecoveryHashes: [],
      mfaFailures: 0,
      mfaLockedUntil: null,
    },
  }),
  prisma.session.deleteMany({ where: { accountId: account.id } }),
  audit(prisma, { actor: "script", action: "admin.mfa_reset", account }),
]);

console.log(`${account.email} will set up a new authenticator app at their next login.`);
await prisma.$disconnect();
