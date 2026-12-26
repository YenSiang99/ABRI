import { apiFetch } from "./client";

// Mirrors backend/src/routes/feedback.js, and the feedback and problem routes
// in backend/src/routes/opportunities.js and portfolio.js.

const post = (path, body = {}) => apiFetch(path, { method: "POST", body });

// What the business it's about can do with it.
const hideFeedback = (id) => post(`/feedback/${id}/hide`);
const showFeedback = (id) => post(`/feedback/${id}/show`);
const disputeFeedback = (id, { reason, note }) => post(`/feedback/${id}/dispute`, { reason, note });

// Resolves to { opportunity } once saved, or { toneIssue } when the tone
// check wants it reworded (postAnyway: true has ABRI check it instead).
const leaveFeedback = (opportunityId, { tags, comment, postAnyway = false }) =>
  post(`/opportunities/${opportunityId}/feedback`, { tags, comment, postAnyway });

// The same, for any past work: resolves to { feedback } or { toneIssue }.
const leaveWorkFeedback = (entryId, { tags, comment, postAnyway = false }) =>
  post(`/portfolio/${entryId}/feedback`, { tags, comment, postAnyway });

// Past work the caller hasn't left feedback on:
// [{ id, opportunityId, title, confirmedAt, role, business }]
const fetchFeedbackWaiting = () => apiFetch("/portfolio/feedback/waiting").then((d) => d.jobs);

// Private to ABRI. Resolves to the opportunity.
const reportProblem = (opportunityId, { reason, note }) =>
  post(`/opportunities/${opportunityId}/problem`, { reason, note }).then((d) => d.opportunity);

export {
  disputeFeedback,
  fetchFeedbackWaiting,
  hideFeedback,
  leaveFeedback,
  leaveWorkFeedback,
  reportProblem,
  showFeedback,
};
