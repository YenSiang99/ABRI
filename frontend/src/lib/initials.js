// The letters in a card's avatar, for a business and for a person.

// A business: its first two words, skipping company suffixes.
const SUFFIXES = new Set(["sdn", "bhd", "sdn.", "bhd.", "plt", "&", "and", "the"]);
function initialsOf(name) {
  const words = name.split(/\s+/).filter((w) => w && !SUFFIXES.has(w.toLowerCase()) && /[a-z0-9]/i.test(w));
  return (words.slice(0, 2).map((w) => w.replace(/[^a-z0-9]/gi, "")[0] ?? "").join("") || name[0] || "?").toUpperCase();
}

// Malay and Indian names carry a patronymic ("Ahmad bin Ali", "Ravi a/l
// Kumar") whose connector isn't an initial.
const CONNECTORS = new Set(["bin", "binti", "bt", "bte", "b.", "a/l", "a/p", "s/o", "d/o"]);
function personInitials(name) {
  const words = name.split(/\s+/).filter((w) => w && !CONNECTORS.has(w.toLowerCase()) && /\p{L}|\d/u.test(w));
  if (!words.length) return "?";
  const picks = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0]];
  return picks.map((w) => [...w][0]).join("").toUpperCase();
}

export { initialsOf, personInitials };
