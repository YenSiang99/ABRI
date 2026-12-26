import { usageFor } from "./limits.js";
import { openUpgradeRequest } from "./upgradeRequests.js";
import { logoUrlFor } from "./logoUrl.js";
import { prisma } from "../prisma.js";
import { ENDORSABLE_VERIFICATION_LEVELS } from "./verificationLevels.js";
import { serializeAccount } from "./serialize.js";
import { endorsementLevelFor } from "./endorsementLevel.js";
import {
  confirmedPortfolioFor,
  portfolioSummaryFor,
  serializePortfolioEntry,
} from "./portfolio.js";
import { verificationTimelineFor } from "./verificationTimeline.js";
import { claimCodeTarget, maskEmail } from "./claimCode.js";
import { ownerCompleteness } from "./profileCompleteness.js";

// Shapes a Business row (with its endorsementsReceived relation loaded) into what
// the frontend expects: endorsementCount/endorsementLevel derived at read time (never
// stored, per schema.prisma) plus a flat `endorsements` list mirroring the old
// mock store's shape so components like EndorsementListItem don't need to branch
// on where the data came from.
//
// Filters to status: "published" here, defensively, rather than relying on
// every caller's query to have already filtered — an endorsement only becomes a
// trust signal once its receiver has accepted it (see the Endorsement review
// state machine in schema.prisma); pending/reverted/under_review/cancelled
// rows must never count toward endorsementCount/endorsementLevel or appear in the public
// `endorsements` list.
// Billing columns are for the business itself and for admins, never for
// whoever is looking at it. They live on the same row as the public profile
// fields, so any handler that spreads a raw Business row leaks them — which
// is what routes/businesses.js does, deliberately, for both the directory
// list and the public profile (see the comment on GET /:id explaining why
// those don't go through serializeBusiness).
//
// Exported as an omit rather than a public allowlist on purpose: a new
// PUBLIC column should appear on profiles automatically, while a new
// BILLING column is the kind you have to opt into exposing. Adding one
// means adding it here.
//
// That reasoning held up when the contact columns arrived: website, address
// and openingHours are public and needed no edit here at all, which is
// exactly the case this shape was chosen for. There are now TWO private
// groups, though — see omitContactFields below, and read publicBusinessView
// before adding a third.
function omitBillingFields(business) {
  const {
    membershipTier: _membershipTier,
    membershipTierStartedAt: _membershipTierStartedAt,
    membershipTierExpiresAt: _membershipTierExpiresAt,
    membershipTierGrant: _membershipTierGrant,
    pendingMembershipTier: _pendingMembershipTier,
    isFoundingMember: _isFoundingMember,
    ...publicFields
  } = business;
  return publicFields;
}

// Sibling of omitBillingFields — same shape, different reason. Billing is
// private because it's ours; contact is private because it's the thing
// members pay to publish and scrapers pay nothing to harvest.
//
// Unlike billing, this omit is CONDITIONAL: whether it applies depends on the
// viewer, so it is never called directly by a route. Call publicBusinessView.
//
// Adding a PRIVATE column means adding it here, or it leaks by default.
// Adding a PUBLIC one still means doing nothing. If a THIRD private group
// ever appears, stop and switch this file to an explicit public allowlist
// rather than adding a third omit — at three groups the "do nothing" default
// stops being a convenience and starts being the reason something leaked.
function omitContactFields(business) {
  const {
    phone: _phone,
    whatsapp: _whatsapp,
    email: _email,
    ...rest
  } = business;
  return rest;
}

