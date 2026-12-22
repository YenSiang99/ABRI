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

// OPPORTUNITIES: a business posts a need, others reply that they'd like to
// work on it, the poster picks partners from the replies, and picking starts
// the opportunity's project, whose progress everyone on it reports as a
// timeline. See model Opportunity in schema.prisma for the status ladder.
//
// Revived from the shelved Asks/Requests board in a smaller shape (the
// seeding-stage rule: the smallest version that closes the loop):
//   - a reply offers the replier THEMSELVES; no recommending a third party
//   - no tier gate, no expiry, no moderation queue, no match alerts
//   - a project exists only under an opportunity
//
// WHO MAY ACT: any account with an APPROVED claim on a business. Reads need
// only a session, so an admin with no business can still look at the board.
//
// WHO SEES WHAT:
//   - the opportunity, its poster and the project's members: any member
//   - every reply: the poster only; a replier sees their own
//   - the timeline: the project's members only

const TITLE_MAX = 120;
const DETAIL_MAX = 2000;
const MESSAGE_MAX = 1000;
const UPDATE_MAX = 2000;
// Poster included. A project is a working group, not a mailing list, and every
// update notifies everyone on it.
const MAX_PARTICIPANTS = 8;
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
  replies: {
    include: { business: { select: BUSINESS_SELECT }, attachments: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "asc" },
  },
  project: {
    include: {
      participants: { include: { business: { select: BUSINESS_SELECT } }, orderBy: { joinedAt: "asc" } },
      updates: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
    },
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
function serializeDetail(o, viewerBusinessId) {
  const isPoster = viewerBusinessId === o.postedById;
  const mine = o.replies.find((r) => r.businessId === viewerBusinessId) ?? null;
  const project = o.project;
  const isParticipant = !!project?.participants.some((p) => p.businessId === viewerBusinessId);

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
    project: project && {
      id: project.id,
      status: project.status,
      createdAt: project.createdAt,
      completedAt: project.completedAt,
      cancelledAt: project.cancelledAt,
      isParticipant,
      maxParticipants: MAX_PARTICIPANTS,
      participants: project.participants.map((p) => ({ role: p.role, joinedAt: p.joinedAt, business: withLogoUrl(p.business) })),
      updates: isParticipant
        ? project.updates.map((u) => ({
            id: u.id,
            type: u.type,
            body: u.body,
            createdAt: u.createdAt,
            author: u.author,
            authorIsYou: u.authorBusinessId === viewerBusinessId,
          }))
        : null,
    },
  };
}

// Tells every other member of a project something happened. Small by
// construction (MAX_PARTICIPANTS).
async function notifyParticipants(tx, opportunity, actorId, type) {
  const participants = await tx.projectParticipant.findMany({
    where: { project: { opportunityId: opportunity.id }, businessId: { not: actorId } },
    select: { businessId: true },
  });
  for (const p of participants) {
    await createActivityEvent(tx, { businessId: p.businessId, actorBusinessId: actorId, type, opportunityId: opportunity.id });
  }
}

// The board. ?view=
//   open    (default) — everything still taking replies, newest activity first
//   mine    — what I posted, any status
//   working — what I replied to or am on the project of, any status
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
        ? {
            postedById: { not: me },
            OR: [{ replies: { some: { businessId: me } } }, { project: { participants: { some: { businessId: me } } } }],
          }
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
          project: { select: { status: true, _count: { select: { participants: true } } } },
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
        projectStatus: o.project?.status ?? null,
        participantCount: o.project?._count.participants ?? 0,
      })),
    });
  }),
);

router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const opportunity = await loadOpportunity(req.params.id);
    res.json({ opportunity: serializeDetail(opportunity, req.account.businessId) });
  }),
);

router.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const body = req.body ?? {};
    const title = cleanText(body.title, "Title", TITLE_MAX);
    const detail = cleanText(body.detail, "Details", DETAIL_MAX);
    const category = body.category ? String(body.category) : null;
    if (category && !isValidCategory(category)) fail(400, "Pick a category from the list.");

    const created = await prisma.opportunity.create({
      data: { postedById: own.id, title, detail, category, ...cleanFacts(body) },
    });
    await notifyWatchersOfActivity(prisma, own.id, "watched_business_posted", { opportunityId: created.id });
    res.status(201).json({ opportunity: serializeDetail(await loadOpportunity(created.id), own.id) });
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
    const message = cleanText(req.body?.message, "Your message", MESSAGE_MAX);
    const price = cleanText(req.body?.price, "Price", FACT_MAX, { required: false });
    const canStart = cleanText(req.body?.canStart, "When you can start", FACT_MAX, { required: false });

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
        await tx.opportunityReply.create({
          data: { opportunityId: opportunity.id, businessId: own.id, message, price, canStart, portfolioEntryIds },
        });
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
    res.status(201).json({ opportunity: serializeDetail(await loadOpportunity(opportunity.id), own.id) });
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
    res.json({ opportunity: serializeDetail(await loadOpportunity(req.params.id), own.id) });
  }),
);

