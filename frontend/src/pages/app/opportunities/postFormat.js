// A post is stored as one `detail` text (the server has no fields for these),
// written in a fixed shape so the board and the post page can lay it out:
//
//   About us
//   <what the poster's business does>
//
//   What we need
//   <the job>
//
//   Budget: RM 10,000
//   Timing: Within a month
//
// Posts written before the guided form (Dec 2026) don't follow it; parse
// returns null for those and they're shown as plain text.

const ABOUT = "About us";
const NEED = "What we need";

function composeDetail({ about, need, budget, timing }) {
  const parts = [];
  if (about.trim()) parts.push(`${ABOUT}\n${about.trim()}`);
  parts.push(`${NEED}\n${need.trim()}`);
  const facts = [
    budget.trim() && `Budget: ${budget.trim()}`,
    timing.trim() && `Timing: ${timing.trim()}`,
  ].filter(Boolean);
  if (facts.length) parts.push(facts.join("\n"));
  return parts.join("\n\n");
}

function parseDetail(detail) {
  if (!detail || !detail.includes(`${NEED}\n`)) return null;
  const blocks = detail.split(/\n\n/);
  const out = { about: "", need: "", budget: "", timing: "" };
  for (const block of blocks) {
    if (block.startsWith(`${ABOUT}\n`)) out.about = block.slice(ABOUT.length + 1);
    else if (block.startsWith(`${NEED}\n`)) out.need = block.slice(NEED.length + 1);
    else {
      for (const line of block.split("\n")) {
        if (line.startsWith("Budget: ")) out.budget = line.slice(8);
        else if (line.startsWith("Timing: ")) out.timing = line.slice(8);
        // Anything else belongs to the job description it followed.
        else if (line.trim()) out.need += `\n${line}`;
      }
    }
  }
  return out;
}

// The line a card previews: the job itself, not the "About us" heading.
function previewOf(detail) {
  const parsed = parseDetail(detail);
  return parsed ? parsed.need : detail;
}

export { composeDetail, parseDetail, previewOf };
