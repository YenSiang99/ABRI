import express, { Router } from "express";
import { randomUUID } from "node:crypto";

import { prisma } from "../prisma.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { createActivityEvent } from "../lib/activityEvents.js";
import { audit, auditMember } from "../lib/audit.js";
import { canonicalService } from "../lib/serviceVocab.js";
import { UNCLAIMED } from "../lib/verificationLevels.js";
import {
  PORTFOLIO_BUSINESS_SELECT,
  PORTFOLIO_INCLUDE,
  applyExpiryIfNeeded,
  isParty,
  photosOf,
  serializePortfolioEntry,
  titleOf,
  orderedPair,
} from "../lib/portfolio.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { leaveFeedback, sidesOfWork } from "../lib/feedback.js";
import { pastWorkFor } from "../lib/pastWork.js";
import { spend } from "../lib/limits.js";
import { withLogoUrl } from "../lib/logoUrl.js";
import { deleteObject, documentStoreReady, putObject } from "../lib/documentStore.js";
import { sendStoredImage } from "../lib/imageResponse.js";
import { LOGO_CONTENT_TYPES, inspectImage } from "../lib/logoImage.js";
import { attachInvites, hasOptedOut, newInviteToken, normalizeEmail, sendInvite } from "../lib/workInvites.js";

const router = Router();

// Portfolio entries — "we worked together" records, confirmed by both sides.
//
// THE WHOLE FILE TURNS ON ONE RULE: the business that PROPOSED a portfolio entry
// can never be the one that confirms it. Every route below re-derives that
// from PortfolioEntry.proposedById rather than trusting anything the client sends,
// because a portfolio entry a business can confirm alone is a self-nomination with
// extra steps, and a self-nomination is exactly what this record must not be.

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

// The caller's own business, refused unless it is claimed.
//
// An L0 listing has no account and therefore nobody who could ever confirm,
// so a portfolio entry naming one would sit pending until it lapsed. Refusing at
// the door is the honest version of that.
async function ownBusiness(req) {
  if (!req.account.businessId) fail(400, "You need a claimed business to do this.");
  const business = await prisma.business.findUnique({ where: { id: req.account.businessId } });
  if (!business) fail(400, "You need a claimed business to do this.");
  if (business.verificationLevel === UNCLAIMED) {
    fail(400, "Your business needs to be claimed before you can log work.");
  }
  return business;
}

const auditWork = (client, req, own, entry, action) =>
  auditMember(client, req.account, own, `work.${action}`, {
    other: entry.businessAId === own.id ? entry.businessB : entry.businessA,
    about: titleOf(entry),
  });

// Loads a portfolio entry the caller is actually part of, expiry swept first.
// Returns 404 rather than 403 for one the caller has no part in: whether a
// given portfolio entry exists between two other businesses is not this caller's
// business, and a 403 would confirm it does.
async function ownPortfolioEntry(req, own) {
  const row = await prisma.portfolioEntry.findUnique({
    where: { id: req.params.id },
    include: PORTFOLIO_INCLUDE,
  });
  if (!row) fail(404, "That work record doesn't exist.");
  if (row.businessAId !== own.id && row.businessBId !== own.id) {
    fail(404, "That work record doesn't exist.");
  }
  return applyExpiryIfNeeded(row);
}

const TITLE_MAX = 80;
const NOTE_MAX = 500;
const EMAIL_SHAPE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

const cleanLine = (value) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

