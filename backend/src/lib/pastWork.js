import { prisma } from "../prisma.js";
import { FROM_CUSTOMER, VISIBLE, serializeMine, sidesOfWork, topTags } from "./feedback.js";
import { withLogoUrl } from "./logoUrl.js";
import { PORTFOLIO_INCLUDE, PUBLIC_STATUS, applyExpiryIfNeeded, photosOf, titleOf } from "./portfolio.js";

// PAST WORK as a profile shows it: every confirmed job, newest first, each
// with what the business that hired said about it. The business itself also gets what
// visitors don't: jobs still waiting to be confirmed, jobs it took off its
// profile, and feedback that is hidden or being checked.

// What the job was, from the opportunity it was done for: the "What we need"
// part and the facts under it. Who the poster is, their wider project and the
// budget are left out, here rather than on the page, because this is public.
// Section headings are the ones frontend/src/pages/app/opportunities/postFormat.js
// writes; a post from before them is shown as written, less any budget line.
function jobNeeded(detail) {
  const marker = "What we need\n";
  const at = detail.startsWith(marker) ? 0 : detail.indexOf(`\n\n${marker}`);
  const text = at === -1 ? detail : detail.slice(detail.indexOf(marker, at) + marker.length);
  return text
    .split("\n")
    .filter((line) => !/^\s*(Budget|Timing)\s*:/i.test(line))
    .join("\n")
    .trim() || null;
}

const JOB_SELECT = {
  category: true,
  detail: true,
  location: true,
  workMode: true,
  engagement: true,
  timing: true,
  requirements: true,
};

const isVisible = (f) => f.status === VISIBLE.status && !f.hiddenAt;

async function pastWorkFor(businessId, isOwner) {
  const rows = await prisma.portfolioEntry.findMany({
    where: {
      OR: [{ businessAId: businessId }, { businessBId: businessId }],
      AND: isOwner
        ? { OR: [{ status: PUBLIC_STATUS }, { status: "pending", proposedById: businessId }] }
        : { status: PUBLIC_STATUS, NOT: { hiddenFor: { has: businessId } } },
    },
    include: { ...PORTFOLIO_INCLUDE, opportunity: { select: JOB_SELECT }, feedback: { where: FROM_CUSTOMER } },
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
      note: row.note ?? (row.opportunity ? jobNeeded(row.opportunity.detail) : null),
      facts: row.opportunity
        ? {
            location: row.opportunity.location,
            workMode: row.opportunity.workMode,
            engagement: row.opportunity.engagement,
            timing: row.opportunity.timing,
            requirements: row.opportunity.requirements,
          }
        : null,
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
            canLeaveFeedback: !pending && !given && sides.role === "customer",
          }
        : {}),
    });
  }
  return { topTags: topTags(praise), work };
}

export { pastWorkFor };
