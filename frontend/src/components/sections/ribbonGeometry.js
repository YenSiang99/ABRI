// The shape of the hero ribbon, shared by the still SVG (HeroRibbon.jsx)
// and the moving WebGL version (HeroWave.jsx): an upright fan from the top
// edge into the bottom-right corner, plus a folded flap down its right side.
// Coordinates are the hero's own at a 1440 x 900 frame.

const lerp = (a, b, t) => a + (b - a) * t;

// One fibre from the top edge into the stem: [top, c1, c2, stem].
export function fibre(t, { top0, top1, stem0, stem1, stemY, bow }) {
  const tx = lerp(top0, top1, t);
  const sx = lerp(stem0, stem1, t);
  const b = bow * (1 - t * 0.6);
  return [
    [tx, -200],
    [lerp(tx, sx, 0.3) - b * 0.4, lerp(-200, stemY, 0.32) + b],
    [lerp(tx, sx, 0.72) - b * 0.25, lerp(-200, stemY, 0.7) + b * 0.6],
    [sx, stemY],
  ];
}

export const SHEET = { top0: 700, top1: 1520, stem0: 1230, stem1: 1420, stemY: 780, bow: 140 };
export const FOLD = { top0: 1290, top1: 1540, stem0: 1370, stem1: 1460, stemY: 800, bow: -40 };

