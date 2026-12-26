import { notifyWatchersOfActivity } from "../lib/businessWatch.js";
import { LOGO_SELECT, withLogoUrl } from "../lib/logoUrl.js";
import express, { Router } from "express";
import { randomUUID } from "node:crypto";

import { prisma } from "../prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { createActivityEvent } from "../lib/activityEvents.js";
import { isValidCategory, isValidLocation } from "../lib/businessVocab.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { deleteObject, documentStoreReady, getObjectStream, putObject } from "../lib/documentStore.js";
import { MAX_DOCUMENT_BYTES, cleanFilename, sniffDocumentType } from "../lib/ssmDocuments.js";
import { checkFeedbackTone } from "../lib/feedbackTone.js";
import {
  COMMENT_MAX,
  PROBLEM_REASONS,
  TAGS,
  TAGS_MAX,
  TAGS_MIN,
  jobNumberFor,
  serializeMine,
  sidesOf,
} from "../lib/feedback.js";
import { alreadySpent, spend } from "../lib/limits.js";
import { requireVerified } from "../lib/verificationGate.js";

// OPPORTUNITIES: a business posts a need, others reply with a pitch and how
// to reach them, the poster talks to them off ABRI (WhatsApp, a call, email),
// chooses one, and marks it completed when the work is done, which prompts an
// endorsement of the business they chose. ABRI records the decision and the
// finish, not the conversation or the progress. See model Opportunity in
// schema.prisma for the status ladder.
//
// Revived from the shelved Asks/Requests board in a smaller shape (the
// seeding-stage rule: the smallest version that closes the loop):
//   - a reply offers the replier THEMSELVES; no recommending a third party
//   - no expiry, no moderation queue, no match alerts
//   - one business is chosen per opportunity
//
// WHO MAY ACT: any account with an APPROVED claim on a business. Reads need
// only a session, so an admin with no business can still look at the board.
//
// WHAT FREE MAY DO: read everything, and reply or post a little. The numbers,
// and what is never limited, are in lib/limits.js.
//
// WHO SEES WHAT:
//   - the opportunity and its poster: any member
//   - every reply, with its contact details: the poster only; a replier sees
//     their own
//   - which business was chosen: the poster and that business

const TITLE_MAX = 120;
const DETAIL_MAX = 2000;
const MESSAGE_MAX = 1000;
const CONTACT_METHODS = new Set(["whatsapp", "phone", "email"]);
const REPORT_NOTE_MAX = 1000;
const FACT_MAX = 60;
// A reply's proof of work: up to three of the replier's confirmed portfolio
// entries and up to three files.
const MAX_REPLY_PORTFOLIO = 3;
const MAX_REPLY_FILES = 3;
const REQUIREMENTS_MAX = 300;
const WORK_MODES = new Set(["onsite", "remote", "either"]);
const ENGAGEMENTS = new Set(["one_off", "ongoing"]);

// The facts columns, read from a request body and checked. Each is optional.
function cleanFacts(body) {
  const pick = (v) => (v === undefined || v === null || v === "" ? null : String(v));
  const location = pick(body.location);
  if (location && !isValidLocation(location)) fail(400, "Pick a location from the list.");
  const workMode = pick(body.workMode);
  if (workMode && !WORK_MODES.has(workMode)) fail(400, "Pick on-site, remote or either.");
  const engagement = pick(body.engagement);
  if (engagement && !ENGAGEMENTS.has(engagement)) fail(400, "Pick one-off or ongoing.");
  return {
    location,
    workMode,
    engagement,
    budget: cleanText(body.budget, "Budget", FACT_MAX, { required: false }),
    timing: cleanText(body.timing, "Timing", FACT_MAX, { required: false }),
    requirements: cleanText(body.requirements, "Must-haves", REQUIREMENTS_MAX, { required: false }),
  };
}

