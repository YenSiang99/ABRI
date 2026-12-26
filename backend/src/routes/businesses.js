import express, { Router } from "express";
import { randomUUID } from "node:crypto";

import { prisma } from "../prisma.js";
import { hashPassword } from "../lib/password.js";
import { matchesBusinessDomain } from "../lib/domainVerification.js";
import { findOrCreateClaimTarget, approveClaimAndRejectRivals } from "../lib/businessClaim.js";
import { sendClaimCode, checkClaimCode, matchesListingEmail, ClaimCodeError } from "../lib/claimCode.js";
import { serializeAccount } from "../lib/serialize.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendVerificationEmail, devOnlyToken } from "../lib/mailer.js";
import { requireAuth, optionalAuth } from "../middleware/auth.js";
import { messageFor, pruneActivityEvents } from "../lib/activityEvents.js";
import { auditMember, diff } from "../lib/audit.js";
import { endorsementLevelFor } from "../lib/endorsementLevel.js";
import { publicBusinessView } from "../lib/accountView.js";
import { can, MEMBERSHIP_TIER_RANK } from "../lib/entitlements.js";
import { effectiveMembershipTier } from "../lib/membershipExpiry.js";
import { openUpgradeRequest, requestUpgrade } from "../lib/upgradeRequests.js";
import { contactVisibility } from "../lib/contactVisibility.js";
import { normalizeBusinessEdit } from "../lib/contactFields.js";
import { ensureDirectoryOrder } from "../lib/directoryOrder.js";
import { isValidCategory, isValidLocation, BUSINESS_CATEGORIES, BUSINESS_LOCATIONS } from "../lib/businessVocab.js";
import { serviceCatalogueFor, canonicalService } from "../lib/serviceVocab.js";
import { loadAccountView } from "../lib/accountView.js";
import { UNCLAIMED, CLAIMED, SSM_VERIFIED, verificationLevelsAtOrAbove } from "../lib/verificationLevels.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { resolveCard } from "../lib/cards.js";
import { documentStoreReady, putObject, deleteObject } from "../lib/documentStore.js";
import { inspectImage, LOGO_CONTENT_TYPES } from "../lib/logoImage.js";
import { sendStoredImage } from "../lib/imageResponse.js";
import { verifyGoogleCredential, GoogleAuthError } from "../lib/googleAuth.js";
import { heldSignup, dropSignup } from "../lib/facebookAuth.js";
import { startSession } from "../lib/session.js";
import {
  MAX_DOCUMENT_BYTES,
  DOCUMENT_LIMITS,
  DOCUMENT_KINDS,
  OPEN_STATUSES,
  sniffDocumentType,
  cleanFilename,
  serializeSsmDocument,
} from "../lib/ssmDocuments.js";
import { buildLiveFeed } from "../lib/liveFeed.js";
import { endorsersInNetworkFor } from "../lib/networkOverlap.js";
import { recordChecks } from "../lib/businessCheck.js";
import { recordProfileView } from "../lib/profileView.js";
import { verificationTimelineFor } from "../lib/verificationTimeline.js";
import { confirmedPortfolioFor, portfolioSummaryFor, serializePortfolioEntry } from "../lib/portfolio.js";
import {
  LOOKUP_LIMIT,
  MIN_QUERY_LENGTH,
  lookupWhere,
  matchReasonFor,
  REGISTRY_SSM_INCLUDE,
  normalizeSsm,
  rankMatches,
  standingFor,
} from "../lib/businessLookup.js";

const router = Router();

const EMAIL_RE = /^\S+@\S+\.\S+$/;

// Every claim carries an SSM number (ABRI-launch-access-plan.md step 3): on
// the admin path it is the proof of ownership, and one review covers both.
// Same bounds and the same absence of a format check as POST /me/ssm — the
// admin reads the number against the register, and that is the validation.
function claimSsmError(ssm) {
  const value = String(ssm ?? "").trim();
  if (!value) return "Enter your SSM registration number.";
  if (value.length < 4 || value.length > 60) return "Enter the registration number as it appears on your SSM documents.";
  return null;
}
// The admin-path claimant's "confirm your email" link. Same window as a bare
// signup's (routes/auth.js): it is opened from an inbox some time later, not
// in one sitting.
const CONFIRM_EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

// Validates the "connect me to this business once I'm in" hint that rides
// along with a claim submitted off a card tap. Returns the active card if
// it's still worth acting on, or null — never throws, because every way this
// can fail is somebody else's stale link, not a problem with the claim being
// made. Takes the card's TOKEN, never a business id: the id is public, and
// a queued tap connects without an approval step (see the Card model).
async function resolveConnectCard(connectCardToken, claimedBusinessId) {
  if (!connectCardToken) return null;
  const card = await resolveCard(connectCardToken);
  if (!card || card.businessId === claimedBusinessId) return null;
  const target = await prisma.business.findUnique({ where: { id: card.businessId } });
  // T0 means unclaimed, and POST /connections refuses those too — no point
  // queueing an intent that would be dropped on the way out.
  if (!target || target.verificationLevel === UNCLAIMED) return null;
  return card;
}

// The VIEWER's own business row, or null.
//
// optionalAuth puts an Account on the request, and an Account carries no
// membershipTier — the tier lives on the Business. Every viewer-side gate
// therefore needs this one extra read, and it only happens for a logged-in
// caller: an anonymous request never touches the database for it.
//
// Returns null rather than throwing for an account with no business (an admin
// legitimately has none), so callers can treat "no viewer business" and "not
// logged in" as the same thing — which for these gates they are.
async function loadViewerBusiness(req) {
  if (!req.account?.businessId) return null;
  return prisma.business.findUnique({
    where: { id: req.account.businessId },
    // privateBrowsing rides along because GET /:id needs it on the same read
    // that the gates need membershipTier — fetching it separately would be a
    // second query on the most-hit route in the app.
    select: { id: true, membershipTier: true, privateBrowsing: true },
  });
}

// The endorsement numbers, or nothing.
//
// THE ONE RUNG BETWEEN A STRANGER AND A MEMBER, and it is deliberately the
// only thing on that rung. An anonymous visitor still gets the verification
// level everywhere — that is the honest answer to "are they real", it is the
// whole promise of the check-a-business screen, and "verification cannot be
// bought" means it is never for sale or for trade. What a free account buys
// is the DEPTH: how many peers have staked their reputation on this business.
//
// Absent keys, never zeros. A withheld count and a genuine zero must not
// render the same — BusinessCard has three strings for three states, and a
// zeroed-out withheld count would show "No endorsements yet" about a business with
// forty. Same rule the contact gate follows: the key is missing, not masked.
//
// Shared by both routes so the directory and the lookup cannot disagree about
// what a stranger is worth showing.
function endorsementFieldsFor(counts, viewer) {
  if (!viewer) return {};
  return {
    endorsementCount: counts.endorsementsReceived,
    endorsementLevel: endorsementLevelFor({
      received: counts.endorsementsReceived,
      given: counts.endorsementsGiven,
    }),
  };
}

// The directory's category and area filters. Closed lists, so an unknown value
// is a 400 rather than no filter — the same rule `service` follows below:
// "no results" and "your filter was nonsense" must not look the same.
// Returns the Prisma clause, or an error message.
function categoryAreaFilter(query) {
  const { category, location } = query;
  if (category && !isValidCategory(category)) return { error: `"${category}" isn't a category.` };
  if (location && !isValidLocation(location)) return { error: `"${location}" isn't an area.` };
  return { where: { ...(category ? { category } : {}), ...(location ? { location } : {}) } };
}

// Directory paging. A page size a browse screen can render, and a hard cap so
// a caller cannot ask for the whole table by setting limit=100000 — which is
// what this route did on every request before it had one.
const DIRECTORY_PAGE_SIZE = 24;
const DIRECTORY_MAX_PAGE_SIZE = 50;

// The directory: browse, filter, act.
//
// optionalAuth is NEW, and so is paging. This route used to have no auth
// middleware at all and no take/skip/cursor, which meant one unauthenticated
// request returned the entire member list — 34 rows of 16 fields today, and
// the whole trust graph in a single call at any size worth having. It is the
// asset the product sells, and it was a `curl` away.
//
// It now matches registration numbers and domains too, via the same builder
// the lookup uses. See lib/businessLookup.js for why that clause is shared
// now when this file previously argued it must not be: a logged-in member had
// ended up with two search boxes, and one box has to answer both questions.
// Registration numbers as public registers published them, one entry per
// distinct number with every source that gave it: [{ number, sources }].
//
// Published even on an unclaimed listing, unlike Business.ssm (see ssmIsPublic
// in lib/accountView.js), because the register — not the member — is the one
// asserting it, and the profile says which register. It is never shown as
// verified: matching a register record to this listing was done by name and
// locality, which is evidence, not proof.
function registryNumbersFor(records = []) {
  const byNumber = new Map();
  for (const r of records) {
    const key = r.ssm.trim();
    if (!byNumber.has(key)) byNumber.set(key, new Set());
    byNumber.get(key).add(r.source);
  }
  return [...byNumber].map(([number, sources]) => ({ number, sources: [...sources] }));
}

