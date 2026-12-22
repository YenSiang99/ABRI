const SELECT_CLASS =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground outline-none focus-visible:border-ring dark:bg-input/30";

function timeAgo(date) {
  const s = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export { SELECT_CLASS, timeAgo };

// The fact columns' stored values, as people read them.
const WORK_MODE_LABEL = { onsite: "On-site", remote: "Remote", either: "On-site or remote" };
const ENGAGEMENT_LABEL = { one_off: "One-off project", ongoing: "Ongoing" };

// The same, short enough for a list row.
const WORK_MODE_SHORT = { onsite: "On-site", remote: "Remote", either: "Remote OK" };
const ENGAGEMENT_SHORT = { one_off: "One-off", ongoing: "Ongoing" };

// "Shah Alam · On-site", "Remote", "Anywhere": where the work is, in one go.
// `short` for list rows.
function placeLine({ location, workMode }, { short = false } = {}) {
  const mode = (short ? WORK_MODE_SHORT : WORK_MODE_LABEL)[workMode];
  if (!location) return mode ?? (short ? null : "Anywhere");
  return [location, mode].filter(Boolean).join(" · ");
}

export { WORK_MODE_LABEL, ENGAGEMENT_LABEL, ENGAGEMENT_SHORT, placeLine };

// "WhatsApp 012-345 6789": how a replier asked to be reached, in a sentence.
const CONTACT_LABEL = { whatsapp: "WhatsApp", phone: "the phone", email: "email" };
function contactLabel(reply) {
  const m = CONTACT_LABEL[reply.contactMethod];
  return m && reply.contactValue ? `${m} (${reply.contactValue})` : null;
}
export { contactLabel };