// Add past work. Three ways to say who it was with: a business that has
// joined (businessId), a listing nobody has claimed yet (businessId plus
// inviteEmail), or one ABRI has never heard of (inviteName plus inviteEmail).
// The last two are asked by email, and have to join and claim before they can
// confirm.
router.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const { businessId, service, note, occurredOn, serviceProvidedById } = req.body ?? {};

    const title = cleanLine(req.body?.title);
    if (!title) fail(400, "Give the job a title.");
    if (title.length > TITLE_MAX) fail(400, `Keep the title to ${TITLE_MAX} characters or fewer.`);
    if (typeof note === "string" && note.trim().length > NOTE_MAX) {
      fail(400, `Keep the details to ${NOTE_MAX} characters or fewer.`);
    }

    const inviteName = cleanLine(req.body?.inviteName);
    if (!businessId && !inviteName) fail(400, "Say which business you worked with.");
    if (businessId === own.id) fail(400, "You can't log working with yourself.");
    let other = null;
    if (businessId) {
      other = await prisma.business.findUnique({ where: { id: businessId } });
      if (!other) fail(404, "Business not found.");
    }

    // Nobody there to agree yet, so ask them by email.
    const inviting = !other || other.verificationLevel === UNCLAIMED;
    const email = normalizeEmail(req.body?.inviteEmail);
    if (inviting) {
      if (inviteName.length > 120) fail(400, "That business name is too long.");
      if (!EMAIL_SHAPE.test(email) || email.length > 200) fail(400, "Add their email, so we can ask them to confirm.");
      if (await prisma.account.findFirst({ where: { businessId: own.id, email } })) {
        fail(400, "That's your own email. Use the other business's.");
      }
      if (await hasOptedOut(email)) fail(400, "This person asked not to get invitations from ABRI. Try another email.");
    }

    // Validated against the catalogue, not accepted as typed: a service
    // nothing else can hold is a row that can never appear in an aggregate.
    let canonical = null;
    if (service !== undefined && service !== null && service !== "") {
      canonical = canonicalService(service);
      if (!canonical) fail(400, `"${service}" isn't a service we can record work against.`);
    }

    // WHO DID THE WORK. It decides who a service is credited to and which side
    // each is on for feedback. The other business when nobody says, and never
    // a third one. On an invitation to a business with no row yet, null means
    // "they did it" and is filled in when they join (lib/workInvites.js).
    if (serviceProvidedById && ![own.id, other?.id].includes(serviceProvidedById)) {
      fail(400, "Only the two businesses on a piece of work can have delivered it.");
    }
    const provider = serviceProvidedById ?? (canonical || inviting ? (other?.id ?? null) : null);

    // Month precision, normalised to the first of the month. See the column
    // comment: a false day-level precision invites disputes about the day.
    const when = new Date(occurredOn);
    if (!occurredOn || Number.isNaN(when.getTime())) fail(400, "Say roughly when the work happened.");
    const month = new Date(Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), 1));
    // A month in the future is not a record of work, it is a plan.
    const thisMonth = new Date();
    if (month > new Date(Date.UTC(thisMonth.getUTCFullYear(), thisMonth.getUTCMonth(), 1))) {
      fail(400, "That month hasn't happened yet.");
    }

    const { entry, emailIt } = await prisma.$transaction(async (tx) => {
      // One email covers every job waiting on the same inbox: joining from it
      // brings them all in.
      const emailIt =
        inviting &&
        !(await tx.portfolioEntry.findFirst({
          where: { proposedById: own.id, inviteEmail: email, status: "pending", inviteSentAt: { not: null } },
          select: { id: true },
        }));
      const entry = await tx.portfolioEntry.create({
        data: {
          ...(other ? orderedPair(own.id, other.id) : { businessAId: own.id }),
          proposedById: own.id,
          title,
          service: canonical,
          serviceProvidedById: provider,
          note: typeof note === "string" && note.trim() ? note.trim() : null,
          occurredOn: month,
          ...(inviting
            ? {
                inviteName: other?.name ?? inviteName,
                inviteEmail: email,
                inviteToken: newInviteToken(),
                inviteSentAt: emailIt ? new Date() : null,
              }
            : {}),
        },
        include: PORTFOLIO_INCLUDE,
      });
      // The name they typed, never the address.
      await auditMember(tx, req.account, own, emailIt ? "work.invited" : "work.added", {
        other,
        about: title,
        changes: inviting && !other ? { invited: [null, inviteName] } : null,
      });
      if (emailIt) await spend(tx, own, "workInvites", entry.id);
      if (!inviting) {
        await createActivityEvent(tx, { businessId: other.id, actorBusinessId: own.id, type: "portfolio_proposed" });
      }
      return { entry, emailIt };
    });

    if (inviting) {
      // That person may be on ABRI already, under another business: then it's
      // in their Inbox too. Not said to the member, who only knows an address.
      const joined = await prisma.account.findFirst({
        where: { email, emailVerified: true, claimStatus: "approved", businessId: { not: null } },
        include: { business: true },
      });
      if (joined) await attachInvites(joined.business, { email });
    }
    if (emailIt) await sendInvite(entry, own.name);

    res.status(201).json({ entry: serializePortfolioEntry(entry, own.id) });
  }),
);