router.get(
  "/",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { search, verificationLevel, service } = req.query;
    // Only meaningful alongside `service` — there is no such thing as being
    // confirmed in general, only confirmed for something.
    const confirmedOnly = req.query.confirmedOnly === "true";

    // Canonicalised, not trusted. A member typing "ssm filings" into a URL
    // means the catalogue entry "SSM filings", and `has` is an exact array
    // match — so an uncanonicalised value would silently return nothing and
    // read as "no business does this" rather than "you typed it differently".
    // That is the same silent miss lib/serviceVocab.js exists to remove.
    //
    // An unknown service is a 400 rather than an empty list, for the reason
    // the comment below gives about silent filters: "no results" and "your
    // filter was nonsense" must not look the same.
    let canonicalServiceFilter = null;
    if (service) {
      canonicalServiceFilter = canonicalService(service);
      if (!canonicalServiceFilter) {
        return res.status(400).json({ error: `"${service}" isn't a service in the catalogue.` });
      }
    }

    // Clamped, not honoured. A limit is a courtesy to the client; the cap is
    // the thing that actually bounds the response.
    const limit = Math.min(
      Number(req.query.limit) || DIRECTORY_PAGE_SIZE,
      DIRECTORY_MAX_PAGE_SIZE,
    );
    const page = Math.max(Number(req.query.page) || 1, 1);

    const place = categoryAreaFilter(req.query);
    if (place.error) return res.status(400).json({ error: place.error });

    const where = {
      ...place.where,
      // NOTE: an unrecognised query key is simply NO FILTER here, not a
      // 400 — so a client and server that disagree about this param name
      // fail silently and wide. That is not hypothetical: Register.jsx
      // filters on UNCLAIMED to find claimable listings, and a dropped
      // filter there offers already-claimed businesses for claiming.
      // Renaming this param means renaming lib/api/businesses.js in the
      // same commit.
      ...(verificationLevel ? { verificationLevel } : {}),
      // membersOnly=true: claimed or better, i.e. a business with an owner who
      // can accept a connection. Home's "Connect with businesses" uses it.
      ...(!verificationLevel && req.query.membersOnly === "true"
        ? { verificationLevel: { in: verificationLevelsAtOrAbove(CLAIMED) } }
        : {}),
      // `has`, not `contains`: services is a String[] and this is an exact
      // whole-element match against a canonical value. Substring matching here
      // would let "Tax" match "Tax advisory" AND "Transfer pricing
      // documentation" if the catalogue ever grows a service containing the
      // word, which is the back door into free text that businessVocab.js
      // warns against.
      ...(canonicalServiceFilter ? { services: { has: canonicalServiceFilter } } : {}),
      // includeCategory: browsing "Accounting" must return every accountant.
      // That is the one thing this route matches on and the lookup does not.
      ...(search ? lookupWhere(search, { includeCategory: true }) : {}),
    };

    const BUSINESS_INCLUDE = {
      ...(search ? REGISTRY_SSM_INCLUDE : {}),
      _count: {
        select: {
          endorsementsReceived: { where: { status: "published" } },
          // Needed for the top endorsement level, which is 25 received AND 10
          // given. Counting only one direction caps every business at
          // "trusted" with nothing to show it happened.
          endorsementsGiven: { where: { status: "published" } },
        },
      },
    };

    // RANKED BY EVIDENCE WHEN A SERVICE IS NAMED, and this is the query the
    // whole service + portfolio entry design exists to make answerable: not "who
    // says they do company incorporation" but "who has had it CONFIRMED, and
    // by how many different businesses".
    //
    // DISTINCT COUNTERPARTIES, NOT ROWS — the same rule portfolioSummaryFor
    // applies, and for the same reason. Ranking on row count would put a
    // business with ten portfolio entries from one friendly counterparty above one
    // with three from three different firms, which inverts the signal.
    //
    // AGGREGATED BEFORE PAGING, which is why this branch exists at all rather
    // than sorting the page after fetching it. A rank computed per page is not
    // a rank: the best-evidenced business on page two would sort above the
    // worst on page one and appear second. The id-only first query is what
    // keeps that affordable — it reads one column for the businesses that
    // already passed every other filter, and the service filter is the
    // narrowing one.
    let rows;
    let hasMore;
    // How many match in all, for numbered pages ("page 3 of 6,044") and a
    // jump to the last one. It says how big the directory is, not who is in
    // it, and page= already reached every page one at a time.
    let total;
    let confirmedByBusiness = new Map();

    if (canonicalServiceFilter) {
      const candidates = await prisma.business.findMany({ where, select: { id: true } });
      const candidateIds = candidates.map((c) => c.id);

      const entries = await prisma.portfolioEntry.findMany({
        where: {
          status: "confirmed",
          service: canonicalServiceFilter,
          OR: [{ businessAId: { in: candidateIds } }, { businessBId: { in: candidateIds } }],
        },
        select: { businessAId: true, businessBId: true, serviceProvidedById: true, hiddenFor: true },
      });

      // A portfolio entry touches two businesses and only one of them is the
      // candidate for any given row — which end, depends on the id ordering
      // the pair is stored under, so both are checked.
      //
      // THE SECOND READER OF THE PROVIDER RULE. portfolioSummaryFor is the
      // first; this is the one members actually see, because it decides who
      // ranks top of a service search. Without the same guard, a business that
      // BOUGHT "SST advisory" outranks the firm that delivered it — the
      // credited-to-both-ends bug at its most visible. A null provider still
      // counts for both ends, exactly as it does there, and for the same
      // reason: those rows never recorded who did the work.
      const counterparties = new Map(candidateIds.map((id) => [id, new Set()]));
      for (const e of entries) {
        const provider = e.serviceProvidedById;
        if (counterparties.has(e.businessAId) && !e.hiddenFor.includes(e.businessAId) && (!provider || provider === e.businessAId)) {
          counterparties.get(e.businessAId).add(e.businessBId);
        }
        if (counterparties.has(e.businessBId) && !e.hiddenFor.includes(e.businessBId) && (!provider || provider === e.businessBId)) {
          counterparties.get(e.businessBId).add(e.businessAId);
        }
      }
      confirmedByBusiness = new Map(
        [...counterparties].map(([id, set]) => [id, set.size]),
      );

      let ordered = candidateIds
        .map((id) => ({ id, confirmed: confirmedByBusiness.get(id) ?? 0 }))
        // Name is the tiebreak so the order is stable across pages and reloads
        // — without it Postgres may hand back equal-ranked rows in any order
        // and a member reloading sees them shuffle.
        .sort((a, b) => b.confirmed - a.confirmed || a.id.localeCompare(b.id));

      // The sharp version of this query: only businesses somebody has actually
      // confirmed for this service. Off by default — a directory that hides
      // every business without portfolio entries would be empty today and would
      // punish new members for being new.
      if (confirmedOnly) ordered = ordered.filter((o) => o.confirmed > 0);
      total = ordered.length;

      const pageIds = ordered.slice((page - 1) * limit, page * limit + 1);
      hasMore = pageIds.length > limit;
      const idsForPage = (hasMore ? pageIds.slice(0, limit) : pageIds).map((o) => o.id);

      const fetched = await prisma.business.findMany({
        where: { id: { in: idsForPage } },
        include: BUSINESS_INCLUDE,
      });
      // findMany does not preserve the order of an `in` list, and the order is
      // the entire point of this branch.
      const byId = new Map(fetched.map((b) => [b.id, b]));
      rows = idsForPage.map((id) => byId.get(id)).filter(Boolean);
    } else {
      // Browsing (no search) uses the daily rotating order; a search keeps
      // A–Z. See lib/directoryOrder.js. The id tiebreak makes the order total,
      // so no business can sit on two pages.
      if (!search) await ensureDirectoryOrder();
      const orderBy = search
        ? [{ name: "asc" }, { id: "asc" }]
        : [{ directoryKey: { sort: "asc", nulls: "last" } }, { id: "asc" }];
      // The over-fetch by one still answers hasMore; the count beside it is
      // for the page numbers, which need the end, not just the next step.
      const [fetched, count] = await Promise.all([
        prisma.business.findMany({
          where,
          include: BUSINESS_INCLUDE,
          orderBy,
          skip: (page - 1) * limit,
          take: limit + 1,
        }),
        prisma.business.count({ where }),
      ]);
      total = count;
      hasMore = fetched.length > limit;
      rows = hasMore ? fetched.slice(0, limit) : fetched;
    }

    const businesses = rows;

    // Plus, and asked about the VIEWER's own business rather than the ones
    // being listed — the first gate in this file that runs that direction.
    // See the "viewer-side gates" block in lib/entitlements.js for why that
    // is allowed here when line 55 of the checklist forbids it for contact
    // details: this adds something a stranger never had, rather than taking
    // away something a seller paid to publish.
    //
    // ONE query for the whole page, not one per card. Fifty cards asking
    // separately is fifty round trips on a screen that has to feel instant.
    const viewer = await loadViewerBusiness(req);
    const overlap =
      viewer && can(viewer, "networkOverlap")
        ? await endorsersInNetworkFor(businesses.map((b) => b.id), viewer.id)
        : new Map();

    res.json({
      // Contact details are stripped UNCONDITIONALLY here, and that survived
      // the ladder deliberately.
      //
      // "Members see more" could have meant putting phone numbers on
      // directory cards, and it must not: BusinessCard.jsx renders
      // name/category/location/level/endorsements and has nowhere to put a phone
      // number, so shipping one would send every listing's contact details to
      // every session to serve a card that does not display them. That is the
      // best scraping surface in the app, built for nothing. Contact stays on
      // the profile route, where it is rendered and already gated.
      //
      // The trade-off, stated so it can be revisited deliberately: a future
      // "call" button on directory cards is a change to THIS route, and that
      // is the right moment to decide whether the gated surface should grow
      // past the single profile route it occupies today.
      businesses: businesses.map(({ _count, ...business }) => ({
        ...publicBusinessView(business),
        // Absent for an anonymous caller — see endorsementFieldsFor.
        ...endorsementFieldsFor(_count, req.account),
        // Why this row came back. Cheap here, and it is what lets the in-app
        // directory tell "your registration number matched" from "the name
        // contains what you typed" — the distinction that used to require a
        // second screen.
        ...(search ? { matchReason: matchReasonFor(business, search) } : {}),
        // Absent unless there IS an overlap, so a Plus member browsing
        // strangers gets no empty arrays and the client can render on
        // presence. A Free member never gets the key at all.
        ...(overlap.has(business.id) ? { endorsersInYourNetwork: overlap.get(business.id) } : {}),
        // Present only while a service filter is active, and ZERO IS SENT
        // rather than omitted: "nobody has confirmed this yet" is a real
        // answer on a screen that has just ranked by it, and leaving the key
        // off would make it indistinguishable from a client that forgot to
        // ask. Absent entirely without the filter, where it would mean
        // nothing.
        ...(canonicalServiceFilter
          ? {
              confirmedForService: {
                service: canonicalServiceFilter,
                counterparties: confirmedByBusiness.get(business.id) ?? 0,
              },
            }
          : {}),
      })),
      page,
      pageSize: limit,
      total,
      hasMore,
    });
  }),
);

