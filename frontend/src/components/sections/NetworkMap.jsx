import { useEffect, useRef, useState } from "react";

import { MAP_CITIES, MAP_DOT_R, MAP_MALAYSIA, MAP_NEIGHBOURS } from "./malaysiaDots";
import "./NetworkMap.css";

// What happens on ABRI, shown on a map of Malaysia (the "Live feed mockup
// Malaysia map" design, Dec 2026). Not a live feed: the owner wanted the
// features shown, not activity (4 Dec 2026). It cycles through the four
// things that happen to a business here: listed in the directory, claimed,
// ABRI Verified, connected. A demonstration of how ABRI works, so no
// "Sample" tag (owner's call, 4 Dec 2026). The businesses are made up, named
// to sound like real Malaysian firms without being any particular one.

const VIEW_W = 448;
const VIEW_H = 155;
const CYCLE_MS = 3200;

// Latitude and longitude to the map's 448 x 155 box: a straight linear fit
// to the design's own pins, accurate to about a dot.
function toMapPoint([lat, lng]) {
  return [20.6 + 22.19 * (lng - 100.33), 48.5 - 22.0 * (lat - 5.41)];
}

const PLACE = {
  georgeTown: [5.414, 100.329],
  ipoh: [4.597, 101.09],
  kl: [3.139, 101.687],
  pj: [3.107, 101.607],
  kuantan: [3.807, 103.326],
  johorBahru: [1.492, 103.741],
  kuching: [1.553, 110.359],
  kotaKinabalu: [5.98, 116.073],
};

// The four kinds, each with the pill shown over its pin.
const KIND = {
  listed: { label: "Listed · awaiting claim", dot: "mf-k mf-k-listing" },
  claimed: { label: "Just claimed", dot: "mf-k" },
  verified: { label: "ABRI Verified", dot: "mf-k mf-k-verify" },
  connected: { label: "Connection made", dot: "mf-k mf-k-intro" },
};

const EVENTS = [
  { kind: "listed", at: PLACE.kotaKinabalu, initials: "KR", name: "Kinabalu Ridge Travel & Tours", meta: "Travel · Kota Kinabalu" },
  { kind: "claimed", at: PLACE.pj, initials: "ML", name: "Meridian Legal & Associates", meta: "Legal · Petaling Jaya" },
  { kind: "verified", at: PLACE.georgeTown, initials: "LC", name: "Lebuh Coffee Roasters Sdn Bhd", meta: "F&B · George Town" },
  {
    kind: "connected",
    from: PLACE.johorBahru,
    at: PLACE.kuching,
    initials: "SL",
    name: "Straits Line Trading → Riverbank Logistics",
    meta: "Johor Bahru → Kuching",
  },
  { kind: "verified", at: PLACE.ipoh, initials: "KV", name: "Kinta Valley Engineering Sdn Bhd", meta: "Construction · Ipoh" },
  {
    kind: "connected",
    from: PLACE.kuantan,
    at: PLACE.kl,
    initials: "CC",
    name: "Coastline Creative → Brightfield Properties",
    meta: "Kuantan → Kuala Lumpur",
  },
];

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Pin({ event }) {
  const [x, y] = toMapPoint(event.at);
  const from = event.from ? toMapPoint(event.from) : null;
  return (
    <g className="mf-ev is-on">
      {from && (
        <>
          <path
            className="mf-arc"
            pathLength="1"
            d={`M${from[0]} ${from[1]} Q${(from[0] + x) / 2} ${Math.min(from[1], y) - 40} ${x} ${y}`}
          />
          <circle className="mf-ring" cx={from[0]} cy={from[1]} r="5" />
          <circle className="mf-core" cx={from[0]} cy={from[1]} r="3.4" />
        </>
      )}
      <circle className="mf-ring" cx={x} cy={y} r="5" />
      <circle className="mf-ring mf-ring2" cx={x} cy={y} r="5" />
      <circle className={`mf-core ${from ? "mf-core2" : ""}`} cx={x} cy={y} r="3.4" />
    </g>
  );
}

function NetworkMap() {
  const [tick, setTick] = useState(0);
  const paused = useRef(false);

  useEffect(() => {
    if (reducedMotion()) return undefined;
    const timer = setInterval(() => {
      if (!paused.current && !document.hidden) setTick((t) => t + 1);
    }, CYCLE_MS);
    return () => clearInterval(timer);
  }, []);

  const n = EVENTS.length;
  const active = tick % n;
  const prev = (active + n - 1) % n;
  const event = EVENTS[active];
  const kind = KIND[event.kind];
  const [lx, ly] = toMapPoint(event.at);
  // Labels near the right edge open leftwards so they stay on the card.
  const openLeft = lx > VIEW_W * 0.7;

  return (
    <div className="grid content-center gap-3">
      {/* The "Live" heading the old Live activity panel carried (owner asked
          for it back over the map, 5 Dec 2026). */}
      <h2 className="m-0 flex items-center gap-2.5 font-display text-[17px] leading-tight font-bold text-ink dark:text-foreground">
        <span className="relative size-2.5 flex-none rounded-full bg-green-500" aria-hidden>
          <span className="absolute -inset-1 rounded-full border-2 border-green-500 motion-safe:animate-ping" />
        </span>
        Live
      </h2>
      <div
        className="mf-card"
        aria-label="What happens on ABRI"
        onMouseEnter={() => (paused.current = true)}
        onMouseLeave={() => (paused.current = false)}
      >
        <div className="mf-map">
          <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="mf-svg" aria-hidden>
            <g className="mf-nb">
              {MAP_NEIGHBOURS.map(([cx, cy], i) => (
                <circle key={i} cx={cx} cy={cy} r={MAP_DOT_R.neighbour} />
              ))}
            </g>
            <g className="mf-my">
              {MAP_MALAYSIA.map(([cx, cy], i) => (
                <circle key={i} cx={cx} cy={cy} r={MAP_DOT_R.malaysia} />
              ))}
            </g>
            {MAP_CITIES.map(([cx, cy, r], i) => (
              <circle key={i} className="mf-city" cx={cx} cy={cy} r={r} />
            ))}
            {/* Keyed on the tick so each event's animations replay. */}
            <Pin key={tick} event={event} />
          </svg>
          <span
            key={`l-${tick}`}
            className={`mf-label is-on ${openLeft ? "mf-r" : ""}`}
            style={{ left: `${(lx / VIEW_W) * 100}%`, top: `${(ly / VIEW_H) * 100}%` }}
          >
            <i className={kind.dot} />
            {kind.label}
          </span>
        </div>

        <div className="mf-stage" aria-live="polite">
          {EVENTS.map((e, i) => (
            <div
              key={i}
              className={`mf-slide ${i === active ? "is-active" : i === prev ? "is-out" : ""}`}
              aria-hidden={i !== active || undefined}
            >
              <span className={`mf-av ${e.kind === "verified" ? "mf-av-gold" : ""}`}>{e.initials}</span>
              <div className="min-w-0 flex-1">
                <p className="mf-name">{e.name}</p>
                <p className="mf-meta">
                  {KIND[e.kind].label} · {e.meta}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}

export { NetworkMap };