// How a replier wants to be reached. Phone numbers are kept as typed (the
// client turns them into a wa.me or tel: link); 8 to 15 digits, which covers
// Malaysian mobiles and landlines with or without +60.
function cleanContact(body) {
  const method = typeof body.contactMethod === "string" ? body.contactMethod : "";
  if (!CONTACT_METHODS.has(method)) fail(400, "Choose how they should reach you: WhatsApp, a call or email.");
  const value = cleanText(body.contactValue, method === "email" ? "Your email" : "Your number", 120);
  if (method === "email") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) fail(400, "That email doesn't look right.");
  } else {
    if (!/^[\d\s()+-]+$/.test(value)) fail(400, "That number doesn't look right.");
    const digits = value.replace(/\D/g, "").length;
    if (digits < 8 || digits > 15) fail(400, "That number doesn't look right.");
  }
  return { contactMethod: method, contactValue: value };
}

// The facts as every response carries them.
const factsOf = (o) => ({
  location: o.location,
  workMode: o.workMode,
  engagement: o.engagement,
  budget: o.budget,
  timing: o.timing,
  requirements: o.requirements,
});

const BUSINESS_SELECT = { id: true, name: true, category: true, location: true, verificationLevel: true, ...LOGO_SELECT };

const router = Router();

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

// The caller's business, when they may act. Mirrors PATCH /businesses/me: a
// businessId alone isn't ownership; the claim must be approved.
async function loadOwnBusiness(req) {
  if (!req.account.businessId || req.account.claimStatus !== "approved") {
    fail(403, "You need a claimed business to do this.");
  }
  const business = await prisma.business.findUnique({ where: { id: req.account.businessId } });
  if (!business) fail(403, "You need a claimed business to do this.");
  return business;
}

function cleanText(value, label, max, { required = true } = {}) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    if (required) fail(400, `${label} can't be empty.`);
    return null;
  }
  if (text.length > max) fail(400, `${label} is too long (max ${max} characters).`);
  return text;
}

const DETAIL_INCLUDE = {
  postedBy: { select: BUSINESS_SELECT },
  feedback: true,
  problemReports: { select: { fromBusinessId: true, createdAt: true } },
  replies: {
    include: { business: { select: BUSINESS_SELECT }, attachments: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "asc" },
  },
};

const PORTFOLIO_SELECT = {
  id: true,
  service: true,
  occurredOn: true,
  serviceProvidedById: true,
  businessA: { select: { id: true, name: true } },
  businessB: { select: { id: true, name: true } },
};

async function loadOpportunity(id) {
  const opportunity = await prisma.opportunity.findUnique({ where: { id }, include: DETAIL_INCLUDE });
  if (!opportunity) fail(404, "Opportunity not found.");
  // The portfolio entries each reply points at, still confirmed. An entry
  // cancelled since the reply simply stops showing.
  const ids = [...new Set(opportunity.replies.flatMap((r) => r.portfolioEntryIds))];
  const entries = ids.length
    ? await prisma.portfolioEntry.findMany({ where: { id: { in: ids }, status: "confirmed" }, select: PORTFOLIO_SELECT })
    : [];
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const r of opportunity.replies) r.portfolio = r.portfolioEntryIds.map((pid) => byId.get(pid)).filter(Boolean);
  return opportunity;
}

// A portfolio entry as a reply shows it: the work, and who it was for.
function serializeProof(entry, replierId) {
  const client = entry.businessA.id === replierId ? entry.businessB : entry.businessA;
  return { id: entry.id, service: entry.service, occurredOn: entry.occurredOn, client };
}

function serializeReply(r) {
  return {
    id: r.id,
    message: r.message,
    price: r.price,
    canStart: r.canStart,
    contactMethod: r.contactMethod,
    contactValue: r.contactValue,
    status: r.status,
    createdAt: r.createdAt,
    pickedAt: r.pickedAt,
    business: withLogoUrl(r.business),
    portfolio: (r.portfolio ?? []).map((e) => serializeProof(e, r.businessId)),
    attachments: (r.attachments ?? []).map((a) => ({
      id: a.id,
      filename: a.filename,
      contentType: a.contentType,
      size: a.size,
    })),
  };
}