// ─── Check a business ───────────────────────────────────────────────────────
//
// "Is this business real, verified, and endorsed?" — one pasted string in,
// a short ranked list out. See lib/businessLookup.js for why this is a
// separate route from the directory search above rather than a wider OR.
//
// DORMANT SINCE 27 SEP 2026. The public /check screen came off the site:
// with no SSM-verified members yet, every answer was "unverified", which
// read as a warning about real businesses. Nothing in the frontend calls
// this now; it stays (and stays tested) for when verified members make the
// answer worth giving.
//
// DECLARED ABOVE GET /:id, AND IT HAS TO BE. Express matches in order, so
// with these swapped every request for /businesses/lookup would arrive at the
// :id handler as a business whose id is the literal string "lookup" and
// answer 404. The same collision routes/follows.js documents between GET
// /followers and DELETE /:businessId — it is only safe there because the two
// use different verbs, which is not true here.
//
// PUBLIC, and that is the feature rather than an oversight. The invite this
// screen produces is an unsolicited message with a link in it, which is
// exactly the shape of a scam — a trust network whose invite cannot be
// verified without first joining is self-defeating. So the recipient can
// check the sender before acting.
//
// It exposes nothing GET /businesses did not already: that route is
// unauthenticated, unpaginated, and has always returned ssm, domain, website
// and address for every row. What this adds is a better question, not a wider
// answer — and the one thing it does add over that route, contact details for
// a logged-in member, is decided by contactVisibility exactly as the profile
// route decides it.
//
// THE COPY RULE, restated here because this is the route that would break it:
// no result on this endpoint is EVER a claim about the real world. ABRI has
// no registry access. An empty match list means "no record on ABRI" and the
// client must not render it as anything stronger.
// The service catalogue an owner picks from, for their own category.
//
// SERVED RATHER THAN MIRRORED, unlike lib/businessVocab.js, whose frontend copy
// is a flat array that a human keeps in step. This list is ten times the size
// and will grow on a different schedule from a release, and a stale copy here
// does not fail loudly — it just quietly offers fewer canonical services than
// the server will accept, which is the same silent miss the catalogue exists to
// remove.
//
// Declared BEFORE /:id or Express reads "service-catalogue" as a business id —
// the same collision the /mine listings document.
//
// optionalAuth, not requireAuth: the register form needs this too, and there is
// nothing private in a list of service names.
// What the directory can be filtered by, with how many businesses each option
// would show: only categories and areas that have at least one. The dropdowns
// are built from this, so they offer what is actually there — a filter that
// always comes back empty makes a directory look deserted — and they grow on
// their own as the directory does.
//
// Each list honours the OTHER filter: pick "Law" and the areas are counted
// among law firms. In the vocab's own order, not by count, so the list
// doesn't reshuffle as numbers move.
//
// Declared before /:id for the same reason as the catalogue below.
// The live numbers on the homepage: businesses at SSM-Verified or above,
// endorsements that reached "published", and every listing in the directory. Public and unpersonalised,
// so one answer serves every visitor; cached for five minutes because the
// verified count scans Business (no index on verificationLevel) and the strip
// does not need to-the-second accuracy.
//
// Declared before /:id for the same reason as the catalogue below.
// The homepage's "Live" panel: real network activity, padded with real
// directory listings (lib/liveFeed.js). Public and the same for everyone, so
// cached like /stats; the listing sample is redrawn when the cache turns.
const LIVE_FEED_TTL_MS = 5 * 60 * 1000;
let liveFeedCache = { at: 0, body: null };

router.get(
  "/live-feed",
  asyncHandler(async (req, res) => {
    if (!liveFeedCache.body || Date.now() - liveFeedCache.at > LIVE_FEED_TTL_MS) {
      liveFeedCache = { at: Date.now(), body: { items: await buildLiveFeed() } };
    }
    res.json(liveFeedCache.body);
  }),
);

const STATS_TTL_MS = 5 * 60 * 1000;
let statsCache = { at: 0, body: null };

router.get(
  "/stats",
  asyncHandler(async (req, res) => {
    if (!statsCache.body || Date.now() - statsCache.at > STATS_TTL_MS) {
      const [verifiedBusinesses, publishedEndorsements, listedBusinesses] = await Promise.all([
        prisma.business.count({
          where: { verificationLevel: { in: verificationLevelsAtOrAbove(SSM_VERIFIED) } },
        }),
        prisma.endorsement.count({ where: { status: "published" } }),
        // Every listing in the directory, claimed or not: the hero's
        // "businesses listed" fact.
        prisma.business.count(),
      ]);
      statsCache = { at: Date.now(), body: { verifiedBusinesses, publishedEndorsements, listedBusinesses } };
    }
    res.json(statsCache.body);
  }),
);

router.get(
  "/facets",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const place = categoryAreaFilter(req.query);
    if (place.error) return res.status(400).json({ error: place.error });
    const { category, location } = place.where;
    const [byCategory, byLocation] = await Promise.all([
      prisma.business.groupBy({ by: ["category"], where: location ? { location } : {}, _count: { _all: true } }),
      prisma.business.groupBy({ by: ["location"], where: category ? { category } : {}, _count: { _all: true } }),
    ]);
    const ordered = (vocab, rows, key) => {
      const counts = new Map(rows.map((r) => [r[key], r._count._all]));
      return vocab.filter((v) => counts.get(v) > 0).map((value) => ({ value, count: counts.get(value) }));
    };
    res.json({
      categories: ordered(BUSINESS_CATEGORIES, byCategory, "category"),
      locations: ordered(BUSINESS_LOCATIONS, byLocation, "location"),
    });
  }),
);

router.get(
  "/service-catalogue",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const category = req.query.category;
    if (category && !isValidCategory(category)) {
      return res.status(400).json({ error: "Unknown category." });
    }
    res.json(serviceCatalogueFor(category ?? null));
  }),
);

