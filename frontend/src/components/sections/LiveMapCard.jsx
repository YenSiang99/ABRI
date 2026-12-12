import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Building2, Handshake, UserRound } from "lucide-react";

import { MAP_MALAYSIA } from "./malaysiaDots";

// The "Live" card beside the hero headline ("ABRI Website – Light BG", Dec
// 2026): Malaysia drawn as a gold network on black, and under it a ticker of
// what is happening on ABRI.
//
// SCRIPTED, by the owner's decision (12 Dec 2026): the ticker shows example
// activity so visitors and the pitch deck can picture the network working.
// To keep it from passing as real activity:
//  - the businesses use obvious placeholder names ("Contoh", "Sampel":
//    example, sample), as the Opportunity hub's sample does, so no real
//    company is named;
//  - the pill reads "LIVE" for everyone: the owner's requirement for the
//    pitch (12 Dec 2026). Don't change it to "Preview".

const VIEW_W = 448;
const VIEW_H = 155;
const CYCLE_MS = 3600;

// Nodes: Malaysia dots taken in a fixed shuffled order, each kept only if
// it is at least SPACING from every node already kept, so they spread over
// the land unevenly, like the design's constellation rather than a grid.
// Edges: each node to its three nearest neighbours within reach, which keeps
// the peninsula and Borneo as two separate webs.
const SPACING = 17;
const REACH = 34;
const NODES = (() => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const order = MAP_MALAYSIA.map((p) => [rand(), p]).sort((a, b) => a[0] - b[0]);
  const kept = [];
  for (const [, [x, y]] of order) {
    if (kept.every(([u, v]) => Math.hypot(u - x, v - y) >= SPACING)) kept.push([x, y]);
  }
  return kept;
})();
const EDGES = (() => {
  const out = new Set();
  NODES.forEach(([x, y], i) => {
    NODES.map(([u, v], j) => [Math.hypot(u - x, v - y), j])
      .filter(([d, j]) => j !== i && d <= REACH)
      .sort((a, b) => a[0] - b[0])
      .slice(0, 3)
      .forEach(([, j]) => out.add(i < j ? `${i}-${j}` : `${j}-${i}`));
  });
  return [...out].map((k) => k.split("-").map(Number));
})();

const EVENTS = [
  { icon: Handshake, title: "New opportunity posted", line: "Corporate lawyer wanted · Kuala Lumpur" },
  { icon: BadgeCheck, title: "Business ABRI Verified", line: "Contoh Kopi Sdn Bhd · George Town" },
  { icon: UserRound, title: "Introduction made", line: "Contoh Trading → Sampel Logistik" },
  { icon: Building2, title: "Business claimed", line: "Sampel Kejuruteraan Sdn Bhd · Ipoh" },
];


const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function LiveMapCard() {
  const [tick, setTick] = useState(0);
  const paused = useRef(false);

  useEffect(() => {
    if (reducedMotion()) return undefined;
    const timer = setInterval(() => {
      if (!paused.current && !document.hidden) setTick((t) => t + 1);
    }, CYCLE_MS);
    return () => clearInterval(timer);
  }, []);

  const event = EVENTS[tick % EVENTS.length];
  const Icon = event.icon;
  // The node each item lights up steps around the map so each lands
  // somewhere different. It marks activity, not the item's actual town.
  const byX = [...NODES].sort((a, b) => a[0] - b[0]);
  const spot = ((tick * 7) % 13) / 13;
  const [px, py] = byX[Math.min(byX.length - 1, Math.floor(spot * byX.length))];

  return (
    <div
      className="grid gap-3"
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
    >
      <span className="inline-flex w-fit items-center gap-2 rounded-full bg-black/[0.06] px-3.5 py-1.5 text-[13px] font-bold tracking-[0.04em] text-verified dark:bg-white/10">
        <span className="relative size-2 rounded-full bg-verified" aria-hidden>
          <span className="absolute -inset-1 rounded-full border-2 border-verified/60 motion-safe:animate-ping" />
        </span>
        LIVE
      </span>

      <div className="overflow-hidden rounded-[28px] bg-black shadow-[0_24px_60px_-20px_rgba(20,20,19,0.45)] ring-1 ring-black/5">
        <div className="relative bg-[radial-gradient(120%_90%_at_95%_100%,rgba(166,112,46,0.55),transparent_60%)] px-6 pt-8 pb-6 sm:px-8">
          <svg viewBox={`14 10 ${VIEW_W - 8} ${VIEW_H - 4}`} className="w-full" aria-hidden>
            <g fill="#f7cc46" opacity="0.22">
              {MAP_MALAYSIA.map(([cx, cy], i) => (
                <circle key={i} cx={cx} cy={cy} r="1.1" />
              ))}
            </g>
            <g stroke="#f7cc46" strokeWidth="0.55" opacity="0.75">
              {EDGES.map(([a, b]) => (
                <line key={`${a}-${b}`} x1={NODES[a][0]} y1={NODES[a][1]} x2={NODES[b][0]} y2={NODES[b][1]} />
              ))}
            </g>
            <g fill="#f7cc46">
              {NODES.map(([cx, cy], i) => (
                <circle key={i} cx={cx} cy={cy} r="1.7" />
              ))}
            </g>
            <g key={tick}>
              <circle cx={px} cy={py} r="4" fill="none" stroke="#f7cc46" strokeWidth="1" className="motion-safe:animate-[abri-live-ring_1.8s_ease-out_infinite]" style={{ transformOrigin: `${px}px ${py}px` }} />
              <circle cx={px} cy={py} r="3.2" fill="#fff" />
            </g>
          </svg>
        </div>

        <div className="flex items-center gap-4 bg-[#4a4946] px-6 py-5 text-white sm:px-8" aria-live="polite">
          <span className="grid size-11 flex-none place-items-center rounded-xl bg-black text-yellow" aria-hidden>
            <Icon className="size-5" />
          </span>
          <span className="h-10 w-px flex-none bg-white/25" aria-hidden />
          <div key={tick} className="min-w-0 motion-safe:animate-[abri-fade-in_500ms_ease-out]">
            <p className="font-display text-[17px] leading-tight font-bold">{event.title}</p>
            <p className="mt-1 truncate text-[13px] text-white/75">{event.line}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export { LiveMapCard };