// The one serializer for a Business row leaving the server to somebody who is
// NOT that business and NOT an admin. Every public route should call this and
// nothing else — grep for omitBillingFields( and omitContactFields( and
// expect zero hits outside this file.
//
// It exists because the two omits must never be applied one-and-not-the-
// other. Before it, omitBillingFields was spread by hand at each call site;
// adding a second, conditional omit would have doubled the number of ways
// that goes wrong — silently, and in the leaking direction both times.
// Composing them here turns "did you remember both omits?" into "did you use
// the public serializer?", which a reviewer can actually check.
//
// showContact comes from contactVisibility(business, viewer) and MUST be
// computed on the RAW row, before this function runs: omitBillingFields
// strips membershipTier, so can() asked about this function's output would
// deny everything and every business would silently look free. Same trap the
// testimonials gate in routes/businesses.js already warns about.
// The explicit public allowlist, and the reason this file stopped using omits
// alone.
//
// omitContactFields' own comment set the trigger: "If a THIRD private group
// ever appears, stop and switch this file to an explicit public allowlist
// rather than adding a third omit — at three groups the 'do nothing' default
// stops being a convenience and starts being the reason something leaked."
//
// The third group arrived with the registration number. `ssmNormalized` is an
// internal lookup key that must never leave the server, and `ssm` itself is
// conditional on something neither existing omit could express — see below.
// So the default flipped: a new column is now PRIVATE until it is named here,
// which is the direction that fails safe.
//
// The two omits are kept rather than deleted. They still state WHY each group
// is private, and serializeBusiness (the owner's own view) applies neither —
// so the allowlist and the omits together are what make "public" and "mine"
// two different shapes rather than one shape with holes in it.
const PUBLIC_BUSINESS_FIELDS = [
  "id",
  "name",
  "category",
  "location",
  "verificationLevel",
  "description",
  "services",
  // Where to find them. Public on every plan — a business nobody can find the
  // door of doesn't upgrade, it leaves.
  "domain",
  "website",
  "linkedin",
  "facebook",
  "instagram",
  "tiktok",
  "address",
  // The map pin. Where the door is, like address — and no more precise than
  // the address already printed next to it.
  "lat",
  "lng",
  "openingHours",
  "createdAt",
  "updatedAt",
];

// Whether the registration number may be published.
//
// ONLY ONCE SOMEBODY HAS CHECKED IT. `ssm` is typed by the member at claim or
// through POST /businesses/me/ssm, and until an admin rules on it, it is an
// unverified assertion. Publishing it under a "Claimed" badge would put a
// number ABRI has not checked on a page whose entire purpose is that ABRI
// checks things — a false registration number attached to a real company
// name, published by us.
//
// At L2 and above the opposite is true: the number IS the evidence behind the
// badge, an admin matched it against the register, and Malaysian companies
// are required to display it anyway. So it becomes public exactly when it
// stops being a claim and starts being a finding.
//
// The owner and admins see it at every level, via serializeBusiness and the
// admin routes — neither goes through this function.
function ssmIsPublic(business) {
  return ENDORSABLE_VERIFICATION_LEVELS.has(business.verificationLevel);
}

function publicBusinessView(business, { showContact = false } = {}) {
  const view = {};
  for (const key of PUBLIC_BUSINESS_FIELDS) {
    if (key in business) view[key] = business[key];
  }
  if (ssmIsPublic(business)) view.ssm = business.ssm;
  const logoUrl = logoUrlFor(business);
  if (logoUrl) view.logoUrl = logoUrl;
  if (showContact) {
    // Named here rather than spread from the raw row, so the contact group
    // is as explicit as everything else above it.
    for (const key of ["phone", "whatsapp", "email"]) {
      if (key in business) view[key] = business[key];
    }
  }
  return view;
}

// The OWNER's own view. Deliberately does NOT go through publicBusinessView:
// billing columns belong to the business itself, and the contact columns are
// what makes "the owner always sees their own contact details" true without a
// special case anywhere else. Reached only via loadAccountView, i.e. /login,
// /auth/me and /verify-claim.
function serializeBusiness(business) {
  const { endorsementsReceived, endorsementsGiven, ...rest } = business;
  const published = endorsementsReceived.filter((v) => v.status === "published");
  const endorsementCount = published.length;
  // Both directions, because the top endorsement level ("leader") is the one rung
  // that rewards GIVING — 25 received AND 10 given. Passing only the received
  // count silently caps every business at "trusted", which is exactly how
  // that rung went unreachable for months.
  const endorsementsGivenPublished = (endorsementsGiven ?? []).filter((v) => v.status === "published").length;
  return {
    ...rest,
    logoUrl: logoUrlFor(business),
    endorsementCount,
    endorsementLevel: endorsementLevelFor({ received: endorsementCount, given: endorsementsGivenPublished }),
    // Who this business already has an endorsement OUT to, and where it stands.
    // Mirrors the 409 guard in routes/endorsements.js exactly: cancelled rows are
    // omitted because a cancelled pair may endorse again, and every other
    // status blocks a fresh POST /endorsements. Without this the client had no
    // way to know its own outgoing endorsements — /auth/me's `endorsements` is the
    // received direction — so every "endorse them" affordance rendered
    // unconditionally and failed on submit.
    endorsedFor: (endorsementsGiven ?? [])
      .filter((v) => v.status !== "cancelled")
      .map((v) => ({ businessId: v.toBusinessId, status: v.status })),
    endorsements: published.map((v) => ({
      id: v.id,
      fromBusinessId: v.fromBusinessId,
      fromName: v.fromBusiness.name,
      fromCategory: v.fromBusiness.category,
      fromVerificationLevel: v.fromBusiness.verificationLevel,
      // Joined through currentRevision rather than read off the Endorsement row:
      // the denormalized `testimonial` column this used to read is gone
      // (see schema.prisma), because it was the thing a revise overwrote.
      testimonial: v.currentRevision?.comment ?? null,
      date: v.createdAt,
    })),
  };
}

