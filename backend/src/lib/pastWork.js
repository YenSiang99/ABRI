import { prisma } from "../prisma.js";
import { VISIBLE, serializeMine, sidesOfWork, topTags } from "./feedback.js";
import { withLogoUrl } from "./logoUrl.js";
import { PORTFOLIO_INCLUDE, PUBLIC_STATUS, applyExpiryIfNeeded, photosOf, titleOf } from "./portfolio.js";

// PAST WORK as a profile shows it: every confirmed job, newest first, each
// with what both sides said about it. The business itself also gets what
// visitors don't: jobs still waiting to be confirmed, jobs it took off its
// profile, and feedback that is hidden or being checked.

const isVisible = (f) => f.status === VISIBLE.status && !f.hiddenAt;

async function pastWorkFor(businessId, isOwner) {
  const rows = await prisma.portfolioEntry.findMany({
    where: {
      OR: [{ businessAId: businessId }, { businessBId: businessId }],
      AND: isOwner
        ? { OR: [{ status: PUBLIC_STATUS }, { status: "pending", proposedById: businessId }] }
        : { status: PUBLIC_STATUS, NOT: { hiddenFor: { has: businessId } } },
    },
    include: { ...PORTFOLIO_INCLUDE, feedback: true },
    orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }],
    take: 100,
  });

  const praise = [];
  const work = [];
  for (const row of rows) {
    const pending = row.status !== PUBLIC_STATUS;
    if (pending && (await applyExpiryIfNeeded(row)).status !== "pending") continue;
    const sides = sidesOfWork(row, businessId);
    const received = row.feedback.find((f) => f.toBusinessId === businessId) ?? null;
    const given = row.feedback.find((f) => f.fromBusinessId === businessId) ?? null;
    const hidden = row.hiddenFor.includes(businessId);
    if (received && isVisible(received) && !hidden) praise.push(received);

    // The owner sees what they hid or disputed; held or removed feedback
    // stays between its writer and ABRI.
    const seesReceived = received && (isVisible(received) || (isOwner && ["published", "disputed"].includes(received.status)));
    const seesGiven = given && (isVisible(given) || isOwner);
    work.push({
      id: row.id,
      title: titleOf(row),
      // Under the title when it says something the title doesn't.
      service: (row.title && row.service) || row.opportunity?.category || null,
      note: row.note,
      occurredOn: row.occurredOn,
      onAbri: Boolean(row.opportunityId),
      role: sides.role,
      // Until an invited business confirms: the name the member typed.
      other: pending && row.inviteToken ? { id: null, name: row.inviteName } : withLogoUrl(sides.other),
      photos: photosOf(row, businessId),
      received: seesReceived
        ? {
            ...serializeMine(received),
            // One ruling per piece of feedback; after that they can hide it.
            ...(isOwner ? { canDispute: received.status === "published" && !received.decidedAt } : {}),
          }
        : null,
      given: seesGiven ? serializeMine(given) : null,
      ...(isOwner
        ? {
            pending,
            invitedEmail: pending ? row.inviteEmail : null,
            hidden,
            opportunityId: row.opportunityId,
            canLeaveFeedback: !pending && !given,
          }
        : {}),
    });
  }
  return { topTags: topTags(praise), work };
}

export { pastWorkFor };
