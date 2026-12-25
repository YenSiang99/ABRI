import { prisma } from "../prisma.js";

// See model UpgradeRequest.

const openUpgradeRequest = (businessId) =>
  prisma.upgradeRequest.findFirst({
    where: { businessId, status: "open" },
    select: { tier: true, createdAt: true },
  });

async function requestUpgrade({ businessId, accountId, tier }) {
  await prisma.$transaction(async (tx) => {
    // Locked so two clicks can't both find no open request.
    await tx.$queryRaw`SELECT id FROM "Business" WHERE id = ${businessId} FOR NO KEY UPDATE`;
    const { count } = await tx.upgradeRequest.updateMany({
      where: { businessId, status: "open" },
      data: { tier, accountId },
    });
    if (!count) await tx.upgradeRequest.create({ data: { businessId, accountId, tier } });
  });
}

// Unawaited, like audit(), for use inside a $transaction([...]).
const closeUpgradeRequests = (client, businessId, status) =>
  client.upgradeRequest.updateMany({
    where: { businessId, status: "open" },
    data: { status, closedAt: new Date() },
  });

export { openUpgradeRequest, requestUpgrade, closeUpgradeRequests };
