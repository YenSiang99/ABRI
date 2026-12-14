import { apiFetch } from "./client";

// Mirrors backend/src/routes/opportunities.js. Every write returns the
// opportunity as the caller now sees it, so a page can replace its state with
// the response rather than re-fetching.

// view: "open" (default) | "mine" | "working"
function fetchOpportunities({ view = "open", category } = {}) {
  const params = new URLSearchParams({ view });
  if (category) params.set("category", category);
  return apiFetch(`/opportunities?${params}`).then((d) => d.opportunities);
}

function fetchOpportunity(id) {
  return apiFetch(`/opportunities/${id}`).then((d) => d.opportunity);
}

const post = (path, body) => apiFetch(path, { method: "POST", body }).then((d) => d.opportunity);

function createOpportunity({ title, detail, category }) {
  return post("/opportunities", { title, detail, category: category || undefined });
}

function replyToOpportunity(id, message) {
  return post(`/opportunities/${id}/replies`, { message });
}

function withdrawReply(id) {
  return apiFetch(`/opportunities/${id}/reply`, { method: "DELETE" }).then((d) => d.opportunity);
}

function pickPartners(id, replyIds) {
  return post(`/opportunities/${id}/pick`, { replyIds });
}

function postProjectUpdate(id, body) {
  return post(`/opportunities/${id}/updates`, { body });
}

function completeProject(id, note) {
  return post(`/opportunities/${id}/complete`, { note: note || undefined });
}

function closeOpportunity(id) {
  return post(`/opportunities/${id}/close`);
}

export {
  fetchOpportunities,
  fetchOpportunity,
  createOpportunity,
  replyToOpportunity,
  withdrawReply,
  pickPartners,
  postProjectUpdate,
  completeProject,
  closeOpportunity,
};
