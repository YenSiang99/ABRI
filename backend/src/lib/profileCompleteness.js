import { Prisma } from "@prisma/client";

// PROFILE COMPLETENESS: one score out of 100, used twice.
//   - the directory's browse order (lib/directoryOrder.js): fuller profiles
//     sort higher within their band
//   - the owner's Profile page: the checklist that tells them what to add
//
// ONE LIST, TWO FORMS. Each check is written once as a JS test (for the
// checklist) and once as SQL (for the nightly ordering UPDATE), side by side,
// so the score an owner sees is the score the directory sorts on. Change one,
// change its twin.
//
// THE WEIGHTS, agreed 14 Dec 2026. Logo is the heaviest because it is the
// biggest visible difference on a directory card and the only image a
// listing has. Description and services only ever come from an owner, so
// they mark a cared-for profile. Contact and location fields are what the
// seed data already carries for most listings, so they lift an unclaimed
// listing from "basic" to "good" but not to "strong" on their own.

const filled = (v) => typeof v === "string" && v.trim() !== "";

const CHECKS = [
  {
    key: "logo",
    label: "Add your logo",
    points: 30,
    test: (b) => Boolean(b.logoKey),
    sql: Prisma.sql`"logoKey" IS NOT NULL`,
  },
  {
    key: "description",
    label: "Describe your business (at least 40 characters)",
    points: 15,
    test: (b) => filled(b.description) && b.description.trim().length >= 40,
    sql: Prisma.sql`length(trim(coalesce(description, ''))) >= 40`,
  },
  {
    key: "services",
    label: "List the services you offer",
    points: 10,
    test: (b) => Array.isArray(b.services) && b.services.length > 0,
    sql: Prisma.sql`cardinality(services) > 0`,
  },
  {
    key: "phone",
    label: "Add a phone or WhatsApp number",
    points: 10,
    test: (b) => filled(b.phone) || filled(b.whatsapp),
    sql: Prisma.sql`(coalesce(trim(phone), '') <> '' OR coalesce(trim(whatsapp), '') <> '')`,
  },
  {
    key: "website",
    label: "Add your website",
    points: 10,
    test: (b) => filled(b.website),
    sql: Prisma.sql`coalesce(trim(website), '') <> ''`,
  },
  {
    key: "email",
    label: "Add a contact email",
    points: 5,
    test: (b) => filled(b.email),
    sql: Prisma.sql`coalesce(trim(email), '') <> ''`,
  },
  {
    key: "address",
    label: "Add your address",
    // 10, not 5 + 5 for a map pin: the pin comes from the seed data, an
    // owner can't set it, and it clears when they correct their address
    // (see tests/map-pin.mjs), so scoring it would punish the correction.
    points: 10,
    test: (b) => filled(b.address),
    sql: Prisma.sql`coalesce(trim(address), '') <> ''`,
  },
  {
    key: "openingHours",
    label: "Add your opening hours",
    points: 5,
    test: (b) => filled(b.openingHours),
    sql: Prisma.sql`coalesce(trim("openingHours"), '') <> ''`,
  },
  {
    key: "social",
    label: "Link a social profile",
    points: 5,
    test: (b) => [b.facebook, b.instagram, b.linkedin, b.tiktok].some(filled),
    sql: Prisma.sql`(coalesce(trim(facebook), '') <> '' OR coalesce(trim(instagram), '') <> '' OR coalesce(trim(linkedin), '') <> '' OR coalesce(trim(tiktok), '') <> '')`,
  },
];

// Tiers the directory sorts by. "strong" is roughly "has a logo and the
// basics"; "good" is the basics; "basic" is a name and not much else.
const STRONG = 50;
const GOOD = 25;

function profileCompleteness(business) {
  const items = CHECKS.map((c) => ({ key: c.key, label: c.label, points: c.points, done: c.test(business) }));
  const score = items.reduce((sum, i) => sum + (i.done ? i.points : 0), 0);
  return {
    score,
    tier: score >= STRONG ? "strong" : score >= GOOD ? "good" : "basic",
    items,
  };
}

// What the OWNER is shown: a percentage and what's still missing, biggest
// gap first. No points, no tiers, no mention of the directory weights,
// agreed 14 Dec 2026: the aim is a profile that feels unfinished until it is
// finished, not a system to optimise. The weights stay on the server.
function ownerCompleteness(business) {
  const { score, items } = profileCompleteness(business);
  return {
    percent: score,
    missing: items
      .filter((i) => !i.done)
      .sort((a, b) => b.points - a.points)
      .map(({ key, label }) => ({ key, label })),
    // What's already filled in, so the checklist can show progress (ticked
    // rows) and not only gaps. Still no points.
    done: items.filter((i) => i.done).map(({ key, label }) => ({ key, label })),
  };
}

// The same score as a SQL expression over a "Business" row.
const COMPLETENESS_SQL = Prisma.join(
  CHECKS.map((c) => Prisma.sql`(CASE WHEN ${c.sql} THEN ${c.points}::int ELSE 0 END)`),
  " + ",
);

export { profileCompleteness, ownerCompleteness, COMPLETENESS_SQL, STRONG, GOOD };
