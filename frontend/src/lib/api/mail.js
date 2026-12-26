import { apiFetch } from "./client";

// Which follow-up emails they get, and the link in each that stops them
// (backend/src/routes/mail.js).
const fetchMailPreferences = () => apiFetch("/mail/preferences").then((d) => d.preferences);
const setMailPreference = (group, on) =>
  apiFetch("/mail/preferences", { method: "PUT", body: { group, on } }).then((d) => d.preferences);

const fetchMailStop = (token) => apiFetch(`/mail/stop/${encodeURIComponent(token)}`);
const stopMail = (token, { all = false } = {}) =>
  apiFetch(`/mail/stop/${encodeURIComponent(token)}`, { method: "POST", body: { all } });

// They started something, or cleared it (`done`). Only ever that it exists,
// never what they wrote, and never worth an error on screen.
const noteUnfinished = (kind, { key, done } = {}) =>
  apiFetch("/mail/unfinished", { method: "POST", body: { kind, key, done } }).catch(() => {});

export { fetchMailPreferences, setMailPreference, fetchMailStop, stopMail, noteUnfinished };
