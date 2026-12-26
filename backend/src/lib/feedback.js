import { prisma } from "../prisma.js";
import { createActivityEvent } from "./activityEvents.js";
import { auditMember } from "./audit.js";
import { checkFeedbackTone } from "./feedbackTone.js";

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

// FEEDBACK: what the business that hired says about the one that did the job
// (model Feedback). One way only: the business that did the work doesn't
// review its customer (owner's call, 26 Dec 2026). Not an endorsement: that
// vouches for a business once and is accepted first; this is per job, shows
// straight away, and never counts towards the endorsement total or level. No
// scores and no negative tags: a job that went wrong goes to ABRI privately
// (model ProblemReport), from either side.

// Labels are in frontend/src/lib/feedback.js; keep the keys in step.
const TAGS = ["on_time", "quality", "fair_price", "responsive", "great_to_work_with"];
const TAGS_MIN = 2;
const TAGS_MAX = 3;
const COMMENT_MAX = 140;

const DISPUTE_REASONS = new Set(["untrue", "abusive", "not_our_job", "other"]);
const PROBLEM_REASONS = new Set(["late", "quality", "payment", "no_response", "dishonest", "other"]);

// What the public sees.
const VISIBLE = { status: "published", hiddenAt: null };

// The only kind there is. Rows the other way, from the day both sides could
// write one, stay in the table and are shown nowhere.
const FROM_CUSTOMER = { fromRole: "customer" };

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

// The same for any past work: the customer hired, the vendor delivered.
// "partner" when nobody said which was which (records from before Dec 2026):
// no feedback on those.
function sidesOfWork(entry, businessId) {
  if (!businessId || (entry.businessAId !== businessId && entry.businessBId !== businessId)) return null;
  const otherIsA = entry.businessBId === businessId;
  const role = !entry.serviceProvidedById ? "partner" : entry.serviceProvidedById === businessId ? "vendor" : "customer";
  return {
    role,
    otherId: otherIsA ? entry.businessAId : entry.businessBId,
    other: otherIsA ? entry.businessA : entry.businessB,
  };
}

// Which job this is between the two of them, whichever way round: 1 for the
// first they have on record together.
function jobNumberFor(client, entry) {
  return client.portfolioEntry
    .count({
      where: {
        status: "confirmed",
        businessAId: entry.businessAId,
        businessBId: entry.businessBId,
        confirmedAt: { lte: entry.confirmedAt },
      },
    })
    .then((n) => Math.max(1, n));
}

// How one job went, from the business that hired: two or three tags and a short
// comment, once, on any plan. Returns { toneIssue } when the tone check wants
// it reworded; sending it anyway (postAnyway) holds it for an admin.
async function leaveFeedback({ entry, business, account, body }) {
  const businessId = business.id;
  const sides = sidesOfWork(entry, businessId);
  if (sides?.role !== "customer") fail(403, "Only the business that hired can leave feedback.");
  const tags = Array.isArray(body?.tags) ? [...new Set(body.tags)] : [];
  if (tags.some((t) => !TAGS.includes(t))) fail(400, "Pick from the list.");
  if (tags.length < TAGS_MIN || tags.length > TAGS_MAX) fail(400, "Pick two or three.");
  const comment = typeof body?.comment === "string" ? body.comment.trim() : "";
  if (!comment) fail(400, "Your comment can't be empty.");
  if (comment.length > COMMENT_MAX) fail(400, `Your comment is too long (max ${COMMENT_MAX} characters).`);
  const taken = () => fail(409, "You've already left feedback on this job.");
  const where = { entryId_fromBusinessId: { entryId: entry.id, fromBusinessId: businessId } };
  if (await prisma.feedback.findUnique({ where })) taken();

  const tone = await checkFeedbackTone({
    comment,
    job: entry.title ?? entry.service ?? "Past work",
    canReport: Boolean(entry.opportunityId),
  });
  if (!tone.ok && body?.postAnyway !== true) return { toneIssue: tone.reason };
  const held = !tone.ok || Boolean(tone.unchecked);

  try {
    return await prisma.$transaction(async (tx) => {
      const feedback = await tx.feedback.create({
        data: {
          entryId: entry.id,
          opportunityId: entry.opportunityId,
          fromBusinessId: businessId,
          toBusinessId: sides.otherId,
          fromRole: sides.role,
          jobNumber: await jobNumberFor(tx, entry),
          tags,
          comment,
          status: held ? "held" : "published",
          toneNote: held ? (tone.reason ?? "The check wasn't available, so nobody has read this yet.") : null,
        },
      });
      const other = sides.other ?? (await tx.business.findUnique({ where: { id: sides.otherId }, select: { id: true, name: true } }));
      await auditMember(tx, account, business, "feedback.given", {
        other,
        about: entry.title ?? entry.service,
        changes: held ? { status: [null, "held"] } : null,
      });
      // Held feedback tells them nothing until an admin publishes it.
      if (!held) {
        await createActivityEvent(tx, {
          businessId: sides.otherId,
          actorBusinessId: businessId,
          type: "feedback_received",
          opportunityId: entry.opportunityId,
        });
      }
      return { feedback: serializeMine(feedback) };
    });
  } catch (err) {
    if (err.code === "P2002") taken();
    throw err;
  }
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

export {
  DISPUTE_REASONS,
  FROM_CUSTOMER,
  PROBLEM_REASONS,
  VISIBLE,
  leaveFeedback,
  serializeMine,
  sidesOf,
  sidesOfWork,
  topTags,
};
