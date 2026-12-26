// Feedback on a completed job: the words for what the server stores. Keys and
// who may pick which mirror backend/src/lib/feedback.js.
const TAG_LABEL = {
  on_time: "On time",
  quality: "Quality work",
  fair_price: "Fair price",
  responsive: "Responsive",
  great_to_work_with: "Great to work with",
  pays_on_time: "Pays on time",
  clear_brief: "Clear brief",
};

const TAGS_FOR = {
  customer: ["on_time", "quality", "fair_price", "responsive", "great_to_work_with"],
  vendor: ["pays_on_time", "clear_brief", "responsive", "great_to_work_with"],
  partner: ["on_time", "quality", "responsive", "great_to_work_with"],
};
const TAGS_MIN = 2;
const TAGS_MAX = 3;
const COMMENT_MAX = 140;

const ROLE_LABEL = { customer: "Customer", vendor: "Vendor" };

function ordinal(n) {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th";
  return `${n}${tail}`;
}

// "Customer · 2nd job together"
const relationshipLine = (f) => `${ROLE_LABEL[f.fromRole] ?? "Worked together"} · ${ordinal(f.jobNumber)} job together`;

const DISPUTE_REASONS = [
  ["untrue", "It isn't true"],
  ["abusive", "It's rude or personal"],
  ["not_our_job", "We didn't do this job"],
  ["other", "Something else"],
];

const PROBLEM_REASONS = [
  ["late", "Late or never finished"],
  ["quality", "Poor work"],
  ["payment", "A payment problem"],
  ["no_response", "They stopped replying"],
  ["dishonest", "Something dishonest"],
  ["other", "Something else"],
];

// "March 2026": past work is dated by month.
const monthYear = (iso) => new Date(iso).toLocaleDateString("en-MY", { month: "long", year: "numeric", timeZone: "UTC" });

const labelIn = (list, value) => list.find(([v]) => v === value)?.[1] ?? value;

export {
  COMMENT_MAX,
  DISPUTE_REASONS,
  PROBLEM_REASONS,
  TAGS_FOR,
  TAGS_MAX,
  TAGS_MIN,
  TAG_LABEL,
  labelIn,
  monthYear,
  relationshipLine,
};
