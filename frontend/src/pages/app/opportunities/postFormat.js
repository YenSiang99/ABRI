// A post's three written sections are stored as one `detail` text, in a fixed
// shape so the board and the post page can lay them out:
//
//   About us
//   <who the poster is>
//
//   What we're working on
//   <the project or context>          (optional; added Dec 2026)
//
//   What we need
//   <the help they want>
//
// The facts (location, work mode, one-off or ongoing, timing, must-haves and
// the budget) are columns of their own, not part of this text. Guided
// posts written before they were (Dec 2026) ended with "Budget: …" and
// "Timing: …" lines; the 20261222 migration moved those into the columns, and
// parse still strips any stragglers so they never show as text.
//
// Posts written before the guided form don't follow the shape at all; parse
// returns null for those and they're shown as written.

const ABOUT = "About us";
const PROJECT = "What we're working on";
const NEED = "What we need";

function composeDetail({ about, project, need }) {
  const parts = [];
  if (about.trim()) parts.push(`${ABOUT}\n${about.trim()}`);
  if (project.trim()) parts.push(`${PROJECT}\n${project.trim()}`);
  parts.push(`${NEED}\n${need.trim()}`);
  return parts.join("\n\n");
}

function parseDetail(detail) {
  if (!detail || !detail.includes(`${NEED}\n`)) return null;
  const out = { about: "", project: "", need: "" };
  let current = null;
  for (const block of detail.split(/\n\n/)) {
    if (block.startsWith(`${ABOUT}\n`)) (current = "about"), (out.about = block.slice(ABOUT.length + 1));
    else if (block.startsWith(`${PROJECT}\n`)) (current = "project"), (out.project = block.slice(PROJECT.length + 1));
    else if (block.startsWith(`${NEED}\n`)) (current = "need"), (out.need = block.slice(NEED.length + 1));
    else {
      // A paragraph break inside a section, minus any old fact lines.
      const text = block
        .split("\n")
        .filter((line) => !/^(Budget|Timing): /.test(line))
        .join("\n")
        .trim();
      if (text && current) out[current] += `\n\n${text}`;
    }
  }
  return out;
}

export { composeDetail, parseDetail };
