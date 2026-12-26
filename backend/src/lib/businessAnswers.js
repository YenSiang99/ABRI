import { prisma } from "../prisma.js";
import { isValidCategory } from "./businessVocab.js";
import { normalizeBusinessEdit } from "./contactFields.js";
import { LOGO_SELECT, withLogoUrl } from "./logoUrl.js";
import { CLAIMED, SSM_VERIFIED, verificationLevelsAtOrAbove } from "./verificationLevels.js";

// THE WELCOME QUESTIONS: what a member tells us about their business the first
// time they open the app (frontend pages/app/Welcome.jsx). All optional, all
// taps. What each answer is for:
//
//   category    what they say they are. NOT written to Business.category: that
//               decides where they're listed, so an admin changes it, and the
//               admin's Members page shows where the two differ.
//   services    not kept here; it goes on their public profile.
//   teamSize, sellsTo   to understand who is on ABRI
//   goals       what they're offered to do first
//   lookingFor  the kinds of business suggested to them
//
// PRIVATE: only the business itself and ABRI see the answers. Never add them
// to anything another member can read, reasons for a suggestion included.
//
// The words for these are in frontend/src/lib/welcome.js; keep the keys in step.
const TEAM_SIZES = ["solo", "2-10", "11-50", "51-200", "200+"];
const SELLS_TO = ["businesses", "consumers", "government"];
const GOALS = ["customers", "suppliers", "trust", "check", "network"];
const LOOKING_FOR_MAX = 5;

function fail(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function listOf(value, allowed, max = Infinity) {
  if (!Array.isArray(value)) fail("Pick from the list.");
  const picked = [...new Set(value)];
  if (!picked.every(allowed)) fail("Pick from the list.");
  if (picked.length > max) fail(`Pick up to ${max}.`);
  return picked;
}

// Only the fields sent, so each step can save on its own.
function cleanAnswers(body) {
  const data = {};
  if (body.category !== undefined) {
    if (body.category !== null && !isValidCategory(body.category)) fail("Pick a category from the list.");
    data.category = body.category;
  }
  if (body.teamSize !== undefined) {
    if (body.teamSize !== null && !TEAM_SIZES.includes(body.teamSize)) fail("Pick from the list.");
    data.teamSize = body.teamSize;
  }
  if (body.sellsTo !== undefined) data.sellsTo = listOf(body.sellsTo, (v) => SELLS_TO.includes(v));
  if (body.goals !== undefined) data.goals = listOf(body.goals, (v) => GOALS.includes(v));
  if (body.lookingFor !== undefined) data.lookingFor = listOf(body.lookingFor, isValidCategory, LOOKING_FOR_MAX);
  // Finished or skipped: either way it isn't shown by itself again.
  if (body.done === true) data.doneAt = new Date();
  return data;
}

// The services they picked, checked the same way as an edit on their profile.
function cleanServices(body) {
  if (body.services === undefined) return null;
  const { data, error } = normalizeBusinessEdit({ services: body.services });
  if (error) fail(error);
  return data.services;
}

// Members worth meeting, best first: the kinds they're looking for, taking
// turns with members looking for their kind, so a common kind (every law firm
// on ABRI) can't push out the few who asked for them. Empty when nobody fits.
async function matchesFor(business, limit = 12) {
  const answers = await prisma.businessAnswers.findUnique({ where: { businessId: business.id } });
  if (!answers) return [];
  const kinds = [...new Set([business.category, answers.category].filter(Boolean))];
  const members = (where) =>
    prisma.business.findMany({
      where: {
        id: { not: business.id },
        verificationLevel: { in: verificationLevelsAtOrAbove(CLAIMED) },
        accounts: { some: { claimStatus: "approved" } },
        ...where,
      },
      select: { id: true, name: true, category: true, location: true, verificationLevel: true, ...LOGO_SELECT },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  const [wanted, wantThem] = await Promise.all([
    members({ category: { in: answers.lookingFor } }),
    members({ answers: { is: { lookingFor: { hasSome: kinds } } } }),
  ]);
  const inBoth = new Set(wantThem.map((b) => b.id).filter((id) => wanted.some((b) => b.id === id)));
  const score = (b) =>
    (inBoth.has(b.id) ? 4 : 0) +
    (b.location === business.location ? 2 : 0) +
    (verificationLevelsAtOrAbove(SSM_VERIFIED).includes(b.verificationLevel) ? 1 : 0);
  // Best first, then one of each kind before a second of any.
  const best = (rows) => {
    const seen = new Map();
    return rows
      .sort((x, y) => score(y) - score(x))
      .map((b) => {
        const turn = seen.get(b.category) ?? 0;
        seen.set(b.category, turn + 1);
        return { b, turn };
      })
      .sort((x, y) => x.turn - y.turn)
      .map(({ b }) => b);
  };
  const [first, second] = [best(wanted), best(wantThem.filter((b) => !inBoth.has(b.id)))];
  const picked = [];
  for (let i = 0; i < limit; i++) picked.push(...[first[i], second[i]].filter(Boolean));
  return picked.slice(0, limit).map(withLogoUrl);
}

// Everybody's answers added up, and the latest, for the admin's Members page.
async function answersOverview() {
  const [rows, members] = await Promise.all([
    prisma.businessAnswers.findMany({
      include: { business: { select: { id: true, name: true, category: true, location: true } } },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.account.count({ where: { isAdmin: false, claimStatus: "approved", businessId: { not: null } } }),
  ]);
  const answered = rows.filter((r) => r.category || r.teamSize || r.sellsTo.length || r.goals.length || r.lookingFor.length);
  const tally = (pick) => {
    const counts = new Map();
    for (const r of answered) for (const v of [pick(r)].flat().filter(Boolean)) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
  };
  return {
    members,
    answered: answered.length,
    totals: Object.fromEntries(["goals", "lookingFor", "teamSize", "sellsTo", "category"].map((k) => [k, tally((r) => r[k])])),
    latest: answered.slice(0, 100).map(({ business, category, teamSize, sellsTo, goals, lookingFor, updatedAt }) => ({
      business, category, teamSize, sellsTo, goals, lookingFor, updatedAt,
      // They say they're something other than what they're listed as.
      differs: Boolean(category && category !== business.category),
    })),
  };
}

export { answersOverview, cleanAnswers, cleanServices, matchesFor };
