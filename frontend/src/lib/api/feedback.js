import { apiFetch } from "./client";

// Mirrors backend/src/routes/feedback.js, and the feedback and problem routes
// in backend/src/routes/opportunities.js.

const post = (path, body = {}) => apiFetch(path, { method: "POST", body });

// { count, topTags: [{ tag, count }], feedback }. The business itself also
// gets what isn't public. The three below resolve to the same, fresh.
const fetchFeedback = (businessId) => apiFetch(`/feedback?businessId=${encodeURIComponent(businessId)}`);
const hideFeedback = (id) => post(`/feedback/${id}/hide`);
const showFeedback = (id) => post(`/feedback/${id}/show`);
const disputeFeedback = (id, { reason, note }) => post(`/feedback/${id}/dispute`, { reason, note });

// Resolves to { opportunity } once saved, or { toneIssue } when the tone
// check wants it reworded (postAnyway: true has ABRI check it instead).
const leaveFeedback = (opportunityId, { tags, comment, postAnyway = false }) =>
  post(`/opportunities/${opportunityId}/feedback`, { tags, comment, postAnyway });

// Completed jobs the caller hasn't left feedback on: [{ id, title, closedAt, role, business }]
const fetchFeedbackWaiting = () => apiFetch("/opportunities/feedback/waiting").then((d) => d.jobs);

// Private to ABRI. Resolves to the opportunity.
const reportProblem = (opportunityId, { reason, note }) =>
  post(`/opportunities/${opportunityId}/problem`, { reason, note }).then((d) => d.opportunity);

export {
  disputeFeedback,
  fetchFeedback,
  fetchFeedbackWaiting,
  hideFeedback,
  leaveFeedback,
  reportProblem,
  showFeedback,
};
