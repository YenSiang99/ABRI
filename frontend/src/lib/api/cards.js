import { apiFetch } from "./client";

// Mirrors backend/src/routes/cards.js. A card link is /c/<token>; the token
// is the proof of a tap, the business id it resolves to is not.

// The business a card belongs to. Rejects with status 404 when the token is
// unknown or the card was replaced.
function resolveCard(token) {
  return apiFetch(`/cards/${encodeURIComponent(token)}`).then((data) => data.businessId);
}

// The signed-in owner's card: { token, url, createdAt }.
function fetchMyCard() {
  return apiFetch("/cards/me").then((data) => data.card);
}

// Replaces the owner's card link; the old one stops working at once.
function reissueMyCard() {
  return apiFetch("/cards/me/reissue", { method: "POST" }).then((data) => data.card);
}

export { resolveCard, fetchMyCard, reissueMyCard };
