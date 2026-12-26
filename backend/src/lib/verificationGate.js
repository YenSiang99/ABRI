import { ENDORSABLE_VERIFICATION_LEVELS } from "./verificationLevels.js";

// What waits for ABRI Verified: replying to and posting opportunities,
// sending connection requests, endorsing, and the card. Nothing is hidden:
// the member sees and fills in the real screen, and this is the answer when
// they press the last button (frontend components/app/Blocked.jsx shows it).
//
// Never gated, because they answer or finish something somebody else is
// waiting on: accepting a request, a card tap, choosing a business,
// completing, leaving feedback, withdrawing and closing.
//
// Call it before any plan check: being verified is free and comes first.
//   action: finishes "You can … once", e.g. "send this reply".
function requireVerified(business, action) {
  if (ENDORSABLE_VERIFICATION_LEVELS.has(business.verificationLevel)) return;
  // `ssm` set at L1 is what puts a business in the admin's review queue.
  const message = business.ssm
    ? `You can ${action} once we've verified your business, usually within a couple of working days.`
    : `You can ${action} once your business is ABRI Verified. Send us your SSM number and document, and we'll check it, usually within a couple of working days.`;
  throw Object.assign(new Error(message), { status: 403, requiresVerification: true });
}

export { requireVerified };
