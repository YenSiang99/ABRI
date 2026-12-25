import { Router } from "express";

import { prisma } from "../prisma.js";
import { optionalAuth, requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { LOGO_SELECT, withLogoUrl } from "../lib/logoUrl.js";

// REVIEWS: a client's stars and comment on one finished job (model Review).
// Written from the opportunity (POST /opportunities/:id/review); read here, on
// the reviewed business's profile, and reported here.

const router = Router();
const REPORT_REASONS = new Set(["unfair", "abusive", "not_our_work", "other"]);

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

// GET /reviews?businessId= — a business's published reviews, newest first,
// with the count and the average. Public, like the profile they sit on.
router.get(
  "/",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const businessId = typeof req.query.businessId === "string" ? req.query.businessId : "";
    if (!businessId) fail(400, "Which business?");
    const where = { toBusinessId: businessId, status: "published" };
    const [rows, stats] = await Promise.all([
      prisma.review.findMany({
        where,
        include: {
          fromBusiness: { select: { id: true, name: true, category: true, verificationLevel: true, ...LOGO_SELECT } },
          opportunity: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.review.aggregate({ where, _count: true, _avg: { rating: true } }),
    ]);
    const isReviewed = req.account?.businessId === businessId && req.account?.claimStatus === "approved";
    res.json({
      count: stats._count,
      average: stats._avg.rating ? Math.round(stats._avg.rating * 10) / 10 : null,
      reviews: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt,
        job: r.opportunity.title,
        fromBusiness: withLogoUrl(r.fromBusiness),
        // Only the reviewed business may report, once.
        canReport: isReviewed && !r.reportedAt,
        reported: isReviewed && !!r.reportedAt,
      })),
    });
  }),
);

// The reviewed business reports a review to ABRI's admins. It stays up while
// they look: hiding on report would let any business hide any review.
router.post(
  "/:id/report",
  requireAuth,
  asyncHandler(async (req, res) => {
    const review = await prisma.review.findUnique({ where: { id: req.params.id } });
    if (!review || review.status !== "published") fail(404, "Review not found.");
    if (req.account.businessId !== review.toBusinessId || req.account.claimStatus !== "approved") {
      fail(403, "Only the business that was reviewed can report this.");
    }
    if (review.reportedAt) fail(409, "You've already reported this review.");
    const reason = String(req.body?.reason ?? "");
    if (!REPORT_REASONS.has(reason)) fail(400, "Pick a reason.");
    await prisma.review.update({ where: { id: review.id }, data: { reportedAt: new Date(), reportReason: reason } });
    res.json({ ok: true });
  }),
);

export { router as reviewRouter };
