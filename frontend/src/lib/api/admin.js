import { apiFetch, API_URL } from "./client";

// Mirrors backend/src/routes/admin.js.

// What members said in the welcome questions, added up.
// The follow-up emails, with a preview of each. kind: one of them, or "all".
const fetchMemberAnswers = () => apiFetch("/admin/member-answers");
const fetchAdminEmails = () => apiFetch("/admin/emails");
const setAdminEmail = (kind, on) => apiFetch(`/admin/emails/${kind}`, { method: "PUT", body: { on } });

function fetchAdminClaims() {
  return apiFetch("/admin/claims").then((data) => data.claims);
}

// confirmEmail: also confirm the claimant's email, so they can log in
// without the confirmation link (for an inbox our email can't reach).
function approveAdminClaim(accountId, { confirmEmail = false } = {}) {
  return apiFetch(`/admin/claims/${accountId}/approve`, {
    method: "POST",
    ...(confirmEmail ? { body: { confirmEmail: true } } : {}),
  });
}

// Wherever `reason` appears it is why: the server refuses the change without
// one and keeps it in the activity log.
function rejectAdminClaim(accountId, reason) {
  return apiFetch(`/admin/claims/${accountId}/reject`, { method: "POST", body: { reason } });
}

function revokeAdminClaim(accountId, reason) {
  return apiFetch(`/admin/claims/${accountId}/revoke`, { method: "POST", body: { reason } });
}

function verifySsm(businessId) {
  return apiFetch(`/admin/businesses/${businessId}/verify-ssm`, { method: "POST" });
}

function revokeSsm(businessId, reason) {
  return apiFetch(`/admin/businesses/${businessId}/revoke-ssm`, { method: "POST", body: { reason } });
}

// Sets the membership tier by hand — the only way to fulfil a sale until
// there's a payment page. `expiresAt` is an ISO date string or null, and is
// enforced: an expired tier drops to Free. `paid: true` records a SALE
// instead: a year that starts the day the business is SSM-Verified (now, if
// it already is), and `expiresAt` is ignored.
function setBusinessMembershipTier(businessId, { membershipTier, expiresAt, paid = false, reason } = {}) {
  return apiFetch(`/admin/businesses/${businessId}/membership-tier`, {
    method: "POST",
    body: { membershipTier, expiresAt: expiresAt || null, paid, reason },
  }).then((data) => data.business);
}

// Every endorsement an admin has been asked to look at, each with its full
// timeline and the reports raised against it. `status: "all"` also returns
// ones whose reports have already been marked reviewed.
// The SSM review queue: businesses that submitted a registration number and
// are still L1. That pair IS the pending state — there is no status column —
// so this list and the member's own screen can never disagree about who is
// waiting. See POST /businesses/me/ssm.
function fetchSsmReviews() {
  return apiFetch("/admin/ssm-reviews").then((data) => data.businesses);
}

// Turn down a submitted number. CLEARS it rather than flagging it, so the
// business returns to "nothing submitted" and can send a corrected one
// through the same door. The reason is for the activity log; the member isn't
// shown it.
// Where an admin opens one submitted file: streamed by the API behind the
// admin check, from a bucket nobody can link to directly.
function ssmDocumentUrl(id) {
  return `${API_URL}/admin/ssm-documents/${id}`;
}

function rejectSsm(businessId, reason) {
  return apiFetch(`/admin/businesses/${businessId}/reject-ssm`, { method: "POST", body: { reason } });
}

function fetchEndorsementReviews({ status } = {}) {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiFetch(`/admin/endorsement-reviews${query}`).then((data) => data.reviews);
}

// Moves a frozen endorsement out of under_review. `decision` is one of
// "return_to_receiver" | "send_back_to_sender" | "cancel"; `note` is
// required for send_back_to_sender and shown to both businesses. Resolves
// the endorsement's open reports as a side effect and returns the refreshed
// review card.
function decideEndorsementReview(id, { decision, note } = {}) {
  return apiFetch(`/admin/endorsement-reviews/${id}/decide`, {
    method: "POST",
    body: { decision, note },
  }).then((data) => data.review);
}

// The settled-endorsement path: records a verdict on a report without moving
// anything, since there's nothing left to move.
function resolveEndorsementFlag(id, { outcome, note } = {}) {
  return apiFetch(`/admin/endorsement-flags/${id}/resolve`, {
    method: "POST",
    body: { outcome, note },
  }).then((data) => data.flag);
}

