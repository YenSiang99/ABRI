import { useEffect, useRef, useState } from "react";

import { MAP_CITIES, MAP_DOT_R, MAP_MALAYSIA, MAP_NEIGHBOURS } from "./malaysiaDots";
import "./homeV11.css";

// The "Live" card beside the hero headline, as the Homepage v11 design draws
// it (brought over 19 Dec 2026): Malaysia as a field of dots on black, a gold
// marker and a white label popping up where something happens, and under the
// map the business it happened to.
//
// SCRIPTED, by the owner's decision (12 Dec 2026): the card shows example
// activity so visitors and the pitch deck can picture the network working.
// To keep it from passing as real activity:
//  - the businesses use obvious placeholder names ("Contoh", "Sampel":
//    example, sample), so no real company is named (v11's own names are
//    swapped out for these);
//  - it reads "LIVE" for everyone: the owner's requirement for the pitch
//    (12 Dec 2026). Don't change it to "Preview" or "Sample activity".
//
// The listings count in the footer is the real directory size (223,876 on
// 19 Dec 2026), rounded down.

const CYCLE_MS = 3200;
const [PJ, PJ2, PENANG, JB, KUCHING, KK, IPOH, KUANTAN] = MAP_CITIES;

// Each event: where it lights up (one town, or two joined by an arc for an
// introduction), its label on the map and its line under it. `pos` is the
// label's place in % of the map and `arc` the introduction's curve, both as
// v11 has them; `side` keeps a label near the map's edge from running off it.
const EVENTS = [
  { at: [PJ], pos: [10.92, 64.26], kind: "claim", label: "Just claimed", side: "l", av: "CG", name: "Contoh Guaman Advocates", meta: "Just claimed · Legal · Petaling Jaya" },
  { at: [PENANG], pos: [4.6, 31.29], kind: "verify", label: "ABRI Verified", side: "l", av: "CK", gold: true, name: "Contoh Kopi Sdn Bhd", meta: "ABRI Verified · F&B · George Town" },
  { at: [JB, KUCHING], arc: "M96.3 135.4 Q169.7 93.0 243.1 134.1", pos: [37.88, 73.47], kind: "intro", label: "Introduction accepted", av: "CT", name: "Contoh Trading → Sampel Logistik", meta: "Introduction · Johor Bahru → Kuching" },
  { at: [KK], pos: [82.54, 23.16], kind: "claim", label: "Just claimed", side: "r", av: "SB", name: "Sampel Borneo Travel & Tours", meta: "Just claimed · Travel · Kota Kinabalu" },
  { at: [IPOH], pos: [8.37, 42.97], kind: "new", label: "Newly listed", side: "l", av: "SK", name: "Sampel Kejuruteraan Sdn Bhd", meta: "Newly listed · Construction · Ipoh" },
  { at: [KUANTAN, PJ2], arc: "M87.1 83.9 Q68.9 59.9 50.7 98.9", pos: [15.38, 48.81], kind: "intro", label: "Introduction accepted", side: "l", av: "CR", name: "Contoh Kreatif → Sampel Properties", meta: "Introduction · Kuantan → Kuala Lumpur" },
];

const VIEW_W = 448;
const VIEW_H = 155;

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Marker({ x, y, second = false, ring2 = true }) {
  return (
    <>
      <circle className="mf-ring" cx={x} cy={y} r="5" />
      {ring2 && <circle className="mf-ring mf-ring2" cx={x} cy={y} r="5" />}
      <circle className={second ? "mf-core mf-core2" : "mf-core"} cx={x} cy={y} r="3.4" />
    </>
  );
}

function LiveMapCard() {
  const [index, setIndex] = useState(0);
  const card = useRef(null);
  const onScreen = useRef(true);

  useEffect(() => {
    if (reducedMotion()) return undefined;
    const io = new IntersectionObserver(([entry]) => (onScreen.current = entry.isIntersecting), { threshold: 0.15 });
    io.observe(card.current);
    const timer = setInterval(() => {
      if (onScreen.current && !document.hidden) setIndex((i) => (i + 1) % EVENTS.length);
    }, CYCLE_MS);
    return () => {
      clearInterval(timer);
      io.disconnect();
    };
  }, []);

  const prev = (index + EVENTS.length - 1) % EVENTS.length;
  const event = EVENTS[index];

  return (
    <div className="v11">
      <div
        ref={card}
        className="mf-card"
        role="img"
        aria-label={`Map of Malaysia showing ABRI activity. ${event.name}: ${event.meta}.`}
      >
        <div className="mf-head" aria-hidden>
          <span className="live-dot" />
          <span className="mf-title">LIVE across Malaysia</span>
        </div>

        <div className="mf-map" aria-hidden>
          <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="mf-svg">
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
            {EVENTS.map((ev, i) => {
              const [a, b] = ev.at;
              return (
                <g key={i} className={i === index ? "mf-ev is-on" : "mf-ev"}>
                  {b ? (
                    <>
                      <path className="mf-arc" pathLength="1" d={ev.arc} />
                      <Marker x={b[0]} y={b[1]} second ring2={false} />
                      <Marker x={a[0]} y={a[1]} />
                    </>
                  ) : (
                    <Marker x={a[0]} y={a[1]} />
                  )}
                </g>
              );
            })}
          </svg>
          {EVENTS.map((ev, i) => (
            <span
              key={i}
              className={["mf-label", ev.side && `mf-${ev.side}`, i === index && "is-on"].filter(Boolean).join(" ")}
              style={{ left: `${ev.pos[0]}%`, top: `${ev.pos[1]}%` }}
            >
              <i className={`mf-k mf-k-${ev.kind}`} />
              {ev.label}
            </span>
          ))}
        </div>

        <div className="mf-stage" aria-hidden>
          {EVENTS.map((ev, i) => (
            <div
              key={i}
              className={["mf-slide", i === index && "is-on", i === prev && EVENTS.length > 1 && "is-out"].filter(Boolean).join(" ")}
            >
              <span className={ev.gold ? "mf-av mf-av-gold" : "mf-av"}>{ev.av}</span>
              <div className="mf-body">
                <p className="mf-name">{ev.name}</p>
                <p className="mf-meta">{ev.meta}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mf-foot" aria-hidden>
          <span>
            <b>200,000+</b> Malaysian businesses listed
          </span>
        </div>
      </div>
    </div>
  );
}

export { LiveMapCard };
