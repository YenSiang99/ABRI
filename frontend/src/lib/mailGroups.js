// The three kinds of follow-up email, as Settings and the "stop these emails"
// page name them. Keys match GROUPS in backend/src/lib/nudges.js.
const MAIL_GROUPS = [
  { key: "waiting", label: "Someone is waiting for you", hint: "Replies, being chosen, requests to answer" },
  { key: "reminders", label: "Finish what you started", hint: "Drafts, verification, your profile, feedback" },
  { key: "news", label: "News and summaries", hint: "New opportunities, profile views, plans" },
];

export { MAIL_GROUPS };