router.get(
  "/lookup",
  optionalAuth,
  rateLimit({
    // Generous for a person, tight for a script. A member checking a
    // counterparty runs one or two of these and reads the answer; thirty in a
    // minute from one address is an enumeration of the directory.
    windowMs: 60 * 1000,
    max: 30,
    message: "Too many lookups. Wait a minute and try again.",
  }),
  asyncHandler(async (req, res) => {
    const query = String(req.query.q ?? "").trim();

    // A short query is answered, not rejected: the client types into this
    // field character by character, and a 400 mid-word would render as an
    // error under the box the member is still using. An empty match list is
    // the same shape the real miss has, so the UI needs no third state.
    if (query.length < MIN_QUERY_LENGTH) {
      return res.json({ query, matches: [] });
    }

    const viewer = await loadViewerBusiness(req);
    const businesses = await prisma.business.findMany({
      where: lookupWhere(query),
      include: {
        ...REGISTRY_SSM_INCLUDE,
        _count: {
          select: {
            endorsementsReceived: { where: { status: "published" } },
            endorsementsGiven: { where: { status: "published" } },
          },
        },
      },
      // Over-fetch, then rank, then slice — NOT `take: LOOKUP_LIMIT`.
      //
      // Capping in the query would make the limit a correctness cliff rather
      // than a presentation one: Postgres returns rows in whatever order it
      // likes, so a query matching one business by its registration number
      // and nine by name could return the nine and drop the one. Pasting a
      // number and being told "no record" because other businesses share a
      // word is the single worst thing this screen could do.
      //
      // A small multiple is enough to make that unreachable in practice while
      // still bounding the work on a public route.
      take: LOOKUP_LIMIT * 4,
    });

    const ranked = rankMatches(businesses, query).slice(0, LOOKUP_LIMIT);

    const overlap =
      viewer && can(viewer, "networkOverlap")
        ? await endorsersInNetworkFor(ranked.map((m) => m.business.id), viewer.id)
        : new Map();

    // Pro's check history. ONE OF TWO WRITE SITES — GET /:id records a profile
    // open the same way, because the directory folds the check screen in and a
    // member who browses straight to a business has still checked it. Keep the
    // two in step: a rule that holds here (session-keyed, self-view excluded,
    // Pro only) has to hold there, or the log's meaning depends on which route
    // the member happened to arrive through.
    //
    // Only for a member who can read it back — see lib/businessCheck.js on why
    // logging a Free member's searches to sell them the log later is the wrong
    // trade.
    //
    // Awaited so a failure surfaces rather than becoming an unhandled
    // rejection, but it writes nothing that the response depends on.
    if (viewer && can(viewer, "checkHistory")) {
      await recordChecks(viewer.id, ranked.map((m) => m.business));
    }

    res.json({
      query,
      matches: ranked.map(({ business, reason }) => {
        const { _count, ...row } = business;
        // Per row, off the RAW record, for the reason GET /:id states twice:
        // publicBusinessView strips membershipTier, so a gate computed after
        // it sees every business as free and withholds from everyone.
        const contact = contactVisibility(row, req.account);
        return {
          ...publicBusinessView(row, { showContact: contact.visible }),
          // Why this row came back, so the card can say "the registration
          // number matched" rather than presenting a loose name match with
          // the same confidence.
          matchReason: reason,
          // "listed" or "unclaimed" — resolved server-side so no client
          // re-derives it from verificationLevel and gets the L0 case wrong.
          standing: standingFor(row),
          // Absent for an anonymous caller, exactly as on the directory —
          // one helper so the two surfaces cannot disagree about what a
          // stranger is worth showing. The verification level above is NOT
          // gated and never will be: it is the answer this screen promises.
          ...endorsementFieldsFor(_count, req.account),
          contactLocked: !contact.visible,
          contactLockedReason: contact.reason,
          // Plus. Absent when there is no overlap or the viewer is below
          // Plus, so the client renders on presence rather than on a count.
          ...(overlap.has(row.id) ? { endorsersInYourNetwork: overlap.get(row.id) } : {}),
        };
      }),
    });
  }),
);

// optionalAuth, not requireAuth: this is a public route — it serves both the
// profile page and the NFC tap page (/m/:businessId resolves through it) — but
// it withholds contact details from anonymous visitors, so it has to be able
// to tell an anonymous visitor from a logged-in member. req.account is null
// rather than undefined here, and must be read as req.account?.something.
router.get(
  "/:id",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const business = await prisma.business.findUnique({
      where: { id: req.params.id },
      include: {
        // Registration numbers public registers published, shown with their
        // source and never as verified (see registryNumbersFor).
        sourceRecords: { where: { ssm: { not: null } }, select: { source: true, ssm: true }, orderBy: { source: "asc" } },
        // Public profile — only ever show endorsements the receiver has
        // actually accepted (see the Endorsement review state machine in
        // schema.prisma). This route returns the raw business object
        // (not through serializeBusiness), so the filter has to happen
        // here rather than being inherited from a shared helper.
        endorsementsReceived: {
          where: { status: "published" },
          include: {
            fromBusiness: { select: { id: true, name: true, category: true, verificationLevel: true } },
            currentRevision: { select: { comment: true } },
          },
        },
      },
    });
    if (!business) return res.status(404).json({ error: "Business not found." });

    // Read the plan off the RAW row: publicBusinessView strips
    // membershipTier, so asking can() about its output denies everything.
    const showTestimonials = can(business, "testimonials");

    // The check history's SECOND write site, and the one that matches how the
    // product is actually used. /businesses/lookup was the only one, which
    // assumed checking was a separate errand on a separate screen; the
    // directory folds that screen in, so opening a profile IS the check. A
    // member who browses to a business and reads its endorsements has done the
    // diligence the log exists to record, and leaving it unrecorded made the
    // history look broken rather than principled.
    //
    // STILL THE MEMBER'S OWN LOG. recordChecks is keyed off the viewer's
    // session id exactly as it is in lookup — this widens WHEN a row is
    // written, never who may read one. The direction rule in
    // lib/businessCheck.js is untouched: nothing here can answer "who has
    // been checking me?".
    //
    // Self-views are excluded. Opening your own profile is not diligence, and
    // a history whose top entry is always yourself buries the rows that
    // matter. The dedupe window in lib/businessCheck.js handles the rest: a
    // member who opens the same profile six times in a day gets one row whose
    // timestamp and levelAtCheck move to the latest look.
    //
    // Awaited for the reason lookup states — a failure should surface rather
    // than become an unhandled rejection — and nothing in the response
    // depends on it.
    const viewer = await loadViewerBusiness(req);
    if (viewer && viewer.id !== business.id) {
      // TWO ROWS, ONE PAGE OPEN, AND THEY ARE NOT DUPLICATES. The check
      // belongs to the viewer and is written only if they can read it back;
      // the view belongs to the business being looked at and is written
      // whatever the viewer pays. lib/profileView.js has the long version —
      // the short one is that gating this second write on the viewer's tier
      // would make every viewer count in the product an undercount.
      if (can(viewer, "checkHistory")) {
        await recordChecks(viewer.id, [business]);
      }
      // The viewer's own setting decides whether this view carries their name.
      // Read off the viewer, never the viewed: the business being looked at
      // has no say in whether its visitors are identified, which is the point.
      await recordProfileView(business.id, viewer.id, {
        anonymous: viewer.privateBrowsing === true,
      });
    }

    // Deliberately adjacent to the line above, and for the same reason: this
    // reads the plan off the RAW row too. publicBusinessView strips
    // membershipTier, so a gate computed after it would see every business as
    // free and withhold from everyone.
    const contact = contactVisibility(business, req.account);

    // Sent explicitly rather than left for the client to infer from
    // endorsementsReceived.length, which is what it used to do in three places.
    // The moment the array can be withheld, its length stops meaning "how
    // many endorsements" — and the count is the half of this that every plan
    // keeps, so it must not travel inside the half that gets taken away.
    const endorsementCount = business.endorsementsReceived.length;

    // PUBLIC ON EVERY PLAN AND TO ANONYMOUS VISITORS, deliberately, and the
    // only part of this response that is. Everything else here is gated on
    // somebody's plan; this is a factual record of what a registry said and
    // when, and gating it would mean selling the ability to find out that a
    // business's verification lapsed. That is the one fact this product exists
    // to surface — see lib/verificationTimeline.js.
    const verificationTimeline = await verificationTimelineFor(prisma, business);

    // The other half of the audit record, and public on the same terms and for
    // the same reason. A confirmed portfolio entry is a fact two businesses agreed
    // on; gating it would mean selling the ability to find out who a business
    // has actually worked with, which is the question this product exists to
    // answer. Confirmed only — see the status comment on the model.
    const [portfolioRows, portfolioSummary] = await Promise.all([
      confirmedPortfolioFor(business.id),
      portfolioSummaryFor(business.id),
    ]);

    // Flatten the live revision's text onto each endorsement as `testimonial`.
    // The column of that name is gone (schema.prisma) — it was the copy a
    // revise overwrote — but the public shape is unchanged, so nothing
    // downstream needs to know a join happened.
    //
    // Withheld as an empty array rather than rows with `testimonial: null`:
    // the free tier shows a number and nothing else, and keeping the rows
    // would still publish who endorsed and when.
    res.json({
      business: {
        ...publicBusinessView(business, { showContact: contact.visible }),
        registryNumbers: registryNumbersFor(business.sourceRecords),
        endorsementCount,
        verificationTimeline,
        // viewerBusinessId is null: this is the PUBLIC view, so no
        // `counterparty` is resolved and no proposedByYou is claimed. A reader
        // sees both ends named and works out for themselves which is which.
        entries: portfolioRows.map((e) => serializePortfolioEntry(e, null)),
        portfolioSummary,
        testimonialsLocked: !showTestimonials,
        // Withheld the same way testimonials are — the keys are absent, not
        // null, so there is no masked value on the wire to un-mask.
        //
        // Both a boolean AND a reason. The boolean keeps the client's check
        // as `if (contactLocked)`, the same idiom as testimonialsLocked right
        // above it. The reason exists because the two locked states are
        // different messages: "owner_plan" is something the viewer can do
        // nothing about, while "viewer_anonymous" names a free action they
        // can take. With only a boolean the client's sole inference would be
        // "am I logged in?", which would render "log in to see this" on a
        // free owner's page too — promising something logging in does not
        // deliver.
        //
        // Note contactLocked false with all three fields null means the owner
        // hasn't added any. Withheld and empty must not render the same.
        contactLocked: !contact.visible,
        contactLockedReason: contact.reason,
        endorsementsReceived: showTestimonials
          ? business.endorsementsReceived.map(({ currentRevision, ...v }) => ({
              ...v,
              testimonial: currentRevision?.comment ?? null,
            }))
          : [],
      },
    });
  }),
);