// Everything the detail page needs, cut to what this viewer may see.
// `endorsement` is the viewer's own endorsement of the other business on a
// completed job, if they've started one; until then the page may suggest it.
function serializeDetail(o, viewerBusinessId, endorsement = null) {
  const isPoster = viewerBusinessId === o.postedById;
  const mine = o.replies.find((r) => r.businessId === viewerBusinessId) ?? null;
  const chosen = o.replies.find((r) => r.status === "picked") ?? null;
  const sides = sidesOf(o, viewerBusinessId);
  const seesChosen = isPoster || (chosen && chosen.businessId === viewerBusinessId);

  return {
    id: o.id,
    title: o.title,
    detail: o.detail,
    category: o.category,
    ...factsOf(o),
    status: o.status,
    createdAt: o.createdAt,
    lastActivityAt: o.lastActivityAt,
    closedAt: o.closedAt,
    postedBy: withLogoUrl(o.postedBy),
    isPoster,
    replyCount: o.replies.length,
    myReply: mine ? serializeReply(mine) : null,
    replies: isPoster ? o.replies.map(serializeReply) : null,
    canReply: !!viewerBusinessId && !isPoster && !mine && o.status === "open",
    chosen: seesChosen && chosen ? { business: withLogoUrl(chosen.business), pickedAt: chosen.pickedAt } : null,
    // For the two businesses on the job only: who the other is, what each
    // said, and whether this one has told ABRI about a problem. Feedback that
    // is held or was removed is known only to its writer. That a report
    // exists is never revealed to the business it's about.
    partner: sides ? { role: sides.role, business: withLogoUrl(sides.other) } : null,
    myFeedback: sides ? serializeMine(o.feedback.find((f) => f.fromBusinessId === viewerBusinessId)) : null,
    theirFeedback: sides
      ? serializeMine(
          o.feedback.find((f) => f.toBusinessId === viewerBusinessId && ["published", "disputed"].includes(f.status)),
        )
      : null,
    problemReported: Boolean(sides && o.problemReports.some((r) => r.fromBusinessId === viewerBusinessId)),
    endorsement: sides && endorsement ? { id: endorsement.id, status: endorsement.status } : null,
  };
}

// The detail for this viewer, with their endorsement of the other business
// looked up once the work is completed.
async function detailFor(opportunity, viewerBusinessId) {
  let endorsement = null;
  const sides = sidesOf(opportunity, viewerBusinessId);
  if (opportunity.status === "completed" && sides) {
    endorsement = await prisma.endorsement.findUnique({
      where: { fromBusinessId_toBusinessId: { fromBusinessId: viewerBusinessId, toBusinessId: sides.otherId } },
      select: { id: true, status: true },
    });
  }
  const detail = serializeDetail(opportunity, viewerBusinessId, endorsement);
  // They replied here this month and withdrew: replying again is free, so the
  // reply box must not say they've run out.
  const replyCounted =
    Boolean(detail.canReply && viewerBusinessId) &&
    (await alreadySpent(prisma, viewerBusinessId, "replies", opportunity.id));
  return { ...detail, replyCounted };
}

// The board. ?view=
//   open    (default) — everything still taking replies, newest activity first
//   mine    — what I posted, any status
//   working — what I replied to, any status
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const view = req.query.view ?? "open";
    const me = req.account.businessId;
    const category = typeof req.query.category === "string" && req.query.category ? req.query.category : null;
    const location = typeof req.query.location === "string" && req.query.location ? req.query.location : null;

    let where;
    if (view === "open") where = { status: "open" };
    else if (view === "mine") where = me ? { postedById: me } : null;
    else if (view === "working")
      where = me
        ? { postedById: { not: me }, replies: { some: { businessId: me } } }
        : null;
    else fail(400, "Unknown view.");

    // Paged for the board; callers that send no pageSize (Home, Inbox) get the
    // first 100, as before.
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 100, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    if (!where) return res.json({ opportunities: [], total: 0, page, pageSize });
    if (category) where = { ...where, category };
    // Work in that place, plus work that can be done remotely from anywhere.
    if (location) where = { AND: [where, { OR: [{ location }, { workMode: "remote" }] }] };
    // Search: any word of the title, the post, or the poster's name.
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    if (q) {
      const has = { contains: q, mode: "insensitive" };
      where = { AND: [where, { OR: [{ title: has }, { detail: has }, { postedBy: { name: has } }] }] };
    }

    const [total, rows] = await Promise.all([
      prisma.opportunity.count({ where }),
      prisma.opportunity.findMany({
        where,
        include: {
          postedBy: { select: BUSINESS_SELECT },
          _count: { select: { replies: true } },
          replies: me ? { where: { businessId: me }, select: { status: true } } : false,
        },
        // id breaks ties, so a row can't sit on two pages.
        orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    res.json({
      total,
      page,
      pageSize,
      opportunities: rows.map((o) => ({
        id: o.id,
        title: o.title,
        detail: o.detail,
        category: o.category,
        ...factsOf(o),
        status: o.status,
        createdAt: o.createdAt,
        lastActivityAt: o.lastActivityAt,
        postedBy: withLogoUrl(o.postedBy),
        isPoster: o.postedById === me,
        replyCount: o._count.replies,
        myReplyStatus: o.replies?.[0]?.status ?? null,
      })),
    });
  }),
);

router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const opportunity = await loadOpportunity(req.params.id);
    res.json({ opportunity: await detailFor(opportunity, req.account.businessId) });
  }),
);

