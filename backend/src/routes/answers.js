import { Router } from "express";

import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { auditMember, diff } from "../lib/audit.js";
import { cleanAnswers, cleanServices, matchesFor } from "../lib/businessAnswers.js";
import { requireAuth } from "../middleware/auth.js";

// The welcome questions (lib/businessAnswers.js). The answers themselves come
// back with the account (lib/accountView.js).
const router = Router();
router.use(requireAuth);

async function ownBusiness(req) {
  const id = req.account.businessId;
  if (!id) throw Object.assign(new Error("Claim your business first."), { status: 403 });
  return prisma.business.findUniqueOrThrow({ where: { id } });
}

router.put(
  "/",
  asyncHandler(async (req, res) => {
    const own = await ownBusiness(req);
    const body = req.body ?? {};
    const data = cleanAnswers(body);
    const services = cleanServices(body);
    const answers = await prisma.$transaction(async (tx) => {
      // Their profile, so it's logged like any other edit to it.
      const changes = services && diff(own, { ...own, services }, ["services"]);
      if (changes) {
        await tx.business.update({ where: { id: own.id }, data: { services } });
        await auditMember(tx, req.account, own, "business.edited", { changes });
      }
      return tx.businessAnswers.upsert({ where: { businessId: own.id }, create: { businessId: own.id, ...data }, update: data });
    });
    res.json({ answers });
  }),
);

router.get(
  "/matches",
  asyncHandler(async (req, res) => {
    res.json({ businesses: await matchesFor(await ownBusiness(req)) });
  }),
);

export { router as answersRouter };
