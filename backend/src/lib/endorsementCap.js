// How many endorsements a business may give per rolling 30-day window, by
// membershipTier. Rolling rather than calendar-month: a calendar-month cap
// lets someone burn their whole allotment on the last day of the month and
// get a fresh batch the next day, at identical implementation cost to a
// rolling window.
//
// This map and the membershipTier union in schema.prisma have to change in
// the same commit, always. A plan value with no entry here used to fall
// back to a hardcoded key, so a rename made every lookup miss AND the
// fallback key vanish — cap became undefined, `submittedCount >= cap` was
// always false, and the limit quietly stopped existing. It now falls back
// to the most restrictive tier instead ("tier" here means the MEMBERSHIP
// tier — after Aug 2026 that is the only thing the word can mean), so the
// failure mode of an unknown
// plan is "too strict" (visible, complained about) rather than "no limit
// at all" (invisible, and exactly what the cap is there to prevent).
//
// Free is 0, and that is a paywall rather than a quota: a Free business
// cannot give an endorsement at all. The cap is not what enforces it — POST
// /endorsements asks lib/entitlements.js's `giveEndorsement` first, so a Free member
// gets a priced door ("Giving endorsements is part of Plus") instead of this
// module's wording, which would tell them they had used up a limit of zero.
// The 0 is here so the two can't disagree: if the entitlement check were
// ever removed, the cap would still hold.
const ENDORSEMENT_CAP_BY_MEMBERSHIP_TIER = { free: 0, plus: 20, pro: 40, enterprise: 100 };
// Now 0, which makes the unknown-plan fallback a total block rather than a
// tight quota. Still the intended direction — see below — and it matches
// what entitlements.js does with the same unknown value, which denies every
// feature and warns. An off-union plan should fail the same way everywhere.
const ENDORSEMENT_CAP_FALLBACK = Math.min(...Object.values(ENDORSEMENT_CAP_BY_MEMBERSHIP_TIER));
const ENDORSEMENT_CAP_WINDOW_DAYS = 30;

function endorsementCapFor(membershipTier) {
  const cap = ENDORSEMENT_CAP_BY_MEMBERSHIP_TIER[membershipTier];
  if (cap === undefined) {
    // Warn rather than throw: an off-union plan value is a bug in our data,
    // but it's not the endorsing member's bug and they shouldn't get a 500
    // for it. Without this line the only symptom is a member quietly
    // capped at 3 and eventually complaining — which is us finding out
    // from the customer instead of from the logs.
    console.warn(
      `[endorsementCap] Unknown membershipTier ${JSON.stringify(membershipTier)} — ` +
        `falling back to the strictest cap (${ENDORSEMENT_CAP_FALLBACK}/30d).`
    );
    return ENDORSEMENT_CAP_FALLBACK;
  }
  return cap;
}

function endorsementCapWindowStart() {
  return new Date(Date.now() - ENDORSEMENT_CAP_WINDOW_DAYS * 24 * 60 * 60 * 1000);
}

// The first plan up that lets a business give more, if there is one.
function nextEndorsementTier(tier) {
  const cap = endorsementCapFor(tier);
  return Object.keys(ENDORSEMENT_CAP_BY_MEMBERSHIP_TIER).find((t) => ENDORSEMENT_CAP_BY_MEMBERSHIP_TIER[t] > cap);
}

export { nextEndorsementTier, endorsementCapFor, endorsementCapWindowStart };