// The Founding programme's two dates (backend lib/founding.js). Both ISO
// strings or null. Saving moves every business still on Founding Pro to the
// new end date; the response counts them.
function fetchFoundingSettings() {
  return apiFetch("/admin/settings/founding");
}

function saveFoundingSettings({ closesAt, proEndsAt, reason }) {
  return apiFetch("/admin/settings/founding", { method: "PUT", body: { closesAt, proEndsAt, reason } });
}

// The Businesses page. `params` is { page, pageSize, name, id, domain, email,
// location, category, verificationLevel, claimed }; blank values are dropped.
function fetchAdminBusinesses(params = {}) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== "" && v != null) query.set(k, v);
  }
  return apiFetch(`/admin/businesses?${query}`);
}

function createAdminBusiness(body) {
  return apiFetch("/admin/businesses", { method: "POST", body }).then((d) => d.business);
}

function updateAdminBusiness(id, body) {
  return apiFetch(`/admin/businesses/${id}`, { method: "PATCH", body }).then((d) => d.business);
}

function deleteAdminBusiness(id, reason) {
  return apiFetch(`/admin/businesses/${id}`, { method: "DELETE", body: { reason } });
}

// params: { page, pageSize, email, name, verified, claimStatus }; blank
// values are dropped.
function fetchAdminAccounts(params = {}) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== "" && v != null) query.set(k, v);
  }
  return apiFetch(`/admin/accounts?${query}`);
}

// body: any of { name, phone, role, email, emailVerified }, with `reason`.
function updateAdminAccount(id, body) {
  return apiFetch(`/admin/accounts/${id}`, { method: "PATCH", body }).then((d) => d.account);
}

// releaseBusiness must be true to delete an approved claimant: their
// business goes back to unclaimed.
function deleteAdminAccount(id, { releaseBusiness = false, reason } = {}) {
  return apiFetch(`/admin/accounts/${id}`, {
    method: "DELETE",
    body: { releaseBusiness, reason },
  });
}

// A business's card link, minted on first ask: { token, url, createdAt }.
// For whoever programs the NFC tag or prints the QR code.
function fetchAdminBusinessCard(id) {
  return apiFetch(`/admin/businesses/${id}/card`).then((data) => data.card);
}

// The activity log. params: { businessId, q, area, page, pageSize }.
function fetchAudit(params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null));
  return apiFetch(`/admin/audit?${query}`);
}

function fetchUpgradeRequests() {
  return apiFetch("/admin/upgrade-requests").then((data) => data.requests);
}

function dismissUpgradeRequest(id, reason) {
  return apiFetch(`/admin/upgrade-requests/${id}/dismiss`, { method: "POST", body: { reason } });
}

// Held and disputed feedback, and problem reports (backend/src/routes/admin.js).
function fetchAdminFeedback() {
  return apiFetch("/admin/feedback").then((d) => d.feedback);
}

// decision: "publish" | "remove"; removing needs a reason.
function decideAdminFeedback(id, decision, reason) {
  return apiFetch(`/admin/feedback/${id}/decide`, { method: "POST", body: { decision, reason } });
}

// What the member wrote in a report. Each opening is kept in the activity log.
function openProblemReport(id) {
  return apiFetch(`/admin/problem-reports/${id}/open`, { method: "POST" }).then((d) => d.note);
}

// status: "open" | "closed"
function fetchProblemReports(status = "open") {
  return apiFetch(`/admin/problem-reports?status=${status}`).then((d) => d.reports);
}

function closeProblemReport(id, note) {
  return apiFetch(`/admin/problem-reports/${id}/close`, { method: "POST", body: { note } });
}

export {
  fetchMemberAnswers,
  fetchAdminEmails,
  setAdminEmail,
  fetchUpgradeRequests,
  dismissUpgradeRequest,
  fetchAudit,
  fetchAdminFeedback,
  decideAdminFeedback,
  fetchProblemReports,
  openProblemReport,
  closeProblemReport,
  fetchAdminBusinessCard,
  fetchAdminAccounts,
  updateAdminAccount,
  deleteAdminAccount,
  fetchAdminBusinesses,
  createAdminBusiness,
  updateAdminBusiness,
  deleteAdminBusiness,
  fetchFoundingSettings,
  saveFoundingSettings,
  fetchSsmReviews,
  rejectSsm,
  ssmDocumentUrl,
  fetchAdminClaims,
  approveAdminClaim,
  rejectAdminClaim,
  revokeAdminClaim,
  verifySsm,
  revokeSsm,
  setBusinessMembershipTier,
  fetchEndorsementReviews,
  decideEndorsementReview,
  resolveEndorsementFlag,
};
