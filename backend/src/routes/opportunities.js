import { notifyWatchersOfActivity } from "../lib/businessWatch.js";
import { LOGO_SELECT, withLogoUrl } from "../lib/logoUrl.js";
import { Router } from "express";

import { prisma } from "../prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { createActivityEvent } from "../lib/activityEvents.js";
import { isValidCategory } from "../lib/businessVocab.js";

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
  replies: { include: { business: { select: BUSINESS_SELECT } }, orderBy: { createdAt: "asc" } },
  project: {
    include: {
      participants: { include: { business: { select: BUSINESS_SELECT } }, orderBy: { joinedAt: "asc" } },
      updates: { include: { author: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
    },
  },
};

async function loadOpportunity(id) {
  const opportunity = await prisma.opportunity.findUnique({ where: { id }, include: DETAIL_INCLUDE });
  if (!opportunity) fail(404, "Opportunity not found.");
  return opportunity;
}

function serializeReply(r) {
  return { id: r.id, message: r.message, status: r.status, createdAt: r.createdAt, pickedAt: r.pickedAt, business: withLogoUrl(r.business) };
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

    if (!where) return res.json({ opportunities: [] });
    if (category) where = { ...where, category };

    const rows = await prisma.opportunity.findMany({
      where,
      include: {
        postedBy: { select: BUSINESS_SELECT },
        _count: { select: { replies: true } },
        replies: me ? { where: { businessId: me }, select: { status: true } } : false,
        project: { select: { status: true, _count: { select: { participants: true } } } },
      },
      orderBy: { lastActivityAt: "desc" },
      take: 100,
    });

    res.json({
      opportunities: rows.map((o) => ({
        id: o.id,
        title: o.title,
        detail: o.detail,
        category: o.category,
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
      data: { postedById: own.id, title, detail, category },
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

    try {
      await prisma.$transaction(async (tx) => {
        await tx.opportunityReply.create({ data: { opportunityId: opportunity.id, businessId: own.id, message } });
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
    const { count } = await prisma.opportunityReply.deleteMany({
      where: { opportunityId: req.params.id, businessId: own.id, status: "pending" },
    });
    if (!count) fail(400, "There's no reply of yours to withdraw. A picked reply can't be withdrawn.");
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

export { router as opportunityRouter };