// Powers Dashboard.jsx's "Recent activity" — the notify step of the
// give-first reciprocity loop (endorsement -> notify -> thank -> endorse back).
// Two segments ("/me/activity"), so this never collides with GET /:id
// above, which only matches a single path segment.
router.get(
  "/me/activity",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.account.businessId) return res.json({ activity: [] });

    const events = await prisma.activityEvent.findMany({
      where: { businessId: req.account.businessId },
      include: { actorBusiness: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    res.json({
      activity: events.map((e) => ({
        id: e.id,
        type: e.type,
        actorId: e.actorBusinessId,
        actorName: e.actorBusiness?.name ?? null,
        opportunityId: e.opportunityId,
        message: messageFor(e.type, e.actorBusiness?.name),
        date: e.createdAt,
        // Sent so the feed can mark which lines are new. Deliberately not
        // consumed here: reading the feed doesn't clear it, POST
        // /me/activity/read does. Otherwise the response that renders the
        // "new" highlights would be the same one that erases them.
        read: e.readAt !== null,
      })),
    });

    // Trim this business's backlog to the retention cap, after responding —
    // pruning is housekeeping, so it must never add latency to the feed or
    // fail the request. A no-op whenever the business is under the cap.
    // Runs here rather than in createActivityEvent so the delete stays off
    // the endorsement write transactions; the tradeoff is that a business nobody
    // ever logs into never gets pruned (see PRUNING note in BACKEND_STATUS.md).
    pruneActivityEvents(prisma, req.account.businessId).catch(() => {});
  }),
);

// The sidebar badge. Split from GET /me/activity because the sidebar renders
// on every /app/* page and only needs the number — pulling 20 rows and their
// actor joins to derive it would make the count the most expensive thing on
// pages that don't show the feed at all.
router.get(
  "/me/activity/unread-count",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.account.businessId) return res.json({ unread: 0 });

    const unread = await prisma.activityEvent.count({
      where: { businessId: req.account.businessId, readAt: null },
    });

    res.json({ unread });
  }),
);

// Marks everything currently unread as seen — the "Mark all read" escape
// hatch for events the member has no reason to open (an endorsement that was
// cancelled, a connection they already know about). Opening a notification
// is what normally clears it; see POST /me/activity/:id/read below.
//
// `readAt: null` in the filter rather than blanket-updating the business's
// rows keeps this idempotent and cheap — a second call matches nothing and
// preserves the original timestamps.
router.post(
  "/me/activity/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.account.businessId) return res.json({ marked: 0 });

    const { count } = await prisma.activityEvent.updateMany({
      where: { businessId: req.account.businessId, readAt: null },
      data: { readAt: new Date() },
    });

    res.json({ marked: count });
  }),
);

// Marks one event read, which is what opening a notification does. Kept
// separate from the bulk route above because they answer different questions:
// this one means "I dealt with this", the other means "stop showing me these".
//
// updateMany rather than update-by-id so the businessId filter is part of the
// write itself — a member passing someone else's event id matches zero rows
// and gets `{ marked: 0 }`, rather than a 404 that would confirm the id
// exists, or worse a successful write on a feed that isn't theirs.
router.post(
  "/me/activity/:id/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.account.businessId) return res.json({ marked: 0 });

    const { count } = await prisma.activityEvent.updateMany({
      where: { id: req.params.id, businessId: req.account.businessId, readAt: null },
      data: { readAt: new Date() },
    });

    res.json({ marked: count });
  }),
);

// The owner edits their own business. Everything the profile page can change
// goes through here.
//
// "/me" rather than "/:id" so that "you can only edit your own business" is
// structural instead of a check that can be got wrong: the target comes from
// the session, so there is no id to compare against and no way to pass someone
// else's. Same reasoning as the /me/activity routes above. No collision with
// GET /:id — different verb — but if a PATCH /:id is ever added it has to be
// declared AFTER this one.
//
// Replaces a write that never reached the server: the Edit-profile dialog used
// to call updateBusinessProfile() from frontend/src/lib/store/businesses.js,
// which put description and services into localStorage that nothing read back.
// It toasted "Profile updated" and changed nothing.
router.patch(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.account.businessId) {
      return res.status(403).json({ error: "Your account isn't attached to a business yet." });
    }

    // LOAD-BEARING, and it will look redundant — read this before deleting it.
    //
    // Account.businessId is set for PENDING claimants too: POST /claim's
    // manual-review branch (below) creates the account with businessId already
    // populated and claimStatus "pending". So "has a businessId" is NOT "owns
    // this business".
    //
    // Today nothing can reach this line with a pending claim, because that
    // same branch sets emailVerified false and POST /auth/login refuses to
    // start a session for an unverified account. That invariant lives in a
    // different file, which is exactly why this check is here and not assumed:
    // if login ever loosens by a line — say, to let a claimant in to watch
    // their own claim — its absence is a stranger publishing contact details
    // on a business they merely applied for.
    if (req.account.claimStatus !== "approved") {
      return res.status(403).json({ error: "Your claim on this business hasn't been approved yet." });
    }

    const { data, error } = normalizeBusinessEdit(req.body);
    if (error) return res.status(400).json({ error });

    // The map pin came from the seed source and belongs to the old address.
    // Compared, not just "present": the profile form sends every field on
    // every save, and an unchanged address must keep its pin.
    const current = await prisma.business.findUniqueOrThrow({ where: { id: req.account.businessId } });
    const changes = diff(current, { ...current, ...data }, Object.keys(data));
    if (changes?.address) Object.assign(data, { lat: null, lng: null });

    await prisma.$transaction([
      prisma.business.update({ where: { id: current.id }, data }),
      ...(changes ? [auditMember(prisma, req.account, current, "business.edited", { changes })] : []),
    ]);

    // Same shape as GET /auth/me, so the client re-uses refreshAccount() and
    // there is no second response shape to keep in step. loadAccountView is
    // already described as the single source of truth for what a logged-in
    // account gets back.
    res.json(await loadAccountView(req.account.id));
  }),
);