// A profile's past work. Public, like the profile.
router.get(
  "/for/:businessId",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params;
    const isOwner = req.account?.businessId === businessId && req.account.claimStatus === "approved";
    res.json(await pastWorkFor(businessId, isOwner));
  }),
);

// Work they hired for, confirmed in the last 30 days with no feedback yet: the
// Inbox asks for it. After that it stops asking; the job itself still takes it.
const ASK_FEEDBACK_MS = 30 * 24 * 60 * 60 * 1000;
router.get(
  "/feedback/waiting",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const rows = await prisma.portfolioEntry.findMany({
      where: {
        status: "confirmed",
        confirmedAt: { gte: new Date(Date.now() - ASK_FEEDBACK_MS) },
        OR: [{ businessAId: own.id }, { businessBId: own.id }],
        serviceProvidedById: { not: own.id },
        feedback: { none: { fromBusinessId: own.id } },
        // Told ABRI it went wrong: don't ask what went well.
        NOT: [
          { hiddenFor: { has: own.id } },
          { opportunity: { is: { problemReports: { some: { fromBusinessId: own.id } } } } },
        ],
      },
      include: PORTFOLIO_INCLUDE,
      orderBy: { confirmedAt: "desc" },
    });
    res.json({
      jobs: rows.map((e) => {
        const { other } = sidesOfWork(e, own.id);
        return {
          id: e.id,
          opportunityId: e.opportunityId,
          title: titleOf(e),
          confirmedAt: e.confirmedAt,
          business: withLogoUrl(other),
        };
      }),
    });
  }),
);

// ── The link in an invitation email ────────────────────────────────────────
// Whoever holds the token was sent it, or was handed it by whoever was. It
// shows the job, says no, and stops the emails. Saying yes takes an account.
const inviteLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 60, message: "Too many tries. Wait a few minutes and try again." });

async function loadInvite(token) {
  const row = await prisma.portfolioEntry.findUnique({
    where: { inviteToken: token },
    include: { ...PORTFOLIO_INCLUDE, proposedBy: { select: PORTFOLIO_BUSINESS_SELECT } },
  });
  if (!row) fail(404, "This link doesn't work any more.");
  return { ...row, ...(await applyExpiryIfNeeded(row)), proposedBy: row.proposedBy };
}

router.get(
  "/invite/:token",
  inviteLimit,
  asyncHandler(async (req, res) => {
    const row = await loadInvite(req.params.token);
    const other = row.businessAId === row.proposedById ? row.businessB : row.businessA;
    res.json({
      invite: {
        status: row.status,
        title: titleOf(row),
        service: row.service,
        note: row.note,
        occurredOn: row.occurredOn,
        inviteName: row.inviteName,
        from: withLogoUrl(row.proposedBy),
        // Their listing, already here and waiting to be claimed.
        listingId: other?.verificationLevel === UNCLAIMED ? other.id : null,
      },
    });
  }),
);

// Opened while logged in: it goes to that business, to answer in its Inbox.
router.post(
  "/invite/:token/attach",
  inviteLimit,
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const row = await loadInvite(req.params.token);
    if (row.proposedById === own.id) fail(400, "This is your own invitation. The other business has to open it.");
    if (row.status === "pending") await attachInvites(own, { token: req.params.token });
    const now = await prisma.portfolioEntry.findUnique({ where: { id: row.id } });
    if (!isParty(now, own.id)) fail(409, "Another business has already answered this.");
    res.json({ id: row.id, status: now.status });
  }),
);

// "Not us", from the link, without joining.
router.post(
  "/invite/:token/decline",
  inviteLimit,
  asyncHandler(async (req, res) => {
    const row = await loadInvite(req.params.token);
    if (row.status !== "pending") fail(409, "This has already been answered.");
    await declineEntry(row, null, (tx) =>
      audit(tx, { actor: "guest", action: "work.declined", business: row.proposedBy, about: titleOf(row) }),
    );
    res.json({ ok: true });
  }),
);

router.post(
  "/invite/:token/stop",
  inviteLimit,
  asyncHandler(async (req, res) => {
    const { inviteEmail: email } = await loadInvite(req.params.token);
    await prisma.emailOptOut.upsert({ where: { email }, create: { email }, update: {} });
    res.json({ ok: true });
  }),
);

