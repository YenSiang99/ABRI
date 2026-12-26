import { randomBytes } from "node:crypto";

import { prisma } from "../prisma.js";
import { createActivityEvent } from "./activityEvents.js";
import { orderedPair } from "./connections.js";
import { sendWorkInviteEmail } from "./mailer.js";

// PAST WORK WITH A BUSINESS THAT ISN'T ON ABRI YET. The member types its name
// and an email; we write to that address once, and remind once a week later.
// Whoever opens the link has to join and claim a business before they can
// confirm, and the record then carries THAT business's name, not the one the
// member typed. So entering a friend's address can't produce a famous client.

const DAY = 24 * 60 * 60 * 1000;
const REMIND_AFTER_DAYS = 7;
const INVITE_EXPIRY_DAYS = 30;

const normalizeEmail = (value) => String(value ?? "").trim().toLowerCase();
const newInviteToken = () => randomBytes(24).toString("base64url");
const inviteLink = (token) => `${process.env.FRONTEND_URL}/work/${token}`;

const hasOptedOut = async (email) => Boolean(await prisma.emailOptOut.findUnique({ where: { email } }));

const sendInvite = (entry, fromName, { reminder = false } = {}) =>
  sendWorkInviteEmail({ to: entry.inviteEmail, fromName, link: inviteLink(entry.inviteToken), reminder });

// Points every open invitation sent to this address, and any naming this
// listing, at the business that has now joined. Called when a claim is
// approved, and when a member opens the link while logged in.
async function attachInvites(business, { email = null, token = null } = {}) {
  const or = [{ businessAId: business.id }, { businessBId: business.id }];
  if (email) or.push({ inviteEmail: normalizeEmail(email) });
  if (token) {
    // Everything that member asked the same inbox, not just this one job.
    const row = await prisma.portfolioEntry.findUnique({ where: { inviteToken: token } });
    if (row) or.push({ inviteEmail: row.inviteEmail, proposedById: row.proposedById });
  }
  const rows = await prisma.portfolioEntry.findMany({
    where: { status: "pending", inviteToken: { not: null }, proposedById: { not: business.id }, OR: or },
    include: { businessA: { select: { verificationLevel: true } }, businessB: { select: { verificationLevel: true } } },
  });
  for (const row of rows) {
    const otherIsA = row.businessBId === row.proposedById;
    const otherId = otherIsA ? row.businessAId : row.businessBId;
    const already = otherId === business.id;
    // It names somebody else who has since joined: theirs to answer.
    if (otherId && !already && (otherIsA ? row.businessA : row.businessB).verificationLevel !== "L0") continue;
    await prisma.$transaction(async (tx) => {
      // Told once: the first time this business gets it.
      const told = await tx.activityEvent.count({
        where: { businessId: business.id, actorBusinessId: row.proposedById, type: "portfolio_proposed", createdAt: { gte: row.createdAt } },
      });
      if (!already) {
        await tx.portfolioEntry.update({
          where: { id: row.id },
          data: { ...orderedPair(row.proposedById, business.id), lastActionAt: new Date() },
        });
        // Not the proposer means "they did it": unnamed (null) until now, or
        // the unclaimed listing.
        if (row.serviceProvidedById !== row.proposedById) {
          await tx.portfolioEntry.update({ where: { id: row.id }, data: { serviceProvidedById: business.id } });
        }
      }
      if (!told) {
        await createActivityEvent(tx, { businessId: business.id, actorBusinessId: row.proposedById, type: "portfolio_proposed" });
      }
    });
  }
  return rows.length;
}

// One reminder, a week in. Run by the hourly sweep (lib/membershipExpiry.js).
async function sendWorkInviteReminders(now = new Date()) {
  const rows = await prisma.portfolioEntry.findMany({
    where: {
      status: "pending",
      // Only the job the first email was about (POST /portfolio).
      inviteSentAt: { lte: new Date(now.getTime() - REMIND_AFTER_DAYS * DAY), gt: new Date(now.getTime() - INVITE_EXPIRY_DAYS * DAY) },
      inviteRemindedAt: null,
    },
    include: {
      proposedBy: { select: { name: true } },
      businessA: { select: { id: true, verificationLevel: true } },
      businessB: { select: { id: true, verificationLevel: true } },
    },
  });
  let sent = 0;
  for (const row of rows) {
    // Written before sending, so a crash costs one reminder, not one an hour.
    const { count } = await prisma.portfolioEntry.updateMany({
      where: { id: row.id, inviteRemindedAt: null },
      data: { inviteRemindedAt: now },
    });
    const other = row.businessA.id === row.proposedById ? row.businessB : row.businessA;
    // Already on ABRI: it's in their Inbox.
    if (!count || (other && other.verificationLevel !== "L0") || (await hasOptedOut(row.inviteEmail))) continue;
    await sendInvite(row, row.proposedBy.name, { reminder: true });
    sent += 1;
  }
  return sent;
}

export { INVITE_EXPIRY_DAYS, attachInvites, hasOptedOut, inviteLink, newInviteToken, normalizeEmail, sendInvite, sendWorkInviteReminders };