// Submit an SSM registration number for review — the step
// ABRI-feature-checklist.md §2 records as missing ("the status screen exists;
// there's no way to submit and no admin queue"). Until this existed, L2 was a
// badge an admin flipped by hand with no number behind it, and Business.ssm
// was null on every row in the database.
//
// A SEPARATE ROUTE RATHER THAN LIFTING `ssm` OUT OF PROTECTED_FIELDS. It stays
// protected in lib/contactFields.js, so PATCH /me still cannot touch it. The
// difference matters: description and services are the owner's to rewrite at
// will, and a registration number is a claim an admin has ruled on. Making it
// editable through the same door would let a business get verified on one
// number and quietly display another.
//
// PENDING IS DERIVED, NOT STORED. There is no ssmStatus column:
//
//   ssm == null && level L1  — nothing submitted
//   ssm != null && level L1  — submitted, waiting on an admin
//   level L2                 — approved; the number is what was verified
//
// A status column would be a second copy of a fact verificationLevel already
// carries, and the disagreeing case — "approved" beside L1 — is precisely the
// one that would show a badge nobody granted.
// The owner's business when it may take an SSM submission, or null with the
// refusal already sent. Shared by the number and the documents, so the two
// can never disagree about who may send them.
async function claimedBusinessFor(req, res) {
  if (!req.account.businessId) {
    res.status(403).json({ error: "Your account isn't attached to a business yet." });
    return null;
  }
  // The same load-bearing check PATCH /me carries — see its comment. A
  // pending claimant has a businessId and does not own the business.
  if (req.account.claimStatus !== "approved") {
    res.status(403).json({ error: "Your claim on this business hasn't been approved yet." });
    return null;
  }

  const business = await prisma.business.findUnique({ where: { id: req.account.businessId } });
  if (!business) {
    res.status(403).json({ error: "Your account isn't attached to a business yet." });
    return null;
  }

  // L1 only, in both directions. An L0 has no owner and cannot reach this
  // route anyway; an L2-and-above has already been verified against a
  // number, and letting them overwrite it is the exact hole the
  // PROTECTED_FIELDS note above describes. Correcting a wrong number after
  // approval is an admin action (revoke, then resubmit), because somebody
  // has to look at the new one.
  if (business.verificationLevel !== CLAIMED) {
    res.status(400).json({
      error:
        business.verificationLevel === UNCLAIMED
          ? "Claim this business before submitting its registration number."
          : "This business is already verified. Ask an admin to change its registration number.",
    });
    return null;
  }
  return business;
}

router.post(
  "/me/ssm",
  requireAuth,
  asyncHandler(async (req, res) => {
    const business = await claimedBusinessFor(req, res);
    if (!business) return;

    const ssm = String(req.body?.ssm ?? "").trim();
    // Length bounds only — NO FORMAT CHECK, and that is deliberate. SSM
    // numbers exist in at least three shapes (the 12-digit post-2016 form,
    // the old "1234567-A", and letterheads carrying both), this column has
    // never had a format contract, and a regex here would reject real numbers
    // in order to enforce a rule invented in this file. An admin reads the
    // number against the register; that IS the validation. See normalizeSsm
    // in lib/businessLookup.js, which handles the shapes rather than judging
    // them.
    if (ssm.length < 4 || ssm.length > 60) {
      return res.status(400).json({ error: "Enter the registration number as it appears on your SSM documents." });
    }

    // The number goes with a registration document, uploaded first through
    // POST /me/ssm-documents. An admin judges the business from the papers;
    // a bare number gave them nothing to judge. A draft or an already
    // submitted one both count, so a member can correct a mistyped number
    // while waiting without uploading again.
    const hasRegistration = await prisma.ssmDocument.count({
      where: { businessId: business.id, kind: "registration", status: { in: OPEN_STATUSES } },
    });
    if (!hasRegistration) {
      return res.status(400).json({
        error: "Upload your SSM registration document (Borang A, Section 17 certificate or SSM business profile) first.",
      });
    }

    // BOTH columns, always. ssmNormalized is what the lookup matches on and
    // `ssm` is what an admin reads; a write that sets one without the other
    // is a business that cannot be found by its own number. normalizeSsm is
    // the single definition of that key — see the ssmNormalized comment in
    // schema.prisma. The drafts are submitted in the same transaction, so the
    // queue never shows a number without its papers.
    await prisma.$transaction([
      prisma.business.update({
        where: { id: business.id },
        data: { ssm, ssmNormalized: normalizeSsm(ssm) },
      }),
      prisma.ssmDocument.updateMany({
        where: { businessId: business.id, status: "draft" },
        data: { status: "submitted" },
      }),
      auditMember(prisma, req.account, business, "verification.submitted", { changes: { ssm: [business.ssm, ssm] } }),
    ]);

    // No activity event. Nothing happened TO this member that they don't
    // already know — they pressed the button — and lib/activityEvents.js's
    // rule is that events go to the party who didn't act. The approval and
    // the rejection both fire one, because those arrive from somebody else.
    res.json(await loadAccountView(req.account.id));
  }),
);

// The documents of the submission in progress: drafts and the round waiting
// on an admin. Last round's decided files are kept (see SsmDocument) but are
// not the member's to manage, so they are not listed.
router.get(
  "/me/ssm-documents",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.account.businessId || req.account.claimStatus !== "approved") {
      return res.json({ documents: [] });
    }
    const documents = await prisma.ssmDocument.findMany({
      where: { businessId: req.account.businessId, status: { in: OPEN_STATUSES } },
      orderBy: { createdAt: "asc" },
    });
    res.json({ documents: documents.map(serializeSsmDocument) });
  }),
);

// One file per request, the body being the file's bytes, with the kind and
// the member's filename in the query string. Raw rather than multipart: no
// parser dependency, and one 10 MB buffer is all a request ever holds in a
// container capped at 256 MB.
router.post(
  "/me/ssm-documents",
  requireAuth,
  rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 30,
    message: "Too many uploads. Wait a few minutes and try again.",
  }),
  express.raw({ type: () => true, limit: MAX_DOCUMENT_BYTES }),
  asyncHandler(async (req, res) => {
    const business = await claimedBusinessFor(req, res);
    if (!business) return;
    if (!documentStoreReady()) {
      return res.status(503).json({ error: "Document upload isn't set up yet. Please try again later." });
    }

    const kind = String(req.query.kind ?? "");
    if (!DOCUMENT_KINDS.includes(kind)) {
      return res.status(400).json({ error: "Say whether this is the registration document or a supporting one." });
    }
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    const contentType = sniffDocumentType(buf);
    if (!contentType) {
      return res.status(400).json({ error: "Upload a PDF, JPG, PNG or HEIC file." });
    }

    const open = await prisma.ssmDocument.count({
      where: { businessId: business.id, kind, status: { in: OPEN_STATUSES } },
    });
    if (open >= DOCUMENT_LIMITS[kind]) {
      return res.status(400).json({
        error:
          kind === "registration"
            ? "You've already added a registration document. Remove it to upload a different one."
            : `You can add up to ${DOCUMENT_LIMITS.supporting} supporting documents.`,
      });
    }

    // The row's id is the key, so it is minted first; the row is written only
    // once the bytes are stored, so a failed upload leaves nothing behind.
    const id = randomUUID();
    const storageKey = `ssm/${business.id}/${id}`;
    await putObject(storageKey, buf, contentType);
    const [doc] = await prisma.$transaction([
      prisma.ssmDocument.create({
        data: {
          id,
          businessId: business.id,
          accountId: req.account.id,
          kind,
          filename: cleanFilename(req.query.filename, contentType),
          contentType,
          size: buf.length,
          storageKey,
        },
      }),
      auditMember(prisma, req.account, business, "verification.document_added", { changes: { document: [null, kind] } }),
    ]);
    res.status(201).json({ document: serializeSsmDocument(doc) });
  }),
);

// Remove a file before it is submitted. Only drafts: once an admin may be
// reading a file it stays, and decided files are kept for good.
router.delete(
  "/me/ssm-documents/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const doc = await prisma.ssmDocument.findUnique({
      where: { id: req.params.id },
      include: { business: { select: { id: true, name: true } } },
    });
    if (!doc || doc.businessId !== req.account.businessId || req.account.claimStatus !== "approved") {
      return res.status(404).json({ error: "Document not found." });
    }
    if (doc.status !== "draft") {
      return res.status(400).json({ error: "This document has already been sent for review." });
    }
    await prisma.$transaction([
      prisma.ssmDocument.delete({ where: { id: doc.id } }),
      auditMember(prisma, req.account, doc.business, "verification.document_removed", { changes: { document: [doc.kind, null] } }),
    ]);
    await deleteObject(doc.storageKey);
    res.json({ ok: true });
  }),
);