// Confirm. The counterparty's move, and never the proposer's.
router.post(
  "/:id/confirm",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const entry = await ownPortfolioEntry(req, own);

    if (entry.proposedById === own.id) {
      fail(403, "The other business has to confirm this one.");
    }
    if (entry.status !== "pending") {
      fail(409, `This work record is already ${entry.status}.`);
    }

    const [updated] = await prisma.$transaction([
      prisma.portfolioEntry.update({
        where: { id: entry.id },
        data: { status: "confirmed", confirmedAt: new Date(), lastActionAt: new Date() },
        include: PORTFOLIO_INCLUDE,
      }),
      createActivityEvent(prisma, {
        businessId: entry.proposedById,
        actorBusinessId: own.id,
        type: "portfolio_confirmed",
      }),
      auditWork(prisma, req, own, entry, "confirmed"),
    ]);

    res.json({ entry: serializePortfolioEntry(updated, own.id) });
  }),
);

// Only the proposer is told. On an invitation they learn that the answer was
// no, not which business holds that inbox.
// `log(client)` is the activity entry, saved with it.
async function declineEntry(entry, byId, log) {
  const [updated] = await prisma.$transaction([
    prisma.portfolioEntry.update({
      where: { id: entry.id },
      data: { status: "declined", lastActionAt: new Date() },
      include: PORTFOLIO_INCLUDE,
    }),
    createActivityEvent(prisma, {
      businessId: entry.proposedById,
      actorBusinessId: entry.inviteToken ? null : byId,
      type: "portfolio_declined",
    }),
    log(prisma),
  ]);
  return updated;
}

// Decline. TERMINAL AND PRIVATE — see the status comment on the model. Only
// the proposer is told, and the row is shown to nobody and counted nowhere.
router.post(
  "/:id/decline",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const entry = await ownPortfolioEntry(req, own);

    if (entry.proposedById === own.id) {
      fail(403, "You proposed this one — withdraw it instead.");
    }
    if (entry.status !== "pending") {
      fail(409, `This work record is already ${entry.status}.`);
    }

    const updated = await declineEntry(entry, own.id, (tx) => auditWork(tx, req, own, entry, "declined"));
    res.json({ entry: serializePortfolioEntry(updated, own.id) });
  }),
);

// Withdraw. The proposer's move, while it is still pending.
//
// Deleted rather than moved to "cancelled": a proposal nobody answered is not
// a fact about the relationship, and keeping it would leave the counterparty's
// Inbox history full of things that never happened. A lapse is different —
// that one is written as "cancelled" because the clock, not a person, ended it.
router.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const entry = await ownPortfolioEntry(req, own);

    if (entry.proposedById !== own.id) {
      fail(403, "Only the business that proposed this can withdraw it.");
    }
    if (entry.status !== "pending") {
      fail(409, `This work record is already ${entry.status}.`);
    }

    await prisma.$transaction([
      prisma.portfolioEntry.delete({ where: { id: entry.id } }),
      auditWork(prisma, req, own, entry, "withdrawn"),
    ]);
    for (const p of entry.photos) await deleteObject(p.storageKey).catch((err) => console.error("[workPhoto]", err.message));
    res.json({ ok: true });
  }),
);

// How it went, from the business that hired: see leaveFeedback.
router.post(
  "/:id/feedback",
  requireAuth,
  rateLimit({ windowMs: 10 * 60 * 1000, max: 20, message: "Too many tries. Wait a few minutes and try again." }),
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const entry = await ownPortfolioEntry(req, own);
    if (entry.status !== "confirmed") fail(400, "Feedback opens once the other business confirms the work.");
    const result = await leaveFeedback({ entry, business: own, account: req.account, body: req.body });
    res.status(result.toneIssue ? 200 : 201).json(result);
  }),
);

// Off your own profile, or back on it. The other side's is theirs to decide.
for (const [path, hide] of [["hide", true], ["show", false]]) {
  router.post(
    `/:id/${path}`,
    requireAuth,
    asyncHandler(async (req, res) => {
      const own = await ownBusiness(req);
      const entry = await ownPortfolioEntry(req, own);
      if (entry.status !== "confirmed") fail(400, "This isn't on your profile.");
      if (entry.hiddenFor.includes(own.id) !== hide) {
        const rest = entry.hiddenFor.filter((id) => id !== own.id);
        await prisma.$transaction([
          prisma.portfolioEntry.update({
            where: { id: entry.id },
            data: { hiddenFor: hide ? [...rest, own.id] : rest },
          }),
          auditWork(prisma, req, own, entry, hide ? "hidden" : "shown"),
        ]);
      }
      res.json({ ok: true });
    }),
  );
}

