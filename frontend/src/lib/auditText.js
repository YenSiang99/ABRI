import { membershipTierLabel } from "@/lib/membershipTiers";
import { DISPUTE_REASONS, PROBLEM_REASONS } from "@/lib/feedback";
import { verificationLevelLabel } from "@/lib/trustLabels";

// The words for the admin activity log. Entries store codes and raw values
// (backend lib/audit.js); this is the one place they become sentences.

const ACTION_TEXT = {
  "claim.submitted": "Claimed the business",
  "claim.approved": "Approved the claim",
  "claim.rejected": "Denied the claim",
  "claim.revoked": "Removed the claim",
  "verification.document_added": "Added a registration document",
  "verification.document_removed": "Removed a registration document",
  "verification.submitted": "Sent the SSM number for review",
  "verification.approved": "Marked ABRI Verified",
  "verification.rejected": "Turned down the SSM number",
  "verification.revoked": "Removed ABRI verification",
  "plan.requested": "Asked for an upgrade",
  "plan.changed": "Changed the plan",
  "plan.paid": "Recorded a payment",
  "plan.started": "Paid plan started",
  "plan.expired": "Plan ended, moved to Free",
  "plan.request_dismissed": "Dismissed an upgrade request",
  "founding.granted": "Joined the Founding programme",
  "founding.dates_changed": "Changed the Founding dates",
  "email.turned_off": "Turned off an email",
  "email.turned_on": "Turned on an email",
  "business.created": "Added the business",
  "business.edited": "Edited the business",
  "business.deleted": "Deleted the business",
  "account.edited": "Edited the account",
  "account.password_reset": "Reset their password",
  "account.sign_in_added": "Added a way to sign in",
  "account.devices_signed_out": "Signed out other devices",
  "account.email_changed": "Changed the login email",
  "account.deleted": "Deleted the account",
  "card.reissued": "Reissued the card",
  "opportunity.posted": "Posted an opportunity",
  "opportunity.replied": "Replied to an opportunity",
  "opportunity.reply_withdrawn": "Withdrew a reply",
  "opportunity.business_chosen": "Chose a business",
  "opportunity.completed": "Marked a job completed",
  "opportunity.closed": "Closed an opportunity",
  "work.added": "Added past work",
  "work.invited": "Added past work and emailed an invitation",
  "work.confirmed": "Confirmed past work",
  "work.declined": "Said past work wasn't theirs",
  "work.withdrawn": "Withdrew past work",
  "work.hidden": "Hid past work from their profile",
  "work.shown": "Put past work back on their profile",
  "connection.requested": "Asked to connect",
  "connection.made": "Connected by card",
  "connection.accepted": "Accepted a connection",
  "connection.declined": "Declined a connection",
  "connection.withdrawn": "Withdrew a connection request",
  "connection.removed": "Removed a connection",
  "endorsement.given": "Gave an endorsement",
  "endorsement.accepted": "Accepted an endorsement",
  "endorsement.sent_back": "Sent an endorsement back for changes",
  "endorsement.revised": "Changed an endorsement",
  "endorsement.cancelled": "Turned down an endorsement",
  "endorsement.reported": "Reported an endorsement",
  "endorsement.decided": "Decided a flagged endorsement",
  "endorsement.report_resolved": "Resolved an endorsement report",
  "feedback.given": "Left feedback",
  "feedback.hidden": "Hid feedback from their profile",
  "feedback.shown": "Put feedback back on their profile",
  "feedback.disputed": "Disputed feedback",
  "feedback.published": "Published feedback",
  "feedback.removed": "Removed feedback",
  "problem.reported": "Reported a problem to ABRI",
  "problem.opened": "Read a problem report",
  "problem.closed": "Closed a problem report",
  "review.published": "Published a client review",
  "review.removed": "Removed a client review",
  "admin.granted": "Made an admin",
  "admin.revoked": "Removed as admin",
  "admin.mfa_enabled": "Set up their authenticator app",
  "admin.mfa_reset": "Reset an authenticator app",
};

const FIELD_TEXT = {
  membershipTier: "Plan",
  membershipTierExpiresAt: "Ends",
  membershipTierGrant: "Granted by",
  pendingMembershipTier: "Paid, waiting for verification",
  requestedPlan: "Plan asked for",
  approvedBy: "Approved by",
  reasonPicked: "Reason",
  signInMethod: "Sign-in",
  role: "Job title",
  isFoundingMember: "Founding member",
  closesAt: "Programme closes",
  proEndsAt: "Founding Pro ends",
  membersMoved: "Members moved",
  accountsDeleted: "Accounts deleted",
  emailVerified: "Email confirmed",
  isAdmin: "Admin",
  ssm: "SSM number",
};

// The filter on the Activity page: action prefixes, as GET /admin/audit takes.
const AUDIT_AREAS = [
  { value: "plan,founding", label: "Plans" },
  { value: "claim,verification", label: "Claims and verification" },
  { value: "opportunity,work,problem", label: "Opportunities and past work" },
  { value: "connection", label: "Connections" },
  { value: "business,card", label: "Businesses" },
  { value: "account,admin", label: "Accounts and admins" },
  { value: "email", label: "Emails" },
  { value: "endorsement,feedback,review", label: "Endorsements and feedback" },
];

// Fields that are a fact about the change, not something that went from one
// value to another; shown without the arrow.
const ONE_SIDED = new Set([
  "membersMoved",
  "accountsDeleted",
  "outcome",
  "approvedBy",
  "reasonPicked",
  "signInMethod",
  "devices",
  "document",
  "invited",
]);

// Who did it, as GET /admin/audit takes it.
const AUDIT_BY = [
  { value: "admin", label: "Admins" },
  { value: "member", label: "Members" },
  { value: "system", label: "Automatic" },
  { value: "", label: "Everyone" },
];

// Codes stored as they are, in words.
const REASON_TEXT = Object.fromEntries([...PROBLEM_REASONS, ...DISPUTE_REASONS]);
const VALUE_TEXT = {
  approvedBy: {
    "email-confirmed": "confirming their email",
    "domain-auto": "an email at the business's domain",
    "email-match": "the listing's own email",
    "email-code": "a code sent to the listing's email",
  },
  reasonPicked: REASON_TEXT,
  document: { registration: "registration", supporting: "supporting" },
};

const actionText = (action) => ACTION_TEXT[action] ?? action;
const fieldText = (field) =>
  FIELD_TEXT[field] ?? field.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).toLowerCase().replace(/^./, (c) => c.toUpperCase());

function valueText(field, value) {
  if (value === null || value === "") return field === "membershipTierExpiresAt" ? "no end" : "none";
  if (VALUE_TEXT[field]) return VALUE_TEXT[field][value] ?? String(value).replaceAll("_", " ");
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (field === "membershipTier" || field === "pendingMembershipTier" || field === "requestedPlan") return membershipTierLabel[value] ?? value;
  if (field === "verification") return verificationLevelLabel[value] ?? value;
  if (/^\d{4}-\d\d-\d\dT/.test(value)) {
    return new Date(value).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" });
  }
  return Array.isArray(value) ? value.join(", ") : String(value);
}

// The same length the server asks for.
const hasReason = (reason) => reason.trim().length >= 5;

export { AUDIT_AREAS, AUDIT_BY, ONE_SIDED, actionText, fieldText, valueText, hasReason };