// Scope note: this only covers submission. It always ends in one of two
// states — a token waiting to be opened (domain match), or a pending
// account waiting on an admin (no domain match) — never an immediate
// login. On the admin path the claimant is emailed a link that confirms
// their own email and logs them in with the claim still pending: they wait
// for the admin with the app open, owning nothing (middleware/auth.js)
// until the claim is approved. Multiple accounts can hold pending claims on the same business
// at once (see schema.prisma) — this only rejects a claim outright once
// the business already has an approved owner.
router.post(
  "/claim",
  asyncHandler(async (req, res) => {
    const {
      businessId,
      businessName,
      category,
      location,
      ssm,
      repName,
      repPhone,
      repRole,
      password,
      connectCardToken,
      // Signed up with "Continue with Google" instead of a password: the ID
      // token Google gave the page (lib/googleAuth.js). Its email is the
      // account's, already confirmed, so the claim is approved and they are
      // signed in on the spot, with no confirmation email.
      googleCredential,
      // true: signed up with Facebook, whose answer waits in a signed cookie
      // (lib/facebookAuth.js). Treated the same way from here on.
      facebook,
    } = req.body ?? {};
    // Who Google or Facebook said this is: { sub, email, name }.
    let social = null;
    const provider = googleCredential ? "Google" : "Facebook";
    if (googleCredential) {
      try {
        social = await verifyGoogleCredential(googleCredential);
      } catch (err) {
        if (err instanceof GoogleAuthError) return res.status(err.status).json({ error: err.message });
        throw err;
      }
    }
    if (!googleCredential && facebook) {
      social = heldSignup(req);
      if (!social) {
        return res.status(401).json({ error: "Your Facebook sign-in has expired. Continue with Facebook again." });
      }
    }
    const repEmail = social ? social.email : req.body?.repEmail;

    if (!businessName?.trim() || !category?.trim() || !location?.trim()) {
      return res.status(400).json({ error: "Business name, category, and location are required." });
    }
    // Both are closed lists (lib/businessVocab.js), and this is the only route
    // that writes them. Checked on the server rather than trusted from the
    // form, because the directory and the service browse both filter on these
    // two columns by equality — a value that isn't in the list is a business
    // no filter can ever return, and nothing about that failure is visible to
    // them.
    if (!isValidCategory(category.trim())) {
      return res.status(400).json({ error: "Pick a category from the list." });
    }
    if (!isValidLocation(location.trim())) {
      return res.status(400).json({ error: "Pick a location from the list." });
    }
    if (!repEmail || !EMAIL_RE.test(repEmail)) {
      return res.status(400).json({ error: "Enter a valid email." });
    }
    if (!repName?.trim() || !repPhone?.trim() || !repRole?.trim()) {
      return res.status(400).json({ error: "Your name, phone, and role are required." });
    }
    if (!social && (!password || password.length < 8)) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }
    const ssmError = claimSsmError(ssm);
    if (ssmError) return res.status(400).json({ error: ssmError });

    const existingAccount =
      (social &&
        (await prisma.account.findUnique({
          where: googleCredential ? { googleSub: social.sub } : { facebookSub: social.sub },
        }))) ||
      (await prisma.account.findFirst({ where: { email: { equals: repEmail, mode: "insensitive" } } }));
    if (existingAccount && social) {
      return res.status(409).json({ error: `You already have an ABRI account. Log in with ${provider} instead.` });
    }
    if (existingAccount) {
      return res.status(409).json({
        error: "An account with this email already exists. Log in instead. You can resend the confirmation email or reset your password from there.",
      });
    }

    // Resolve the business's known domain BEFORE creating/mutating
    // anything — a manually-registered business has none (always manual
    // review); an existing listing might. Only rejected here if it's
    // already fully claimed — a listing with other pending claims on it
    // is still fair game (see findOrCreateClaimTarget for why).
    let knownDomain = null;
    let existingBusiness = null;
    if (businessId) {
      existingBusiness = await prisma.business.findUnique({ where: { id: businessId } });
      if (!existingBusiness) {
        return res.status(400).json({ error: "This listing isn't available to claim." });
      }
      const alreadyApproved = await prisma.account.findFirst({
        where: { businessId, claimStatus: "approved" },
      });
      if (alreadyApproved) {
        return res.status(400).json({ error: "This business has already been claimed." });
      }
      knownDomain = existingBusiness.domain;
    }

    // Someone who tapped a card while logged out arrives here with the
    // tapped card in tow (/register?card=<token>), and expects to be
    // connected to it once they're in. That can't happen now — neither the
    // account nor the approval exists yet — so the intent is parked and
    // consumed at their first session (see lib/session.js).
    //
    // Resolved best-effort and dropped silently if it doesn't hold up: a
    // stale or hand-edited query param is not a reason to block somebody
    // from registering their business.
    const connectCard = await resolveConnectCard(connectCardToken, businessId);

    // A Google or Facebook account has no password of ours; this one is random and
    // never shown, so it can't be guessed. "Forgot password" sets a real one.
    const passwordHash = await hashPassword(social ? `${randomUUID()}${randomUUID()}` : password);

    // Either proves the claimant reads an inbox the business already had: a
    // company domain, or the listing's own email (lib/claimCode.js). Each is
    // the whole proof, so confirming the email approves the claim (auth.js
    // verify-claim). It is a shortcut, not a gate: the account and its
    // pending claim are created now either way, so a claim whose confirmation
    // email never arrives (a company filter bouncing it) still reaches Claims
    // review, where an admin can approve it.
    const claimMatch = matchesBusinessDomain(repEmail, knownDomain)
      ? "domain"
      : (await matchesListingEmail(repEmail, existingBusiness))
        ? "listing-email"
        : null;
    // Recorded for the admin's information only (Claims review shows how a
    // claim was won). Since 11 Dec 2026 every claim is approved when its
    // claimant confirms their email, match or not: people change addresses
    // and often can't reach the one we scraped. ABRI Verified, by hand, is
    // where the business itself gets checked.
    const verificationMethod = { domain: "domain-auto", "listing-email": "email-match" }[claimMatch] ?? "email-confirmed";

    const business = await findOrCreateClaimTarget({ businessId, businessName, category, location, ssm });
    const account = await prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          email: repEmail,
          phone: repPhone,
          name: repName,
          role: repRole,
          passwordHash,
          businessId: business.id,
          claimStatus: "pending",
          claimSsm: ssm.trim(),
          verificationMethod: null,
          claimMatch,
          emailVerified: Boolean(social),
          ...(social ? { [googleCredential ? "googleSub" : "facebookSub"]: social.sub } : {}),
          // No SMS/OTP provider wired up yet — this stays false until that's
          // built (the frontend mock faked it by accepting any 4+ digit code).
          phoneVerified: false,
        },
      });
      await auditMember(tx, account, business, "claim.submitted", { account, changes: { ssm: [null, account.claimSsm] } });
      return account;
    });

    // The account exists from here on, so the connect intent gets a real
    // row to hang off — the claim can sit in the admin queue for days before
    // its first session.
    // Guarded: a queued nicety must never sink the claim it rode in on.
    if (connectCard) {
      await prisma.deferredConnection
        .create({ data: { accountId: account.id, businessId: connectCard.businessId, cardId: connectCard.id } })
        .catch((err) => console.error("Failed to queue connect intent", err));
    }

    // Google or Facebook already confirmed the email: approve and sign in now.
    if (social) {
      if (!googleCredential) dropSignup(res);
      await approveClaimAndRejectRivals({ accountId: account.id, businessId: business.id, verificationMethod });
      return res.status(201).json({ verificationMethod, signedIn: true, ...(await startSession(req, res, account.id, provider.toLowerCase())) });
    }

    // Confirms the claimant's OWN email, and opening it approves the claim
    // (POST /auth/verify-claim/:token, accountId branch). An unconfirmed claim
    // stays pending, where an admin can still approve it by hand.
    const confirm = await prisma.emailVerificationToken.create({
      data: {
        email: account.email,
        accountId: account.id,
        expiresAt: new Date(Date.now() + CONFIRM_EMAIL_TOKEN_TTL_MS),
      },
    });
    await sendVerificationEmail({
      to: account.email,
      subject: `Confirm your claim on ${businessName}`,
      heading: "Confirm your claim",
      message: `Confirm your email to claim ${businessName} on ABRI. Your claim is approved as soon as you click below, and you'll be logged in as its owner.`,
      link: `${process.env.FRONTEND_URL}/verify-claim/${confirm.token}`,
    });

    // publicBusinessView, not the raw row. This response goes to whoever
    // POSTed the claim, BEFORE any approval — so before this, any stranger
    // could claim an existing listing and read back that business's four
    // billing columns. With contact columns on the same row it would have
    // handed over the phone, WhatsApp and email too.
    //
    // On the brand-new-business path the columns are all null anyway; the leak
    // was only ever real on the claim-an-existing-listing path, and fixing it
    // at the response covers both. Safe to narrow: AuthContext.claimOrRegister
    // reads only requiresEmailVerification and token off this payload.
    // Confirming approves the claim, so there is no admin wait and no
    // listing-email code to offer.
    res.status(201).json({
      verificationMethod,
      requiresEmailVerification: true,
      token: devOnlyToken(confirm.token),
      account: serializeAccount(account),
      business: publicBusinessView(business),
    });
  }),
);

