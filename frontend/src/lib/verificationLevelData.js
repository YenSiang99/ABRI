import { CLAIMED, VERIFICATION_LEVELS } from "@/lib/verificationLevels";

// The verification ladder — what each level means, what it takes to reach it,
// and what it unlocks. ONE definition, read by two screens.
//
// It lived inside pages/app/Verify.jsx while that page was the only thing
// showing it. The Dashboard grew its own hardcoded copy, and the two drifted:
// the Dashboard's said "Progress to L3" to every member regardless of their
// actual level, and listed steps ("Complete optional eKYC", "Verify
// representative identity") that didn't match what this list says L3 needs.
// Two explainers giving different answers is worse than one, so there is now
// one.
//
// Starts at L1, not L0. An L0 business has no owner by definition — nobody is
// reading this page about it. Callers deriving a "current" index must handle
// findIndex returning -1 rather than assuming a match.
function buildVerificationLevelData(account, business) {
  const ssmDone = business.verificationLevel !== CLAIMED;
  return [
    {
      verificationLevel: VERIFICATION_LEVELS[1],
      blurb: "You claimed this business listing.",
      steps: [
        // No phone step: there is no SMS check yet, so it could never be
        // ticked and sat unchecked on every member's page.
        { id: "email", label: "Confirm your email", done: Boolean(account?.emailVerified) },
      ],
      unlocks: "Your profile page and directory listing.",
    },
    {
      verificationLevel: VERIFICATION_LEVELS[2],
      blurb: ssmDone
        ? "Our team reviewed your documents and researched your business."
        : business.ssm
          ? "We're checking your business. This usually takes a couple of working days."
          : "Send us your SSM number and documents, and our team checks your business.",
      steps: [
        { id: "ssm", label: "Documents reviewed", done: ssmDone },
        { id: "director", label: "Business checked by our team", done: ssmDone },
      ],
      unlocks: "The ABRI Verified badge, replying to and posting opportunities, connecting, endorsements and your NFC card.",
    },
    {
      verificationLevel: VERIFICATION_LEVELS[3],
      blurb: "Coming later: an ID check on the business owner.",
      steps: [
        { id: "id", label: "ID check", done: false },
        { id: "selfie", label: "Selfie match", done: false },
      ],
      unlocks: "Identity-Verified badge.",
    },
    {
      verificationLevel: VERIFICATION_LEVELS[4],
      blurb: "Coming later: a record of work completed with other businesses on ABRI.",
      steps: [
        { id: "tx1", label: "First completed project", done: false },
        { id: "tx3", label: "Projects with 3 different businesses", done: false },
      ],
      unlocks: "The Transaction-Trusted badge.",
    },
  ];
}

// The level the member is working towards, or null once they're at the top.
// Derived rather than hardcoded, which is the whole point of this module.
function nextVerificationLevel(account, business) {
  const levels = buildVerificationLevelData(account, business);
  const currentIndex = levels.findIndex((l) => l.verificationLevel === business.verificationLevel);
  return levels[currentIndex + 1] ?? null;
}

export { buildVerificationLevelData, nextVerificationLevel };
