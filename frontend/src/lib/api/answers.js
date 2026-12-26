import { apiFetch } from "./client";

// The welcome questions (backend/src/routes/answers.js). Sends only the fields
// given; `done: true` marks them finished or skipped.
const saveAnswers = (fields) => apiFetch("/answers", { method: "PUT", body: fields }).then((d) => d.answers);
// Members who fit those answers, best first.
const fetchMatches = () => apiFetch("/answers/matches").then((d) => d.businesses);

export { saveAnswers, fetchMatches };
