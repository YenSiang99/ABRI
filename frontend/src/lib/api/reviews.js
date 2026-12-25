import { apiFetch } from "./client";

// Mirrors backend/src/routes/reviews.js.

// { count, average, reviews }
function fetchReviews(businessId) {
  return apiFetch(`/reviews?businessId=${encodeURIComponent(businessId)}`);
}

// reason: "unfair" | "abusive" | "not_our_work" | "other"
function reportReview(id, reason) {
  return apiFetch(`/reviews/${id}/report`, { method: "POST", body: { reason } });
}

export { fetchReviews, reportReview };