router.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    requireVerified(own, "post this");
    const body = req.body ?? {};
    const title = cleanText(body.title, "Title", TITLE_MAX);
    const detail = cleanText(body.detail, "Details", DETAIL_MAX);
    const category = body.category ? String(body.category) : null;
    if (category && !isValidCategory(category)) fail(400, "Pick a category from the list.");

    const data = { postedById: own.id, title, detail, category, ...cleanFacts(body) };
    const created = await prisma.$transaction(async (tx) => {
      await spend(tx, own, "openPosts");
      return tx.opportunity.create({ data });
    });
    await notifyWatchersOfActivity(prisma, own.id, "watched_business_posted", { opportunityId: created.id });
    res.status(201).json({ opportunity: await detailFor(await loadOpportunity(created.id), own.id) });
  }),
);

router.post(
  "/:id/replies",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadOpportunity(req.params.id);
    if (opportunity.postedById === own.id) fail(400, "You can't reply to your own opportunity.");
    if (opportunity.status !== "open") fail(400, "This opportunity isn't taking replies any more.");
    requireVerified(own, "send this reply");
    const message = cleanText(req.body?.message, "Your message", MESSAGE_MAX);
    const price = cleanText(req.body?.price, "Price", FACT_MAX, { required: false });
    const canStart = cleanText(req.body?.canStart, "When you can start", FACT_MAX, { required: false });
    const contact = cleanContact(req.body ?? {});

    // Proof of work from the portfolio: only confirmed entries this business
    // is part of, so nobody can attach someone else's work.
    const portfolioEntryIds = Array.isArray(req.body?.portfolioEntryIds)
      ? [...new Set(req.body.portfolioEntryIds.map(String))]
      : [];
    if (portfolioEntryIds.length > MAX_REPLY_PORTFOLIO) fail(400, `Pick up to ${MAX_REPLY_PORTFOLIO} past jobs.`);
    if (portfolioEntryIds.length) {
      const ok = await prisma.portfolioEntry.count({
        where: {
          id: { in: portfolioEntryIds },
          status: "confirmed",
          OR: [{ businessAId: own.id }, { businessBId: own.id }],
        },
      });
      if (ok !== portfolioEntryIds.length) fail(400, "One of those past jobs isn't a confirmed entry of yours.");
    }

    try {
      await prisma.$transaction(async (tx) => {
        // After the create, so a second reply to the same post is still told
        // that and not that it ran out.
        await tx.opportunityReply.create({
          data: { opportunityId: opportunity.id, businessId: own.id, message, price, canStart, portfolioEntryIds, ...contact },
        });
        await spend(tx, own, "replies", opportunity.id);
        await tx.opportunity.update({ where: { id: opportunity.id }, data: { lastActivityAt: new Date() } });
        await createActivityEvent(tx, {
          businessId: opportunity.postedById,
          actorBusinessId: own.id,
          type: "opportunity_reply",
          opportunityId: opportunity.id,
        });
      });
    } catch (err) {
      if (err.code === "P2002") fail(409, "You've already replied to this opportunity.");
      throw err;
    }
    res.status(201).json({ opportunity: await detailFor(await loadOpportunity(opportunity.id), own.id) });
  }),
);

