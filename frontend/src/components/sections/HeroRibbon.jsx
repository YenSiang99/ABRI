// ABRI's own take on Stripe's hero wave (studied from stripe.com, Dec 2026).
// What makes theirs work, and what this copies:
//  - a smooth colour blend across one sheet, with the hairline fibres only a
//    faint texture on top (not the colour itself, which reads as streaks);
//  - luminous colours throughout, no dark band in the middle;
//  - soft glowing sheen where the fabric catches the light;
//  - a see-through leading edge and a folded flap down one side.
// The shape is an upright fan from the top edge into the bottom-right
// corner (the owner's pick, 12 Dec 2026); the colours are the closing band's
// violet, magenta and hot pink, lifted to stay bright on cream.
// Coordinates are the hero's own at a 1440px screen.

import { FOLD, SHEET, fibre } from "@/components/sections/ribbonGeometry";

const r1 = (n) => Math.round(n * 10) / 10;
const pt = ([x, y]) => `${r1(x)} ${r1(y)}`;

function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const curve = (p) => `M${pt(p[0])}C${pt(p[1])} ${pt(p[2])} ${pt(p[3])}`;

// The filled sheet between its first and last fibre.
function sheetPath(geo) {
  const a = fibre(0, geo);
  const b = fibre(1, geo);
  return `M${pt(a[0])}C${pt(a[1])} ${pt(a[2])} ${pt(a[3])}L${pt(b[3])}C${pt(b[2])} ${pt(b[1])} ${pt(b[0])}Z`;
}

// Faint fibres for the silk texture: light and dark hairlines.
function texture(geo, count, seed) {
  const rand = rng(seed);
  return Array.from({ length: count }, (_, i) => ({
    d: curve(fibre(i / (count - 1), geo)),
    light: rand() > 0.5,
    opacity: 0.05 + rand() * 0.12,
    width: 0.6 + rand() * 1.4,
  }));
}
const SHEET_FIBRES = texture(SHEET, 180, 11);
const FOLD_FIBRES = texture(FOLD, 70, 29);

// Where the sheet catches the light: soft bright bands along the flow.
const SHEEN = [
  { t: 0.36, width: 46, opacity: 0.4 },
  { t: 0.6, width: 30, opacity: 0.35 },
  { t: 0.84, width: 54, opacity: 0.45 },
];

function HeroRibbon({ className }) {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMaxYMin slice" className={className} aria-hidden>
      <defs>
        {/* Across the sheet, left (see-through) to right. */}
        <linearGradient id="abri-rb-sheet" x1="760" y1="320" x2="1460" y2="180" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#c7b4ff" stopOpacity="0" />
          <stop offset="0.12" stopColor="#b79cff" stopOpacity="0.55" />
          <stop offset="0.26" stopColor="#9a6bff" stopOpacity="0.95" />
          <stop offset="0.4" stopColor="#8a3ff0" />
          <stop offset="0.54" stopColor="#c048dc" />
          <stop offset="0.66" stopColor="#f0459f" />
          <stop offset="0.78" stopColor="#ff2d7a" />
          <stop offset="0.9" stopColor="#ff6fae" />
          <stop offset="1" stopColor="#ffb3d4" />
        </linearGradient>
        {/* A gentle shade along the flow: lighter at the top, richer low down. */}
        <linearGradient id="abri-rb-depth" x1="0" y1="-100" x2="0" y2="780" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="1" stopColor="#4a127a" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id="abri-rb-fold" x1="1300" y1="300" x2="1480" y2="300" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffd6ea" />
          <stop offset="0.25" stopColor="#ff8cc0" />
          <stop offset="0.55" stopColor="#f6177a" />
          <stop offset="0.8" stopColor="#c02ad0" />
          <stop offset="1" stopColor="#7e34ed" />
        </linearGradient>
        <filter id="abri-rb-soft" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2" />
        </filter>
        <filter id="abri-rb-sheen" x="-30%" y="-10%" width="160%" height="120%">
          <feGaussianBlur stdDeviation="16" />
        </filter>
        <filter id="abri-rb-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="50" />
        </filter>
        <clipPath id="abri-rb-clip">
          <path d={sheetPath(SHEET)} />
        </clipPath>
        <clipPath id="abri-rb-fold-clip">
          <path d={sheetPath(FOLD)} />
        </clipPath>
      </defs>

      {/* Soft coloured glow around the sheet. */}
      <path d={sheetPath(SHEET)} fill="url(#abri-rb-sheet)" opacity="0.35" filter="url(#abri-rb-glow)" />

      <g filter="url(#abri-rb-soft)">
        <path d={sheetPath(SHEET)} fill="url(#abri-rb-sheet)" />
        <path d={sheetPath(SHEET)} fill="url(#abri-rb-depth)" />
      </g>
      <g clipPath="url(#abri-rb-clip)">
        {SHEEN.map(({ t, width, opacity }) => (
          <path
            key={t}
            d={curve(fibre(t, SHEET))}
            fill="none"
            stroke="#fff"
            strokeWidth={width}
            strokeOpacity={opacity}
            filter="url(#abri-rb-sheen)"
          />
        ))}
        {SHEET_FIBRES.map(({ d, light, opacity, width }, i) => (
          <path key={i} d={d} fill="none" stroke={light ? "#fff" : "#3b0a6b"} strokeWidth={width} strokeOpacity={opacity} />
        ))}
      </g>

      {/* The folded flap, with a bright line where it turns over. */}
      <g filter="url(#abri-rb-soft)">
        <path d={sheetPath(FOLD)} fill="url(#abri-rb-fold)" opacity="0.95" />
        <path d={sheetPath(FOLD)} fill="url(#abri-rb-depth)" />
      </g>
      <g clipPath="url(#abri-rb-fold-clip)">
        <path d={curve(fibre(0.3, FOLD))} fill="none" stroke="#fff" strokeWidth="26" strokeOpacity="0.4" filter="url(#abri-rb-sheen)" />
        {FOLD_FIBRES.map(({ d, light, opacity, width }, i) => (
          <path key={i} d={d} fill="none" stroke={light ? "#fff" : "#3b0a6b"} strokeWidth={width} strokeOpacity={opacity} />
        ))}
      </g>
      <path d={curve(fibre(0, FOLD))} fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="1.5" />
    </svg>
  );
}

export { HeroRibbon };
