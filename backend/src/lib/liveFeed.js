import { prisma } from "../prisma.js";
import { NETWORK_EVENT_INCLUDE, visibleNetworkEventsWhere } from "./networkEvents.js";
import { UNCLAIMED } from "./verificationLevels.js";

// The homepage's "Live" panel. REAL DATA ONLY: nothing here is invented.
//
// Two sources, interleaved:
//  1. The network's own recent activity: claims, SSM verifications and
//     published endorsements, read through visibleNetworkEventsWhere, so
//     anything since withdrawn, flagged or revoked drops out exactly as it
//     does from the members' feed.
//  2. Real businesses from the directory, worded only as what is true of
//     every listing: "In the directory · <category> · <location>". Never
//     "joined", never a date. While the network is small these keep the
//     panel full; as real activity grows, it takes over.
//
// The panel loops over whatever this returns.

const EVENT_LIMIT = 12;
const LISTING_SAMPLE = 14;

// Fixture and local test businesses (tests/fixtures.mjs, ad hoc local
// checks) must never reach a public page, whatever database this runs on.
const TEST_ID_PREFIXES = ["e2e-", "localtest-"];
const isTestBusiness = (b) => !b || TEST_ID_PREFIXES.some((p) => b.id.startsWith(p));

// Two letters for the avatar, skipping company suffixes so "Yen Siang Sdn
// Bhd" is "YS", not "YB".
const SUFFIXES = new Set(["sdn", "bhd", "sdn.", "bhd.", "plt", "&", "and", "the", "-"]);
function initialsOf(name) {
  const words = name.split(/\s+/).filter((w) => w && !SUFFIXES.has(w.toLowerCase()) && /[a-z0-9]/i.test(w));
  return (words.slice(0, 2).map((w) => w.replace(/[^a-z0-9]/gi, "")[0] ?? "").join("") || name[0] || "?").toUpperCase();
}

const place = (b) => [b.category, b.location].filter(Boolean).join(" · ");

function fromEvent(event) {
  const subject = event.subjectBusiness;
  if (isTestBusiness(subject) || (event.actorBusiness && isTestBusiness(event.actorBusiness))) return null;
  const base = { id: `e-${event.id}`, businessId: subject.id, initials: initialsOf(subject.name) };
  switch (event.type) {
    case "business_claimed":
      return { ...base, title: `${subject.name} joined ABRI`, detail: place(subject), mark: "plus" };
    case "business_verified":
      return { ...base, title: subject.name, detail: `Reached SSM-Verified · ${subject.location}`, mark: "check" };
    case "endorsement_published":
      return {
        ...base,
        title: `${subject.name} got an endorsement`,
        detail: event.actorBusiness ? `From ${event.actorBusiness.name}` : "From a business partner",
        mark: "star",
      };
    default:
      return null;
  }
}

function fromListing(b) {
  return {
    id: `l-${b.id}`,
    businessId: b.id,
    initials: initialsOf(b.name),
    title: b.name,
    detail: `In the directory · ${place(b)}`,
    mark: "listing",
  };
}

// One card per business per kind of event: a claim revoked and approved
// again writes a second business_claimed row, and the panel should not
// announce the same thing twice. Newest wins (the input is newest first).
function dedupe(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = `${item.mark}:${item.businessId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Real activity first in each pair, so it surfaces as often as it can.
function interleave(events, listings) {
  const out = [];
  for (let i = 0; i < Math.max(events.length, listings.length); i++) {
    if (events[i]) out.push(events[i]);
    if (listings[i]) out.push(listings[i]);
  }
  return out;
}

async function buildLiveFeed() {
  const [events, listings] = await Promise.all([
    prisma.networkEvent.findMany({
      where: visibleNetworkEventsWhere(),
      include: NETWORK_EVENT_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: EVENT_LIMIT,
    }),
    // Listings that look like going concerns (a website and a phone on
    // file), unclaimed so they don't repeat a business already in the
    // events, and drawn at random so the panel varies between visits.
    prisma.$queryRaw`
      SELECT id, name, category, location FROM "Business"
      WHERE "verificationLevel" = ${UNCLAIMED}
        AND website IS NOT NULL AND phone IS NOT NULL
        AND id NOT LIKE 'e2e-%' AND id NOT LIKE 'localtest-%'
        -- Names as people write them: no import debris like "Restoran_Intai2".
        AND strpos(name, '_') = 0 AND length(name) >= 4
      ORDER BY random()
      LIMIT ${LISTING_SAMPLE}`,
  ]);
  return interleave(dedupe(events.map(fromEvent).filter(Boolean)), listings.map(fromListing));
}

export { buildLiveFeed, initialsOf };
