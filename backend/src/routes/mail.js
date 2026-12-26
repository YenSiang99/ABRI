import { Router } from "express";

import { prisma } from "../prisma.js";
import { GROUPS, groupOf } from "../lib/nudges.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";

// Which follow-up emails a member gets (lib/nudges.js), and the note that
// they left something unfinished.
const router = Router();

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

const NAMES = Object.keys(GROUPS);
const columns = (groups, on) => Object.fromEntries(groups.map((g) => [GROUPS[g].column, on]));

// An address that opted out before it had an account gets none of them.
async function preferencesOf(account) {
  const out = await prisma.emailOptOut.findUnique({ where: { email: account.email.toLowerCase() } });
  return Object.fromEntries(NAMES.map((g) => [g, !out && account[GROUPS[g].column]]));
}

router.get(
  "/preferences",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ preferences: await preferencesOf(req.account) });
  }),
);

router.put(
  "/preferences",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { group, on } = req.body ?? {};
    if (!NAMES.includes(group) || typeof on !== "boolean") fail(400, "Pick which emails to change.");
    const email = req.account.email.toLowerCase();
    const next = { ...(await preferencesOf(req.account)), [group]: on };
    const [account] = await prisma.$transaction([
      prisma.account.update({
        where: { id: req.account.id },
        data: Object.fromEntries(NAMES.map((g) => [GROUPS[g].column, next[g]])),
      }),
      // Turning one back on replaces the older "don't email me".
      ...(on ? [prisma.emailOptOut.deleteMany({ where: { email } })] : []),
    ]);
    res.json({ preferences: await preferencesOf(account) });
  }),
);

// They began a post or a reply, or looked at the plans; `done` when they
// cleared it themselves. Never what they wrote.
router.post(
  "/unfinished",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { kind, done } = req.body ?? {};
    if (!["post", "reply", "plan"].includes(kind)) fail(400, "Unknown kind.");
    const key = kind === "reply" ? String(req.body.key ?? "") : "";
    const where = { accountId: req.account.id, kind, key };
    if (done) {
      await prisma.unfinishedAction.deleteMany({ where });
      return res.json({ ok: true });
    }
    // Checked, so the table can only hold real opportunities.
    if (kind === "reply" && !(await prisma.opportunity.count({ where: { id: key } }))) fail(404, "Not found.");
    await prisma.unfinishedAction.upsert({
      where: { accountId_kind_key: where },
      create: where,
      update: { at: new Date() },
    });
    res.json({ ok: true });
  }),
);

// ── The "stop these emails" link ───────────────────────────────────────────
// Works signed out. Opening it changes nothing, because mail filters open
// links; the button on the page does.
const stopLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 60, message: "Too many tries. Wait a few minutes and try again." });

async function loadNudge(token) {
  const nudge = await prisma.nudge.findUnique({ where: { token: String(token) }, include: { account: true } });
  const group = nudge && groupOf(nudge.kind);
  if (!group) fail(404, "This link doesn't work any more. You can turn emails off in Settings.");
  return { account: nudge.account, group };
}

router.get(
  "/stop/:token",
  stopLimit,
  asyncHandler(async (req, res) => {
    const { account, group } = await loadNudge(req.params.token);
    res.json({ group, preferences: await preferencesOf(account) });
  }),
);

const stop = (groupsFor) =>
  asyncHandler(async (req, res) => {
    const { account, group } = await loadNudge(req.params.token);
    await prisma.account.update({ where: { id: account.id }, data: columns(groupsFor(req, group), false) });
    res.json({ ok: true });
  });

router.post("/stop/:token", stopLimit, stop((req, group) => (req.body?.all === true ? NAMES : [group])));
// Pressed in the mail app itself, which sends its own fixed form body.
router.post("/stop/:token/one-click", stopLimit, stop((req, group) => [group]));

export { router as mailRouter };