// Pictures of the job: up to four from each side, on that side's own profile.
const PHOTOS_MAX = 4;
const PHOTO_MAX_BYTES = 1024 * 1024;

router.post(
  "/:id/photos",
  requireAuth,
  rateLimit({ windowMs: 10 * 60 * 1000, max: 40, message: "Too many uploads. Wait a few minutes and try again." }),
  express.raw({ type: () => true, limit: PHOTO_MAX_BYTES }),
  asyncHandler(async (req, res) => {
    if (!documentStoreReady()) fail(503, "Photo upload isn't set up yet. Please try again later.");
    const own = await ownBusiness(req);
    const entry = await ownPortfolioEntry(req, own);
    if (!["pending", "confirmed"].includes(entry.status)) fail(400, "You can't add photos to this job.");
    const full = () => fail(400, `You can add up to ${PHOTOS_MAX} photos.`);
    if (photosOf(entry, own.id).length >= PHOTOS_MAX) full();
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    const info = buf ? inspectImage(buf) : null;
    if (!info || !["png", "jpg", "webp"].includes(info.ext)) fail(400, "Add a JPG, PNG or WebP photo.");

    const id = randomUUID();
    const storageKey = `work/${entry.id}/${id}.${info.ext}`;
    await putObject(storageKey, buf, LOGO_CONTENT_TYPES[info.ext]);
    try {
      await prisma.$transaction(async (tx) => {
        // Queues two uploads at once, so both can't take the last place.
        await tx.$queryRaw`SELECT id FROM "PortfolioEntry" WHERE id = ${entry.id} FOR UPDATE`;
        if ((await tx.workPhoto.count({ where: { entryId: entry.id, businessId: own.id } })) >= PHOTOS_MAX) full();
        await tx.workPhoto.create({ data: { id, entryId: entry.id, businessId: own.id, storageKey } });
      });
    } catch (err) {
      await deleteObject(storageKey).catch(() => {});
      throw err;
    }
    res.status(201).json({ photo: { id, url: `/portfolio/photos/${id}` } });
  }),
);

router.delete(
  "/photos/:photoId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const photo = await prisma.workPhoto.findUnique({ where: { id: req.params.photoId } });
    if (!photo || photo.businessId !== own.id) fail(404, "Photo not found.");
    await prisma.workPhoto.delete({ where: { id: photo.id } });
    await deleteObject(photo.storageKey).catch((err) => console.error("[workPhoto]", err.message));
    res.json({ ok: true });
  }),
);

// Public once the job is on that business's profile; before that, only the
// two businesses on it.
router.get(
  "/photos/:photoId",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const photo = await prisma.workPhoto.findUnique({ where: { id: req.params.photoId }, include: { entry: true } });
    const open = photo && photo.entry.status === "confirmed" && !photo.entry.hiddenFor.includes(photo.businessId);
    const party =
      photo && req.account?.claimStatus === "approved" && isParty(photo.entry, req.account.businessId);
    if (!open && !party) return res.status(404).end();
    // Short, because a photo can be removed or taken off the profile.
    await sendStoredImage(res, photo.storageKey, open ? "public, max-age=3600" : "private, no-store");
  }),
);

// The caller's own, both directions. `?status=` narrows; without it every
// status the caller is party to comes back, because their own declined and
// lapsed rows are theirs to see even though nobody else's are.
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const { status } = req.query;

    const rows = await prisma.portfolioEntry.findMany({
      where: {
        OR: [{ businessAId: own.id }, { businessBId: own.id }],
        ...(status ? { status } : {}),
      },
      include: PORTFOLIO_INCLUDE,
      orderBy: [{ lastActionAt: "desc" }, { id: "desc" }],
    });

    // Swept on read, the same shape routes/endorsements.js uses:
    // there is no cron, so the list read is where a lapse gets noticed.
    const swept = await Promise.all(rows.map(applyExpiryIfNeeded));
    res.json({ entries: swept.map((e) => serializePortfolioEntry(e, own.id)) });
  }),
);

export { router as portfolioRouter };
