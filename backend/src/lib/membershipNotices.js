import { prisma } from "../prisma.js";
import { sendVerificationEmail } from "./mailer.js";

// "Your plan is about to end", by email, 30 and 7 days before. Run by the
// hourly membership sweep (lib/membershipExpiry.js).
const DAY = 24 * 60 * 60 * 1000;
const NOTICE_DAYS = [7, 30];
const TIER_NAME = { plus: "Plus", pro: "Pro", enterprise: "Enterprise" };

function noticeEmail(business, days) {
  const founding = business.membershipTierGrant === "founding";
  const plan = `${founding ? "Founding " : ""}${TIER_NAME[business.membershipTier] ?? business.membershipTier}`;
  const date = business.membershipTierExpiresAt.toLocaleDateString("en-MY", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kuala_Lumpur",
  });
  const after = `After that ${business.name} moves to Free. Your profile, connections, endorsements and past work stay.`;
  return {
    subject: `Your ABRI ${plan} plan ends on ${date}`,
    heading: days === 7 ? `Your ${plan} plan ends this week` : `Your ${plan} plan ends on ${date}`,
    // Founding members see no upgrade buttons, so they aren't sent to one.
    message: founding
      ? `Your free ${plan} plan runs until ${date}. ${after} You also keep your Founding badge. If you'd like to stay on a paid plan, reply to this email and we'll set up your founding discount.`
      : `Your ${plan} plan runs until ${date}. ${after} To keep ${TIER_NAME[business.membershipTier]}, ask for a renewal on your plan page.`,
    link: `${process.env.FRONTEND_URL}/app/settings/plan`,
    buttonLabel: "See your plan",
  };
}

async function sendExpiryNotices(now = new Date()) {
  const businesses = await prisma.business.findMany({
    where: {
      membershipTier: { not: "free" },
      membershipTierExpiresAt: { gt: now, lte: new Date(now.getTime() + Math.max(...NOTICE_DAYS) * DAY) },
    },
    include: { accounts: { where: { claimStatus: "approved", emailVerified: true }, select: { email: true } } },
  });
  let sent = 0;
  for (const business of businesses) {
    const expiresAt = business.membershipTierExpiresAt;
    // The nearest one that applies, so a plan with five days left gets the
    // 7-day email and not both.
    const days = NOTICE_DAYS.find((d) => expiresAt.getTime() - now.getTime() <= d * DAY);
    if (!business.accounts.length) continue;
    // Recorded before sending: the row is what stops the next sweep, and one
    // missed email is better than one every hour. Keyed on the date, so a
    // plan that is extended gets its own two emails later.
    const { count } = await prisma.membershipNotice.createMany({
      data: [{ businessId: business.id, expiresAt, days }],
      skipDuplicates: true,
    });
    if (!count) continue;
    for (const { email } of business.accounts) await sendVerificationEmail({ to: email, ...noticeEmail(business, days) });
    sent += 1;
  }
  return sent;
}

export { sendExpiryNotices, noticeEmail };