// "Request upgrade" (or renewal) on the Plan page. There is no checkout, so
// this puts them on the admin's list; asking again changes which plan.
router.post(
  "/me/upgrade-request",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { businessId } = req.account;
    if (!businessId) return res.status(403).json({ error: "You need a claimed business to do this." });
    const business = await prisma.business.findUnique({ where: { id: businessId } });
    const tier = req.body?.tier;
    const current = effectiveMembershipTier(business);
    if (!Object.hasOwn(MEMBERSHIP_TIER_RANK, tier) || tier === "free") {
      return res.status(400).json({ error: "Pick a plan to move to." });
    }
    if (MEMBERSHIP_TIER_RANK[tier] < MEMBERSHIP_TIER_RANK[current]) {
      return res.status(400).json({ error: "Your plan already includes that." });
    }
    await requestUpgrade({ business, account: req.account, tier });
    res.status(201).json({ upgradeRequest: await openUpgradeRequest(businessId) });
  }),
);

// A claim from someone already logged in: a claimant whose last claim was
// rejected (or lost to a rival), or a bare signup that never claimed. Their
// email is already confirmed, which is all a claim needs since 11 Dec 2026,
// so it is approved on the spot (see POST /claim).
//
// A pending claimant may use it too, to move their claim to another listing:
// it replaces the claim rather than adding a second, since an account holds
// one businessId. An approved owner and an admin may not.
router.post(
  "/me/claim",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.account.isAdmin) {
      return res.status(403).json({ error: "Admin accounts don't claim businesses." });
    }
    if (req.account.claimStatus === "approved") {
      return res.status(409).json({ error: "Your account already owns a business." });
    }

    const { businessId, businessName, category, location, ssm } = req.body ?? {};
    if (!businessName?.trim() || !category?.trim() || !location?.trim()) {
      return res.status(400).json({ error: "Business name, category, and location are required." });
    }
    const ssmError = claimSsmError(ssm);
    if (ssmError) return res.status(400).json({ error: ssmError });
    if (!isValidCategory(category.trim())) {
      return res.status(400).json({ error: "Pick a category from the list." });
    }
    if (!isValidLocation(location.trim())) {
      return res.status(400).json({ error: "Pick a location from the list." });
    }

    // findOrCreateClaimTarget refuses a missing or already-owned listing with
    // a 400 of its own.
    let business;
    try {
      business = await findOrCreateClaimTarget({ businessId, businessName, category, location, ssm });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }

    await prisma.$transaction([
      prisma.account.update({
        where: { id: req.account.id },
        data: { businessId: business.id, claimStatus: "pending", verificationMethod: null, claimMatch: null, claimSsm: ssm.trim() },
      }),
      auditMember(prisma, req.account, business, "claim.submitted", { account: req.account, changes: { ssm: [null, ssm.trim()] } }),
    ]);
    await approveClaimAndRejectRivals({
      accountId: req.account.id,
      businessId: business.id,
      verificationMethod: "email-confirmed",
    });

    res.status(201).json(await loadAccountView(req.account.id));
  }),
);

// The listing-email code (lib/claimCode.js), for a logged-in claimant whose
// claim is still PENDING. Since 11 Dec 2026 a claim is approved when its
// claimant confirms their email, so only claims left pending from before
// then reach this; the logged-out door the signup screen used is gone.
//
// `account` is a raw Account row here — its businessId is the claimed one.
async function loadPendingClaim(account) {
  if (account.claimStatus !== "pending" || !account.businessId) {
    throw new ClaimCodeError(403, "You don't have a claim waiting.");
  }
  const business = await prisma.business.findUnique({ where: { id: account.businessId } });
  if (!business) throw new ClaimCodeError(404, "Business not found.");
  return business;
}

// requireAuth hides a pending claim's businessId (middleware/auth.js), so the
// session door puts it back for loadPendingClaim.
function sessionClaimant(req) {
  return { ...req.account, businessId: req.account.claimBusinessId ?? null };
}

async function sendCodeFor(account) {
  const business = await loadPendingClaim(account);
  const { sentTo, code } = await sendClaimCode({ account, business });
  return { sentTo, code: devOnlyToken(code) };
}

// A right code approves the claim outright, the same way the domain match
// does: rivals are rejected and the business lands on L1. SSM is still its
// own step (POST /businesses/me/ssm) — the inbox proves the business, not
// its registration.
async function verifyCodeFor(account, code) {
  const business = await loadPendingClaim(account);
  await checkClaimCode({ account, business, code });
  await approveClaimAndRejectRivals({
    accountId: account.id,
    businessId: business.id,
    verificationMethod: "email-code",
  });
}

function claimCodeFailure(res, err) {
  if (!(err instanceof ClaimCodeError)) throw err;
  const { status, message, attemptsLeft, expired } = err;
  return res.status(status).json({ error: message, attemptsLeft, expired });
}

router.post(
  "/me/claim/email-code",
  requireAuth,
  asyncHandler(async (req, res) => {
    try {
      res.json(await sendCodeFor(sessionClaimant(req)));
    } catch (err) {
      return claimCodeFailure(res, err);
    }
  }),
);

router.post(
  "/me/claim/email-code/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    try {
      await verifyCodeFor(sessionClaimant(req), req.body?.code);
    } catch (err) {
      return claimCodeFailure(res, err);
    }
    res.json(await loadAccountView(req.account.id));
  }),
);

// A business's logo. Public, like the listing it sits on. The bucket is
// private (see lib/documentStore.js), so the bytes come through here rather
// than from a bucket URL. logoUrl carries a version, so the file can be
// cached for a long time. The key is read from the row, never from the
// request, and only the types fetch-logos.mjs accepts are ever stored.
router.get(
  "/:id/logo",
  asyncHandler(async (req, res) => {
    const business = await prisma.business.findUnique({
      where: { id: req.params.id },
      select: { logoKey: true },
    });
    await sendStoredImage(res, business?.logoKey, "public, max-age=604800, immutable");
  }),
);

// The owner's own logo. Any approved claim, verified or not: a logo is the
// owner's to set like the description is (an edit, not a trust claim), and it
// replaces whatever scripts/fetch-logos.mjs found. logoSource "owner" /
// "owner-removed" tells that script never to touch this row again.
const OWNER_LOGO_MAX_BYTES = 1024 * 1024;
const OWNER_LOGO_MIN_PX = 64;

async function ownedBusinessForLogo(req, res) {
  if (!req.account.businessId || req.account.claimStatus !== "approved") {
    res.status(403).json({ error: "Claim this business before changing its logo." });
    return null;
  }
  return prisma.business.findUnique({
    where: { id: req.account.businessId },
    select: { id: true, logoKey: true, logoSource: true },
  });
}

// Only the owner's own earlier upload is deleted. A fetched logo is one file
// shared by every branch on that website, so it stays for the others.
async function dropOwnerFile(business) {
  if (business.logoSource === "owner" && business.logoKey?.startsWith(`logos/owner/${business.id}/`)) {
    await deleteObject(business.logoKey).catch(() => {});
  }
}

router.post(
  "/me/logo",
  requireAuth,
  rateLimit({ windowMs: 10 * 60 * 1000, max: 20, message: "Too many uploads. Wait a few minutes and try again." }),
  express.raw({ type: () => true, limit: OWNER_LOGO_MAX_BYTES }),
  asyncHandler(async (req, res) => {
    const business = await ownedBusinessForLogo(req, res);
    if (!business) return;
    if (!documentStoreReady()) {
      return res.status(503).json({ error: "Logo upload isn't set up yet. Please try again later." });
    }

    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    const info = buf ? inspectImage(buf) : null;
    if (!info || info.ext === "ico") {
      return res.status(400).json({ error: "Upload a PNG, JPG, WebP or GIF image." });
    }
    if (Math.min(info.w, info.h) < OWNER_LOGO_MIN_PX) {
      return res.status(400).json({ error: `That image is too small. Use one at least ${OWNER_LOGO_MIN_PX}×${OWNER_LOGO_MIN_PX} pixels.` });
    }

    const key = `logos/owner/${business.id}/${randomUUID()}.${info.ext}`;
    await putObject(key, buf, LOGO_CONTENT_TYPES[info.ext]);
    await dropOwnerFile(business);
    await prisma.business.update({
      where: { id: business.id },
      data: { logoKey: key, logoSource: "owner", logoCheckedAt: new Date() },
    });
    res.json(await loadAccountView(req.account.id));
  }),
);

router.delete(
  "/me/logo",
  requireAuth,
  asyncHandler(async (req, res) => {
    const business = await ownedBusinessForLogo(req, res);
    if (!business) return;
    await dropOwnerFile(business);
    await prisma.business.update({
      where: { id: business.id },
      data: { logoKey: null, logoSource: "owner-removed", logoCheckedAt: new Date() },
    });
    res.json(await loadAccountView(req.account.id));
  }),
);

export { router as businessRouter };