// Withdraw your own reply, while the poster hasn't picked it.
router.delete(
  "/:id/reply",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const reply = await prisma.opportunityReply.findFirst({
      where: { opportunityId: req.params.id, businessId: own.id, status: "pending" },
      include: { attachments: true },
    });
    if (!reply) fail(400, "There's no reply of yours to withdraw. A picked reply can't be withdrawn.");
    await prisma.opportunityReply.delete({ where: { id: reply.id } });
    for (const a of reply.attachments) await deleteObject(a.storageKey).catch((err) => console.error(err));
    res.json({ opportunity: await detailFor(await loadOpportunity(req.params.id), own.id) });
  }),
);

// The poster chooses one business from the replies, after talking to them
// off ABRI. Replies stop; the others stay as they were ("not chosen").
router.post(
  "/:id/pick",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadOpportunity(req.params.id);
    if (opportunity.postedById !== own.id) fail(403, "Only the business that posted this can choose.");
    if (opportunity.status !== "open") fail(400, "You've already chosen, or this opportunity is finished.");
    const reply = opportunity.replies.find((r) => r.id === String(req.body?.replyId ?? ""));
    if (!reply) fail(400, "Choose one of the replies.");

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      // Guards a double-click or two tabs: only an open opportunity moves.
      const moved = await tx.opportunity.updateMany({
        where: { id: opportunity.id, status: "open" },
        data: { status: "in_progress", lastActivityAt: now },
      });
      if (moved.count !== 1) fail(409, "This opportunity changed. Refresh and try again.");
      await tx.opportunityReply.update({ where: { id: reply.id }, data: { status: "picked", pickedAt: now } });
      await createActivityEvent(tx, {
        businessId: reply.businessId,
        actorBusinessId: own.id,
        type: "opportunity_picked",
        opportunityId: opportunity.id,
      });
    });
    res.json({ opportunity: await detailFor(await loadOpportunity(opportunity.id), own.id) });
  }),
);

// The poster marks the work done. Both sides are then asked for feedback: the
// poster on the page, the chosen business by this notification and its Inbox.
router.post(
  "/:id/complete",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadOpportunity(req.params.id);
    if (opportunity.postedById !== own.id) fail(403, "Only the business that posted this can complete it.");
    const chosen = opportunity.replies.find((r) => r.status === "picked");
    if (opportunity.status !== "in_progress" || !chosen) fail(400, "Choose a business before marking this completed.");

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.opportunity.update({
        where: { id: opportunity.id },
        data: { status: "completed", closedAt: now, lastActivityAt: now },
      });
      await createActivityEvent(tx, {
        businessId: chosen.businessId,
        actorBusinessId: own.id,
        type: "project_completed",
        opportunityId: opportunity.id,
      });
    });
    res.json({ opportunity: await detailFor(await loadOpportunity(opportunity.id), own.id) });
  }),
);

// How a completed job went, from either side: two or three tags and a short
// comment. One each per job, on any plan. A comment the tone check flags isn't
// saved and comes back as { toneIssue } to reword, unless they send it anyway
// (postAnyway: true), which holds it for an admin.
router.post(
  "/:id/feedback",
  requireAuth,
  rateLimit({ windowMs: 10 * 60 * 1000, max: 20, message: "Too many tries. Wait a few minutes and try again." }),
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadOpportunity(req.params.id);
    const sides = sidesOf(opportunity, own.id);
    if (!sides) fail(403, "Only the two businesses on this job can leave feedback.");
    if (opportunity.status !== "completed") fail(400, "Feedback opens once the work is marked completed.");
    if (opportunity.feedback.some((f) => f.fromBusinessId === own.id)) fail(409, "You've already left feedback on this job.");

    const tags = Array.isArray(req.body?.tags) ? [...new Set(req.body.tags)] : [];
    if (tags.some((t) => !TAGS[sides.role].includes(t))) fail(400, "Pick from the list.");
    if (tags.length < TAGS_MIN || tags.length > TAGS_MAX) fail(400, "Pick two or three.");
    const comment = cleanText(req.body?.comment, "Your comment", COMMENT_MAX);

    const tone = await checkFeedbackTone({ comment, job: opportunity.title });
    if (!tone.ok && req.body?.postAnyway !== true) return res.json({ toneIssue: tone.reason });
    const held = !tone.ok || Boolean(tone.unchecked);

    try {
      await prisma.$transaction(async (tx) => {
        await tx.feedback.create({
          data: {
            opportunityId: opportunity.id,
            fromBusinessId: own.id,
            toBusinessId: sides.otherId,
            fromRole: sides.role,
            jobNumber: await jobNumberFor(tx, opportunity, own.id, sides.otherId),
            tags,
            comment,
            status: held ? "held" : "published",
            toneNote: held ? (tone.reason ?? "The check wasn't available, so nobody has read this yet.") : null,
          },
        });
        // Held feedback tells them nothing until an admin publishes it.
        if (!held) {
          await createActivityEvent(tx, {
            businessId: sides.otherId,
            actorBusinessId: own.id,
            type: "feedback_received",
            opportunityId: opportunity.id,
          });
        }
      });
    } catch (err) {
      if (err.code === "P2002") fail(409, "You've already left feedback on this job.");
      throw err;
    }
    res.status(201).json({ opportunity: await detailFor(await loadOpportunity(opportunity.id), own.id) });
  }),
);

