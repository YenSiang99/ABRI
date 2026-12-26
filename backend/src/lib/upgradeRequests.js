import { prisma } from "../prisma.js";
import { auditMember } from "./audit.js";

// See model UpgradeRequest.

const openUpgradeRequest = (businessId) =>
  prisma.upgradeRequest.findFirst({
    where: { businessId, status: "open" },
    select: { tier: true, createdAt: true },
  });

async function requestUpgrade({ business, account, tier }) {
  const businessId = business.id;
  const accountId = account.id;
  await prisma.$transaction(async (tx) => {
    // Locked so two clicks can't both find no open request.
    await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${businessId} FOR NO KEY UPDATE`;
    const open = await tx.upgradeRequest.findFirst({ where: { businessId, status: "open" } });
    if (open) await tx.upgradeRequest.update({ where: { id: open.id }, data: { tier, accountId } });
    else await tx.upgradeRequest.create({ data: { businessId, accountId, tier } });
    // Pressing it again for the same plan isn't news.
    if (open?.tier !== tier) {
      await auditMember(tx, account, business, "plan.requested", { changes: { requestedPlan: [open?.tier ?? null, tier] } });
    }
  });
}

// Unawaited, like audit(), for use inside a $transaction([...]).
const closeUpgradeRequests = (client, businessId, status) =>
  client.upgradeRequest.updateMany({
    where: { businessId, status: "open" },
    data: { status, closedAt: new Date() },
  });

export { openUpgradeRequest, requestUpgrade, closeUpgradeRequests };
