// The words for the welcome questions. Keys match
// backend/src/lib/businessAnswers.js.
const TEAM_SIZES = [
  { key: "solo", label: "Just me" },
  { key: "2-10", label: "2 to 10" },
  { key: "11-50", label: "11 to 50" },
  { key: "51-200", label: "51 to 200" },
  { key: "200+", label: "More than 200" },
];

const SELLS_TO = [
  { key: "businesses", label: "Other businesses" },
  { key: "consumers", label: "The public" },
  { key: "government", label: "Government" },
];

// `to` and `next`: the first thing to do about it, offered at the end.
const GOALS = [
  { key: "customers", label: "Find new customers", next: "See what businesses need", to: "/app/opportunities" },
  { key: "suppliers", label: "Find suppliers or partners", next: "Post what you need", to: "/app/opportunities?post=1" },
  { key: "trust", label: "Show we can be trusted", next: "Get ABRI Verified", to: "/app/settings/verification" },
  { key: "check", label: "Check a business before dealing", next: "Look up a business", to: "/app/directory" },
  { key: "network", label: "Meet other business owners", next: "Finish your profile", to: "/app/profile" },
];

const LOOKING_FOR_MAX = 5;

const labelOf = (options, key) => options.find((o) => o.key === key)?.label ?? key;

export { TEAM_SIZES, SELLS_TO, GOALS, LOOKING_FOR_MAX, labelOf };
