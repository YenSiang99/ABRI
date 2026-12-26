import { membershipTierLabel } from "@/lib/membershipTiers";
import { verificationLevelLabel } from "@/lib/trustLabels";

// The words for the admin activity log. Entries store codes and raw values
// (backend lib/audit.js); this is the one place they become sentences.

const ACTION_TEXT = {
  "claim.approved": "Approved the claim",
  "claim.rejected": "Denied the claim",
  "claim.revoked": "Removed the claim",
  "verification.approved": "Marked ABRI Verified",
  "verification.rejected": "Turned down the SSM number",
  "verification.revoked": "Removed ABRI verification",
  "plan.changed": "Changed the plan",
  "plan.paid": "Recorded a payment",
  "plan.started": "Paid plan started",
  "plan.expired": "Plan ended, moved to Free",
  "plan.request_dismissed": "Dismissed an upgrade request",
  "founding.granted": "Joined the Founding programme",
  "founding.dates_changed": "Changed the Founding dates",
  "business.created": "Added the business",
  "business.edited": "Edited the business",
  "business.deleted": "Deleted the business",
  "account.edited": "Edited the account",
  "account.email_changed": "Changed the login email",
  "account.deleted": "Deleted the account",
  "card.reissued": "Reissued the card",
  "endorsement.decided": "Decided a flagged endorsement",
  "endorsement.report_resolved": "Resolved an endorsement report",
  "feedback.published": "Published feedback",
  "feedback.removed": "Removed feedback",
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
  { value: "business,card", label: "Businesses" },
  { value: "account,admin", label: "Accounts and admins" },
  { value: "endorsement,feedback,problem,review", label: "Endorsements and feedback" },
];

// Fields that are a fact about the change, not something that went from one
// value to another; shown without the arrow.
const ONE_SIDED = new Set(["membersMoved", "accountsDeleted", "outcome"]);

const actionText = (action) => ACTION_TEXT[action] ?? action;
const fieldText = (field) =>
  FIELD_TEXT[field] ?? field.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).toLowerCase().replace(/^./, (c) => c.toUpperCase());

function valueText(field, value) {
  if (value === null || value === "") return field === "membershipTierExpiresAt" ? "no end" : "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (field === "membershipTier" || field === "pendingMembershipTier") return membershipTierLabel[value] ?? value;
  if (field === "verification") return verificationLevelLabel[value] ?? value;
  if (/^\d{4}-\d\d-\d\dT/.test(value)) {
    return new Date(value).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" });
  }
  return Array.isArray(value) ? value.join(", ") : String(value);
}

// The same length the server asks for.
const hasReason = (reason) => reason.trim().length >= 5;

export { AUDIT_AREAS, ONE_SIDED, actionText, fieldText, valueText, hasReason };
