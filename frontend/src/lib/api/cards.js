import { apiFetch, API_URL } from "./client";

// Mirrors backend/src/routes/cards.js. A card link is /c/<token>; the token
// is the proof of a tap, the business id it resolves to is not.

// What a tap opens: { businessId, person: { name, role, photoUrl? } | null, contact:
// { phone, whatsapp, email, website } }. `person` is null when nobody owns
// the business on ABRI. Rejects with status 404 when the token is unknown or
// the card was replaced.
function resolveCard(token) {
  return apiFetch(`/cards/${encodeURIComponent(token)}`);
}

// The card as a vCard (.vcf). A plain link, not a fetch: a phone's browser
// only offers "Add to Contacts" for a file it navigated to itself.
function cardContactUrl(token) {
  return `${API_URL}/cards/${encodeURIComponent(token)}/contact.vcf`;
}

// The signed-in owner's card: { token, url, createdAt }.
function fetchMyCard() {
  return apiFetch("/cards/me").then((data) => data.card);
}

// Replaces the owner's card link; the old one stops working at once.
function reissueMyCard() {
  return apiFetch("/cards/me/reissue", { method: "POST" }).then((data) => data.card);
}

export { resolveCard, cardContactUrl, fetchMyCard, reissueMyCard };