// Something went wrong: told to ABRI's admins and nobody else. Either side,
// any time after a business was chosen. No notification to the other side.
router.post(
  "/:id/problem",
  requireAuth,
  rateLimit({ windowMs: 10 * 60 * 1000, max: 20, message: "Too many tries. Wait a few minutes and try again." }),
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadOpportunity(req.params.id);
    const sides = sidesOf(opportunity, own.id);
    if (!sides) fail(403, "Only the two businesses on this job can report a problem with it.");
    const reason = String(req.body?.reason ?? "");
    if (!PROBLEM_REASONS.has(reason)) fail(400, "Pick what went wrong.");
    const note = cleanText(req.body?.note, "What happened", REPORT_NOTE_MAX);
    try {
      await prisma.problemReport.create({
        data: { opportunityId: opportunity.id, fromBusinessId: own.id, againstBusinessId: sides.otherId, reason, note },
      });
    } catch (err) {
      if (err.code === "P2002") fail(409, "You've already told ABRI about this job.");
      throw err;
    }
    res.status(201).json({ opportunity: await detailFor(await loadOpportunity(opportunity.id), own.id) });
  }),
);

// The poster stops it, before or after choosing. A business already chosen is
// told.
router.post(
  "/:id/close",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadOpportunity(req.params.id);
    if (opportunity.postedById !== own.id) fail(403, "Only the business that posted this can close it.");
    if (!["open", "in_progress"].includes(opportunity.status)) fail(400, "This opportunity is already finished.");
    const chosen = opportunity.replies.find((r) => r.status === "picked");

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.opportunity.update({
        where: { id: opportunity.id },
        data: { status: "closed", closedAt: now, lastActivityAt: now },
      });
      if (chosen) {
        await createActivityEvent(tx, {
          businessId: chosen.businessId,
          actorBusinessId: own.id,
          type: "project_cancelled",
          opportunityId: opportunity.id,
        });
      }
    });
    res.json({ opportunity: await detailFor(await loadOpportunity(opportunity.id), own.id) });
  }),
);

// ── Reply attachments ──────────────────────────────────────────────────────
//
// Added to your own reply after it's sent, one file per request (the body is
// the file's bytes, ?filename= its name), while the poster hasn't picked yet.

async function ownPendingReply(req) {
  const own = await loadOwnBusiness(req);
  const reply = await prisma.opportunityReply.findFirst({
    where: { opportunityId: req.params.id, businessId: own.id },
    include: { attachments: true },
  });
  if (!reply) fail(404, "Reply first, then add files to it.");
  if (reply.status !== "pending") fail(400, "You've been picked; this reply can't change now.");
  return { own, reply };
}