// Where an account without an approved business stands. null for an approved
// owner and for an admin. "none" is an account that has never claimed (a
// bare signup) or whose last claim lost — those two look the same to the
// member: there is nothing waiting, and the next move is to claim.
async function claimView(account, business) {
  if (account.isAdmin || account.claimStatus === "approved") return null;
  return {
    status: account.claimStatus === "pending" ? "pending" : account.claimStatus === "rejected" ? "rejected" : "none",
    business: business ? publicBusinessView(business) : null,
    // Masked, and only while pending: where an instant-claim code would go
    // (lib/claimCode.js). Null when the listing has no email on file, or shares it with another listing.
    codeEmail: account.claimStatus === "pending" ? maskEmail(await claimCodeTarget(business)) : null,
  };
}

// Single source of truth for "what does the frontend get back for a logged
// in account" — used by /login, /me, and /verify-claim so all three shape
// the response identically instead of drifting apart.
async function loadAccountView(accountId) {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    include: {
      business: {
        include: {
          endorsementsReceived: {
            include: {
              fromBusiness: { select: { name: true, category: true, verificationLevel: true } },
              currentRevision: { select: { comment: true } },
            },
            orderBy: { createdAt: "desc" },
          },
          // Two scalars, no joins — this feeds the client's "can I endorse
          // them" gate, which needs the target and the status and nothing
          // else. The testimonials on this side belong to /endorsements/given.
          endorsementsGiven: { select: { toBusinessId: true, status: true } },

        },
      },
    },
  });
  if (!account) return null;

  const { business, ...accountFields } = account;
  if (!business) {
    return { account: serializeAccount(accountFields), business: null, claim: await claimView(accountFields, null) };
  }

  // A claim that isn't approved gets the PUBLIC view of the listing it is
  // claiming, under `claim`, and `business: null` — the same answer
  // middleware/auth.js gives every other route. serializeBusiness below is
  // the OWNER's view (billing, contact, ssm); handing it to whoever submitted
  // a claim form would publish a listing's private columns to a stranger.
  if (accountFields.claimStatus !== "approved") {
    return {
      account: serializeAccount({ ...accountFields, businessId: null }),
      business: null,
      claim: await claimView(accountFields, business),
    };
  }

  // Fetched here rather than as a nested include, because the summary needs a
  // GROUPED read over the same rows and lib/portfolio.js already owns that
  // shape — inlining an include would mean a second implementation of the
  // distinct-counterparty rule that could disagree with the public profile's.
  //
  // Confirmed only, matching what GET /businesses/:id shows. An owner's page
  // that counted rows no visitor can see would tell them their profile carries
  // proof it does not.
  // The verification record rides along on the same terms as the portfolio,
  // and it is here for a reason worth stating: until now the owner was the one
  // person who could NOT see it. It has always been on the public profile, so
  // a counterparty could read "SSM verification revoked, August" while the
  // member whose profile it is had no surface that showed it — they would find
  // out from whoever had already read it.
  //
  // Same function the public route calls, so there is no owner-only variant of
  // this history. See lib/verificationTimeline.js: it deliberately keeps the
  // rows the feed drops, which is the half that can be unflattering.
  const [portfolioRows, portfolioSummary, verificationTimeline, usage, upgradeRequest, answers] = await Promise.all([
    confirmedPortfolioFor(business.id),
    portfolioSummaryFor(business.id),
    verificationTimelineFor(prisma, business),
    usageFor(business),
    openUpgradeRequest(business.id),
    prisma.businessAnswers.findUnique({ where: { businessId: business.id } }),
  ]);

  return {
    account: serializeAccount(accountFields),
    business: {
      ...serializeBusiness(business),
      // The owner's own percentage and what's missing. The directory sorts
      // on the same score, but the weights never leave the server.
      profileCompleteness: ownerCompleteness(business),
      entries: portfolioRows.map((e) => serializePortfolioEntry(e, business.id)),
      portfolioSummary,
      verificationTimeline,
      // This month's allowances and what's used (lib/limits.js), and the plan
      // they've asked for, if an admin hasn't dealt with it yet.
      usage,
      upgradeRequest,
      // The welcome questions; null until they've been asked.
      answers,
    },
  };
}

export {
  loadAccountView,
  serializeBusiness,
  omitBillingFields,
  omitContactFields,
  publicBusinessView,
};