// The poster picks partners from the replies. The first pick creates the
// project (poster as owner) and moves the opportunity to in_progress; later
// picks add to it. A reply is the replier's own offer, so picking it is all
// the consent joining needs.
router.post(
  "/:id/pick",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadOpportunity(req.params.id);
    if (opportunity.postedById !== own.id) fail(403, "Only the business that posted this can pick partners.");
    if (!["open", "in_progress"].includes(opportunity.status)) fail(400, "This opportunity is finished.");

    const replyIds = Array.isArray(req.body?.replyIds) ? [...new Set(req.body.replyIds.map(String))] : [];
    if (replyIds.length === 0) fail(400, "Pick at least one reply.");
    const picked = opportunity.replies.filter((r) => replyIds.includes(r.id));
    if (picked.length !== replyIds.length) fail(400, "One of those replies isn't on this opportunity.");
    if (picked.some((r) => r.status !== "pending")) fail(400, "One of those businesses is already on the project.");

    const current = opportunity.project?.participants.length ?? 1;
    if (current + picked.length > MAX_PARTICIPANTS) {
      fail(400, `A project can have at most ${MAX_PARTICIPANTS} businesses, you included.`);
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      // Guards a double-click or two tabs: only rows still pending move.
      const moved = await tx.opportunityReply.updateMany({
        where: { id: { in: replyIds }, status: "pending" },
        data: { status: "picked", pickedAt: now },
      });
      if (moved.count !== replyIds.length) fail(409, "Those replies changed. Refresh and try again.");

      let project = opportunity.project;
      if (!project) {
        project = await tx.project.create({ data: { opportunityId: opportunity.id } });
        await tx.projectParticipant.create({ data: { projectId: project.id, businessId: own.id, role: "owner" } });
        await tx.projectUpdate.create({ data: { projectId: project.id, authorBusinessId: own.id, type: "started" } });
      }
      for (const r of picked) {
        await tx.projectParticipant.create({ data: { projectId: project.id, businessId: r.businessId, role: "partner" } });
        await tx.projectUpdate.create({ data: { projectId: project.id, authorBusinessId: r.businessId, type: "joined" } });
        await createActivityEvent(tx, {
          businessId: r.businessId,
          actorBusinessId: own.id,
          type: "opportunity_picked",
          opportunityId: opportunity.id,
        });
      }
      await tx.opportunity.update({
        where: { id: opportunity.id },
        data: { status: "in_progress", lastActivityAt: now },
      });
    });

    res.json({ opportunity: serializeDetail(await loadOpportunity(opportunity.id), own.id) });
  }),
);

async function loadActiveProjectFor(req, own) {
  const opportunity = await loadOpportunity(req.params.id);
  const project = opportunity.project;
  if (!project || !project.participants.some((p) => p.businessId === own.id)) {
    fail(403, "Only the businesses on this project can do that.");
  }
  if (project.status !== "active") fail(400, "This project is finished.");
  return opportunity;
}

// A progress report on the timeline. Any member of the project.
router.post(
  "/:id/updates",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadActiveProjectFor(req, own);
    const body = cleanText(req.body?.body, "Your update", UPDATE_MAX);

    await prisma.$transaction(async (tx) => {
      await tx.projectUpdate.create({
        data: { projectId: opportunity.project.id, authorBusinessId: own.id, type: "update", body },
      });
      await tx.opportunity.update({ where: { id: opportunity.id }, data: { lastActivityAt: new Date() } });
      await notifyParticipants(tx, opportunity, own.id, "project_update");
    });
    res.status(201).json({ opportunity: serializeDetail(await loadOpportunity(opportunity.id), own.id) });
  }),
);

// The poster marks the work done. An optional closing note goes on the
// timeline with it.
router.post(
  "/:id/complete",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadActiveProjectFor(req, own);
    if (opportunity.postedById !== own.id) fail(403, "Only the business that posted this can complete it.");
    const note = cleanText(req.body?.note, "Your note", UPDATE_MAX, { required: false });

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id: opportunity.project.id }, data: { status: "completed", completedAt: now } });
      await tx.projectUpdate.create({
        data: { projectId: opportunity.project.id, authorBusinessId: own.id, type: "completed", body: note },
      });
      await tx.opportunity.update({
        where: { id: opportunity.id },
        data: { status: "completed", closedAt: now, lastActivityAt: now },
      });
      await notifyParticipants(tx, opportunity, own.id, "project_completed");
    });
    res.json({ opportunity: serializeDetail(await loadOpportunity(opportunity.id), own.id) });
  }),
);

// The poster stops it. With no project yet this just closes the opportunity;
// with an active one it cancels the project too and tells its members.
router.post(
  "/:id/close",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await loadOwnBusiness(req);
    const opportunity = await loadOpportunity(req.params.id);
    if (opportunity.postedById !== own.id) fail(403, "Only the business that posted this can close it.");
    if (!["open", "in_progress"].includes(opportunity.status)) fail(400, "This opportunity is already finished.");

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      if (opportunity.project?.status === "active") {
        await tx.project.update({ where: { id: opportunity.project.id }, data: { status: "cancelled", cancelledAt: now } });
        await tx.projectUpdate.create({
          data: { projectId: opportunity.project.id, authorBusinessId: own.id, type: "cancelled" },
        });
        await notifyParticipants(tx, opportunity, own.id, "project_cancelled");
      }
      await tx.opportunity.update({
        where: { id: opportunity.id },
        data: { status: "closed", closedAt: now, lastActivityAt: now },
      });
    });
    res.json({ opportunity: serializeDetail(await loadOpportunity(opportunity.id), own.id) });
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
    res.status(201).json({ opportunity: serializeDetail(await loadOpportunity(req.params.id), own.id) });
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
    res.json({ opportunity: serializeDetail(await loadOpportunity(req.params.id), own.id) });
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
