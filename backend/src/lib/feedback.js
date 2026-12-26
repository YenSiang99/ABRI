import { prisma } from "../prisma.js";
import { LOGO_SELECT, withLogoUrl } from "./logoUrl.js";

// FEEDBACK: how one completed job went, from each side of it (model
// Feedback). Not an endorsement: that vouches for a business once and is
// accepted first; this is per job, shows straight away, and never counts
// towards the endorsement total or level. No scores and no negative tags: a
// job that went wrong goes to ABRI privately (model ProblemReport).

// What each side may pick, by who is writing. Labels are in
// frontend/src/lib/feedback.js; keep the keys in step.
const TAGS = {
  customer: ["on_time", "quality", "fair_price", "responsive", "great_to_work_with"],
  vendor: ["pays_on_time", "clear_brief", "responsive", "great_to_work_with"],
};
const TAGS_MIN = 2;
const TAGS_MAX = 3;
const COMMENT_MAX = 140;

const DISPUTE_REASONS = new Set(["untrue", "abusive", "not_our_job", "other"]);
const PROBLEM_REASONS = new Set(["late", "quality", "payment", "no_response", "dishonest", "other"]);

// What the public sees.
const VISIBLE = { status: "published", hiddenAt: null };

// The two businesses on a job, from one side: who the other is, and whether
// `businessId` was the customer (posted it) or the vendor (was chosen).
// Null for anyone else, and before a business is chosen.
function sidesOf(opportunity, businessId) {
  const chosen = opportunity.replies.find((r) => r.status === "picked");
  if (!chosen || !businessId) return null;
  if (businessId === opportunity.postedById) {
    return { role: "customer", otherId: chosen.businessId, other: chosen.business };
  }
  if (businessId === chosen.businessId) {
    return { role: "vendor", otherId: opportunity.postedById, other: opportunity.postedBy };
  }
  return null;
}

// Which job this is between the two of them, whichever way round: 1 for the
// first they completed together.
function jobNumberFor(client, opportunity, aId, bId) {
  const between = (poster, vendor) => ({
    postedById: poster,
    replies: { some: { businessId: vendor, status: "picked" } },
  });
  return client.opportunity
    .count({
      where: {
        status: "completed",
        closedAt: { lte: opportunity.closedAt },
        OR: [between(aId, bId), between(bId, aId)],
      },
    })
    .then((n) => Math.max(1, n));
}

// "Most praised for": the tags most often picked, over everything visible.
function topTags(rows, limit = 3) {
  const counts = new Map();
  for (const r of rows) for (const t of r.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

// Feedback as either side of the job sees it. The dispute's own words stay
// with the business that raised it and the admins.
function serializeMine(f) {
  if (!f) return null;
  return {
    id: f.id,
    fromRole: f.fromRole,
    jobNumber: f.jobNumber,
    tags: f.tags,
    comment: f.comment,
    status: f.status,
    hidden: Boolean(f.hiddenAt),
    createdAt: f.createdAt,
  };
}

const FROM_SELECT = { select: { id: true, name: true, category: true, verificationLevel: true, ...LOGO_SELECT } };

// A business's feedback, newest first. The business itself also gets what
// isn't public (hidden, disputed), and the buttons for it.
async function feedbackFor(businessId, isOwner) {
  const where = isOwner
    ? { toBusinessId: businessId, status: { in: ["published", "disputed"] } }
    : { toBusinessId: businessId, ...VISIBLE };
  const [rows, visible] = await Promise.all([
    prisma.feedback.findMany({
      where,
      include: { fromBusiness: FROM_SELECT, opportunity: { select: { title: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.feedback.findMany({ where: { toBusinessId: businessId, ...VISIBLE }, select: { tags: true } }),
  ]);
  return {
    count: visible.length,
    topTags: topTags(visible),
    feedback: rows.map((f) => ({
      id: f.id,
      fromRole: f.fromRole,
      jobNumber: f.jobNumber,
      tags: f.tags,
      comment: f.comment,
      createdAt: f.createdAt,
      job: f.opportunity.title,
      fromBusiness: withLogoUrl(f.fromBusiness),
      ...(isOwner
        ? {
            mine: true,
            hidden: Boolean(f.hiddenAt),
            disputed: f.status === "disputed",
            // One ruling per piece of feedback; after that they can hide it.
            canDispute: f.status === "published" && !f.decidedAt,
          }
        : {}),
    })),
  };
}

export {
  COMMENT_MAX,
  DISPUTE_REASONS,
  PROBLEM_REASONS,
  TAGS,
  TAGS_MAX,
  TAGS_MIN,
  feedbackFor,
  jobNumberFor,
  serializeMine,
  sidesOf,
};
