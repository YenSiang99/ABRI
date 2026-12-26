// A business asked by email has no name we can give until it confirms.
const invitee = (name) => (name === "Someone" ? "The business you invited" : name);

// Message text per ActivityEvent.type, generated server-side so new event
// types just add a map entry rather than needing frontend changes. Keyed
// by type; each fn takes the actor business's name.
const ACTIVITY_MESSAGES = {
  // Portfolio entries. "says you worked together" rather than "logged an
  // portfolio entry": the reader has to be able to tell at a glance that a CLAIM
  // has been made about them which they are being asked to agree with, not
  // that a record already exists.
  portfolio_proposed: (actorName) => `${actorName} says you worked together.`,
  portfolio_confirmed: (actorName) => `${actorName} confirmed the work you did together.`,
  // Proposer only, and it names the decision because there was one — somebody
  // actively said this did not happen, which the proposer is entitled to know.
  portfolio_declined: (actorName) => `${invitee(actorName)} says you didn't work together.`,
  // Proposer only, and worded so it names no culprit. Nobody declined this; it
  // sat for 14 days and lapsed. Same distinction endorsement_expired exists for:
  // without a separate type the proposer is told they were refused by a
  // business that never did anything. "14 days" mirrors EXPIRY_DAYS in
  // lib/portfolio.js and cannot be imported (that module imports this one).
  portfolio_expired: (actorName) =>
    `${invitee(actorName)} didn't confirm your past work in time, so it was taken off your list.`,
  endorsement_submitted: (actorName) => `${actorName} sent you an endorsement to review.`,
  endorsement_published: (actorName) => `${actorName} accepted your endorsement.`,
  endorsement_cancelled: (actorName) => `${actorName} cancelled your endorsement.`,
  // Distinct from endorsement_cancelled because the two are different facts about
  // a relationship: one is a decision the counterparty made, the other is
  // nobody getting round to it. Both land the endorsement on "cancelled", so
  // without a separate type the giver is told they were declined by a
  // business that never actually did anything.
  //
  // Worded so it names no culprit — the counterparty appears as the subject
  // of the endorsement, not as someone who acted. "14 days" mirrors EXPIRY_DAYS in
  // lib/endorsementExpiry.js; it can't be imported (that module imports this one),
  // so change both together.
  endorsement_expired: (actorName) =>
    `Your endorsement of ${actorName} expired after 14 days without a response.`,
  endorsement_reverted: (actorName) => `${actorName} sent your endorsement back for edits.`,
  // The one event that names no next step for the recipient — a flagged
  // endorsement is an admin's to move, so telling the giver to do anything would
  // be wrong. See the flag route in routes/endorsements.js.
  endorsement_flagged: (actorName) => `${actorName} flagged your endorsement for admin review.`,
  endorsement_revised: (actorName) => `${actorName} updated their endorsement of you — ready for review.`,

  // The three connection events, and the distinction that matters most:
  // connection_added is a fact, connection_requested is a to-do. Only a card
  // tap produces the first now (AUTO_ACCEPT_SOURCES in lib/connections.js) —
  // a directory connect asks, and wording it like a done deal is how it
  // sits unanswered because the reader was told it had already happened.
  //
  // All three go only to the side that didn't press the button. There is no
  // removal, decline or unfollow counterpart on purpose: "X removed you",
  // "X declined you" and "X stopped following you" are hostile notifications
  // the reader can do nothing about.
  connection_added: (actorName) => `${actorName} connected with you.`,
  connection_requested: (actorName) => `${actorName} wants to connect with you.`,
  connection_accepted: (actorName) => `${actorName} accepted your connection request.`,

  // Admin decisions on a flagged endorsement. These take no actorName — an admin
  // isn't a business, so the event carries actorBusinessId null and there is
  // no name to interpolate. Both parties get one each time, worded from
  // their own side, because an endorsement coming out of review changes what each
  // of them can do next.
  endorsement_review_returned_receiver: () =>
    "An admin reviewed the flagged endorsement — it's back with you to accept, send back or cancel.",
  endorsement_review_returned_giver: () =>
    "An admin reviewed the flagged endorsement — it's back with the business you endorsed.",
  endorsement_review_sent_back_giver: () =>
    "An admin reviewed the flagged endorsement and sent it back for you to edit.",
  endorsement_review_sent_back_receiver: () =>
    "An admin reviewed the flagged endorsement and sent it back to be edited.",
  endorsement_review_cancelled: () => "An admin cancelled the flagged endorsement after reviewing it.",

  // ─── SSM verification ────────────────────────────────────────────────────
  // Both carry no actor: an admin ruled on these, and staff never appear as
  // an actor in a member-facing feed.
  //
  // The rejection names the NEXT ACTION rather than the fault, because it
  // cannot name the fault: this table has no detail column, so every message
  // here is generated from the type alone and the admin's reasoning has
  // nowhere to travel. See the comment on POST /admin/businesses/:id/
  // reject-ssm. "Check it against your documents and submit again" is true
  // whatever the reason was, which is what makes it safe to say blind.
  ssm_verified: () =>
    "Our team has verified your business — you're now ABRI Verified.",
  ssm_rejected: () =>
    "We couldn't verify your business yet. Check your registration number and documents and submit them again.",

  // ─── Businesses you get notifications for ─────────────────────────────────
  //
  // The bell on a business (Dec 2026: "like YouTube"). Since then the watched
  // business is the event's actor, so each sentence can name it and the link
  // goes to its profile. The four level messages differ because the direction
  // matters: "they lost a level" should stop you, "they're verified" lets you
  // proceed. The fallback name covers a business deleted since.
  watched_business_claimed: (name) => `${name || "A business you get notifications for"} has been claimed by its owner.`,
  watched_business_verified: (name) => `${name || "A business you get notifications for"} is now ABRI Verified.`,
  watched_business_downgraded: (name) =>
    `${name || "A business you get notifications for"} has lost a verification level. Worth a look before you deal with them.`,
  watched_business_unclaimed: (name) =>
    `${name || "A business you get notifications for"} is unclaimed again: its owner's claim was revoked.`,
  watched_business_endorsed: (name) => `${name || "A business you get notifications for"} received a new endorsement.`,
  watched_business_posted: (name) => `${name || "A business you get notifications for"} posted an opportunity.`,

  opportunity_reply: (actorName) => `${actorName} replied to your opportunity — they'd like to work with you.`,
  opportunity_picked: (actorName) => `${actorName} chose your business for their opportunity.`,
  // No longer written (progress updates were retired Dec 2026); kept so old
  // notifications still read.
  project_update: (actorName) => `${actorName} posted a progress update on your project.`,
  project_completed: (actorName) => `${actorName} marked the work they chose you for as completed. It's on your profile as past work.`,
  project_cancelled: (actorName) => `${actorName} closed the opportunity they chose you for.`,
  feedback_received: (actorName) => `${actorName} left feedback on a job you did together.`,
  // ABRI's decision on feedback the reader disputed.
  feedback_kept: () => "ABRI checked the feedback you disputed and kept it. You can still hide it.",
  feedback_removed: () => "ABRI took down the feedback you disputed.",
  // No longer written (Feedback replaced star reviews, Dec 2026); kept so old
  // notifications still read.
  review_received: (actorName) => `${actorName} left a review of the work you did for them.`,
};

