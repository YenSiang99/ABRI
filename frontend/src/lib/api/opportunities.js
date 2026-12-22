import { API_URL, apiFetch } from "./client";

// Mirrors backend/src/routes/opportunities.js. Every write returns the
// opportunity as the caller now sees it, so a page can replace its state with
// the response rather than re-fetching.

// view: "open" (default) | "mine" | "working"
function fetchOpportunities({ view = "open", category } = {}) {
  const params = new URLSearchParams({ view });
  if (category) params.set("category", category);
  return apiFetch(`/opportunities?${params}`).then((d) => d.opportunities);
}

// The board's paged, searchable list: { opportunities, total, page, pageSize }.
function fetchOpportunityPage({ view = "open", category, location, q, page = 1, pageSize = 20 } = {}) {
  const params = new URLSearchParams({ view, page: String(page), pageSize: String(pageSize) });
  if (category) params.set("category", category);
  if (location) params.set("location", location);
  if (q) params.set("q", q);
  return apiFetch(`/opportunities?${params}`);
}

function fetchOpportunity(id) {
  return apiFetch(`/opportunities/${id}`).then((d) => d.opportunity);
}

const post = (path, body) => apiFetch(path, { method: "POST", body }).then((d) => d.opportunity);

// facts: { location, workMode, engagement, budget, timing, requirements },
// each optional.
function createOpportunity({ title, detail, category, ...facts }) {
  return post("/opportunities", { title, detail, category: category || undefined, ...facts });
}

// pitch: { message, price, canStart, portfolioEntryIds }; only message is required.
function replyToOpportunity(id, pitch) {
  return post(`/opportunities/${id}/replies`, pitch);
}

// One file onto your own reply (send the reply first). Returns the opportunity.
async function uploadReplyAttachment(id, file) {
  let res;
  try {
    res = await fetch(`${API_URL}/opportunities/${id}/reply/attachments?filename=${encodeURIComponent(file.name)}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `${file.name} couldn't be uploaded. Please try again.`);
  return data.opportunity;
}

function removeReplyAttachment(id, fileId) {
  return apiFetch(`/opportunities/${id}/reply/attachments/${fileId}`, { method: "DELETE" }).then((d) => d.opportunity);
}

// Opened as a plain link: the browser sends the login cookie with it.
function replyAttachmentUrl(id, fileId) {
  return `${API_URL}/opportunities/${id}/attachments/${fileId}`;
}

// Your own confirmed portfolio, to attach as proof of work.
function fetchMyProof() {
  return apiFetch("/opportunities/proof/mine").then((d) => d.portfolio);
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
  fetchMyProof,
  uploadReplyAttachment,
  removeReplyAttachment,
  replyAttachmentUrl,
  fetchOpportunities,
  fetchOpportunityPage,
  fetchOpportunity,
  createOpportunity,
  replyToOpportunity,
  withdrawReply,
  pickPartners,
  postProjectUpdate,
  completeProject,
  closeOpportunity,
};