router.post(
  "/:id/reply/attachments",
  requireAuth,
  rateLimit({ windowMs: 10 * 60 * 1000, max: 30, message: "Too many uploads. Wait a few minutes and try again." }),
  express.raw({ type: () => true, limit: MAX_DOCUMENT_BYTES }),
  asyncHandler(async (req, res) => {
    if (!documentStoreReady()) fail(503, "File upload isn't set up yet. Please try again later.");
    const { own, reply } = await ownPendingReply(req);
    if (reply.attachments.length >= MAX_REPLY_FILES) fail(400, `You can attach up to ${MAX_REPLY_FILES} files.`);
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    const contentType = sniffDocumentType(buf);
    if (!contentType) fail(400, "Attach a PDF, JPG, PNG or HEIC file.");

    const id = randomUUID();
    const storageKey = `replies/${reply.id}/${id}`;
    await putObject(storageKey, buf, contentType);
    await prisma.replyAttachment.create({
      data: {
        id,
        replyId: reply.id,
        filename: cleanFilename(req.query.filename, contentType),
        contentType,
        size: buf.length,
        storageKey,
      },
    });
    res.status(201).json({ opportunity: await detailFor(await loadOpportunity(req.params.id), own.id) });
  }),
);

router.delete(
  "/:id/reply/attachments/:fileId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { own, reply } = await ownPendingReply(req);
    const file = reply.attachments.find((a) => a.id === req.params.fileId);
    if (!file) fail(404, "File not found.");
    await prisma.replyAttachment.delete({ where: { id: file.id } });
    await deleteObject(file.storageKey).catch((err) => console.error(err));
    res.json({ opportunity: await detailFor(await loadOpportunity(req.params.id), own.id) });
  }),
);

// The file itself, for the poster and the business that replied only.
router.get(
  "/:id/attachments/:fileId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const file = await prisma.replyAttachment.findUnique({
      where: { id: req.params.fileId },
      include: { reply: { include: { opportunity: { select: { id: true, postedById: true } } } } },
    });
    const me = req.account.businessId;
    if (
      !file ||
      file.reply.opportunity.id !== req.params.id ||
      !me ||
      (me !== file.reply.opportunity.postedById && me !== file.reply.businessId)
    ) {
      fail(404, "File not found.");
    }
    const stream = await getObjectStream(file.storageKey);
    res.set({
      "Content-Type": file.contentType,
      "Content-Disposition": `inline; filename="${file.filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    });
    stream.on("error", (err) => {
      console.error(err);
      if (!res.headersSent) res.status(404).json({ error: "File not found." });
      else res.destroy();
    });
    stream.pipe(res);
  }),
);

// Jobs completed in the last 30 days that the caller hasn't left feedback on,
// from either side: the Inbox asks for it. After that it stops asking, though
// the opportunity page still takes it.
const ASK_FEEDBACK_MS = 30 * 24 * 60 * 60 * 1000;
router.get(
  "/feedback/waiting",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const rows = await prisma.opportunity.findMany({
      where: {
        status: "completed",
        closedAt: { gte: new Date(Date.now() - ASK_FEEDBACK_MS) },
        feedback: { none: { fromBusinessId: own.id } },
        problemReports: { none: { fromBusinessId: own.id } },
        OR: [{ postedById: own.id }, { replies: { some: { businessId: own.id, status: "picked" } } }],
      },
      include: { postedBy: { select: BUSINESS_SELECT }, replies: { where: { status: "picked" }, include: { business: { select: BUSINESS_SELECT } } } },
      orderBy: { closedAt: "desc" },
    });
    res.json({
      jobs: rows
        .map((o) => ({ o, sides: sidesOf(o, own.id) }))
        .filter((x) => x.sides)
        .map(({ o, sides }) => ({ id: o.id, title: o.title, closedAt: o.closedAt, role: sides.role, business: withLogoUrl(sides.other) })),
    });
  }),
);

// Your own confirmed portfolio, to pick proof of work from when replying.
router.get(
  "/proof/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const entries = await prisma.portfolioEntry.findMany({
      where: { status: "confirmed", OR: [{ businessAId: own.id }, { businessBId: own.id }] },
      select: PORTFOLIO_SELECT,
      orderBy: { occurredOn: "desc" },
      take: 50,
    });
    res.json({ portfolio: entries.map((e) => serializeProof(e, own.id)) });
  }),
);

export { router as opportunityRouter };
