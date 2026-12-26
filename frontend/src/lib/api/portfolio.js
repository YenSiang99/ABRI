import { cropToBlob, loadImage } from "@/lib/photo";
import { API_URL, apiFetch } from "./client";

// "We worked together" records, confirmed by both sides.
//
// THE ONE RULE A CALLER MUST NOT GET WRONG: the business that proposed an
// portfolio entry can never confirm it. The server enforces that on every route
// here, and `proposedByYou` on each row is what the UI branches on — show
// Confirm/Decline when it is false, Withdraw when it is true. Rendering
// Confirm to a proposer produces a button that always 403s.

// { topTags: [{ tag, count }], work } — a profile's past work, newest first,
// each with its photos and what both sides said. The business itself also
// gets what visitors don't (pending, hidden).
const fetchPastWork = (businessId) => apiFetch(`/portfolio/for/${encodeURIComponent(businessId)}`);

// { title, note, service, occurredOn, serviceProvidedById } and who it was
// with: businessId, or inviteName, plus inviteEmail when they haven't joined.
const proposePastWork = (body) => apiFetch("/portfolio", { method: "POST", body }).then((d) => d.entry);

const hidePastWork = (id) => apiFetch(`/portfolio/${id}/hide`, { method: "POST" });
const showPastWork = (id) => apiFetch(`/portfolio/${id}/show`, { method: "POST" });

const PHOTOS_MAX = 4;
const PHOTO_MAX_BYTES = 1024 * 1024;

// Shrunk to at most 1600 px on its longer side before it's sent.
async function addWorkPhoto(id, file) {
  const { img, url } = await loadImage(file);
  let blob;
  try {
    const aspect = img.naturalWidth / img.naturalHeight;
    blob = await cropToBlob(img, { cx: 0.5, cy: 0.5, zoom: 1 }, aspect, 1600 * Math.min(1, aspect), 0, PHOTO_MAX_BYTES);
  } finally {
    URL.revokeObjectURL(url);
  }
  let res;
  try {
    res = await fetch(`${API_URL}/portfolio/${id}/photos`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/octet-stream" },
      body: blob,
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "That photo couldn't be uploaded. Please try again.");
  return data.photo;
}

const removeWorkPhoto = (photoId) => apiFetch(`/portfolio/photos/${photoId}`, { method: "DELETE" });

// The link in an invitation email. See pages/WorkInvite.jsx.
const invitePath = (token) => `/portfolio/invite/${encodeURIComponent(token)}`;
const fetchWorkInvite = (token) => apiFetch(invitePath(token)).then((d) => d.invite);
const attachWorkInvite = (token) => apiFetch(`${invitePath(token)}/attach`, { method: "POST" });
const declineWorkInvite = (token) => apiFetch(`${invitePath(token)}/decline`, { method: "POST" });
const stopWorkInvites = (token) => apiFetch(`${invitePath(token)}/stop`, { method: "POST" });

function confirmPortfolioEntry(id) {
  return apiFetch(`/portfolio/${id}/confirm`, { method: "POST" }).then((d) => d.entry);
}

// Terminal and PRIVATE — the row becomes visible to nobody but the two
// parties, and only the proposer is notified. Never surface a decline as
// news about the business that made it.
function declinePortfolioEntry(id) {
  return apiFetch(`/portfolio/${id}/decline`, { method: "POST" }).then((d) => d.entry);
}

// Proposer only, and only while pending. Deletes rather than archives.
function withdrawPortfolioEntry(id) {
  return apiFetch(`/portfolio/${id}`, { method: "DELETE" });
}

// The caller's own, both directions. Without `status` every status they are
// party to comes back — including their own declined and lapsed rows, which
// are theirs to see even though nobody else's are.
function fetchPortfolio(status) {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiFetch(`/portfolio${query}`).then((d) => d.entries);
}

export {
  PHOTOS_MAX,
  addWorkPhoto,
  attachWorkInvite,
  declineWorkInvite,
  fetchPastWork,
  fetchWorkInvite,
  hidePastWork,
  proposePastWork,
  removeWorkPhoto,
  showPastWork,
  stopWorkInvites,
  confirmPortfolioEntry,
  declinePortfolioEntry,
  withdrawPortfolioEntry,
  fetchPortfolio,
};