function messageFor(type, actorName) {
  const build = ACTIVITY_MESSAGES[type];
  return build ? build(actorName ?? "Someone") : "Something happened.";
}

// Returns an unawaited Prisma promise — pass `prisma` directly, or a `tx`
// client inside an interactive transaction, so callers can bundle this
// into the same prisma.$transaction([...]) as the Endorsement update it
// accompanies and the two can never drift apart.
// opportunityId is optional and only set on opportunity_* / project_* events,
// so the notification can open the opportunity it is about.
function createActivityEvent(client, { businessId, actorBusinessId, type, opportunityId = null }) {
  return client.activityEvent.create({ data: { businessId, actorBusinessId, type, opportunityId } });
}

// How many events we retain per business. Deliberately larger than the 20
// the feed renders, so pruning can never eat a row that's still on screen.
//
// A per-business cap rather than a time-based TTL: this table is the notify
// step of the give-first loop, and an endorsement stays actionable for 14 days
// (EXPIRY_DAYS in lib/endorsementExpiry.js), so any TTL shorter than that would
// delete the notification while the thing it's about is still waiting on
// the reader. A cap has no such window — a dormant business keeps its last
// 50 events however old they are — while still bounding the worst case that
// actually matters for storage: one busy business flooding the table.
const ACTIVITY_KEEP_PER_BUSINESS = 50;

// The one raw query in this codebase. "Delete everything except the newest
// N for this business" has no deleteMany form — the Prisma equivalent is a
// findMany to locate the cutoff row followed by a compound-OR deleteMany to
// handle createdAt ties, i.e. two round trips on a read path that runs on
// every dashboard load. ORDER BY ... OFFSET over ids says it once, ties
// included, and rides the @@index([businessId, createdAt]) already declared
// for the feed. Interpolations are Prisma template parameters, not string
// concatenation.
function pruneActivityEvents(client, businessId) {
  return client.$executeRaw`
    DELETE FROM "ActivityEvent"
    WHERE id IN (
      SELECT id FROM "ActivityEvent"
      WHERE "businessId" = ${businessId}
      ORDER BY "createdAt" DESC, id DESC
      OFFSET ${ACTIVITY_KEEP_PER_BUSINESS}
    )
  `;
}

export { messageFor, createActivityEvent, pruneActivityEvents, ACTIVITY_KEEP_PER_BUSINESS };
