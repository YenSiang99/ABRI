import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Building2, Check, Plus, Star } from "lucide-react";

import { fetchLiveFeed } from "@/lib/api/businesses";
import { cn } from "@/lib/utils";

// The hero's "Live" panel, from the Nov 2026 static landing draft: a short
// column of cards, newest on top, that new ones drop into.
//
// REAL DATA ONLY (GET /businesses/live-feed, lib/liveFeed.js): the network's
// own claims, SSM verifications and endorsements, padded with real directory
// listings worded as what is true of them ("In the directory · …"). The
// panel loops over whatever comes back. Nothing here is invented; until the
// feed loads, or if it fails, the panel shows its header and no cards.
const MARKS = { check: Check, plus: Plus, star: Star, listing: Building2 };

// How the feed moves. Events ARRIVE rather than scroll: every few seconds a
// new card drops in at the top, the others ease down one slot and the last
// fades away; in between, nothing moves, so each card can be read. A
// constant crawl (the first version) made the eye chase text and read as a
// slideshow rather than something live.
const CARD_H = 62;
const GAP = 8;
const STEP = CARD_H + GAP;
const ARRIVE_EVERY_MS = 2800;
// The panel trails off through ONE soft fade over its bottom edge, so the
// oldest card dissolves as it leaves. Not a per-card opacity: a see-through
// white card over the dark page turns flat grey, which reads as muddy
// rather than faded. The top stays sharp; that's where news arrives.
const BOTTOM_FADE = "[mask-image:linear-gradient(to_bottom,#000_55%,transparent)]";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

function ActivityCard({ item }) {
  const Mark = MARKS[item.mark] ?? Building2;
  return (
    // The cards stay white in dark mode too, as in the draft: they read as
    // notifications floating over the page rather than part of it.
    <Link
      to={`/business/${item.businessId}`}
      tabIndex={-1}
      className="flex items-center gap-3 rounded-[15px] border border-grey-200 bg-white px-3 text-ink shadow-[0_1px_2px_rgba(20,20,19,0.05),0_4px_12px_rgba(20,20,19,0.04)] transition-colors hover:border-grey-300 dark:border-white/10"
      style={{ height: CARD_H }}
    >
      <span className="grid size-9 flex-none place-items-center rounded-[11px] bg-ink font-display text-[11px] font-extrabold text-yellow">
        {item.initials}
      </span>
      <span className="grid min-w-0 gap-0.5 text-left">
        <strong className="truncate font-display text-[13px] leading-tight font-bold">{item.title}</strong>
        <span className="truncate text-[11.5px] leading-snug text-grey-600">{item.detail}</span>
      </span>
      <span className="ml-auto grid size-5 flex-none place-items-center rounded-full bg-yellow-soft text-[#9c6e00]">
        <Mark className="size-3" strokeWidth={3} aria-hidden />
      </span>
    </Link>
  );
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Loads the feed, then keeps the visible cards plus the one leaving, newest
// first, cycling through it and looping at its end. Each arrival gets a
// fresh key, so a card keeps its element (and its slide) as it moves down.
function useLiveFeed(visible) {
  const [state, setState] = useState({ feed: [], next: 0, cards: [] });
  const pausedRef = useRef(false);
  const { feed } = state;

  useEffect(() => {
    let cancelled = false;
    fetchLiveFeed()
      .then((items) => {
        if (cancelled || !items?.length) return;
        const first = Math.min(visible, items.length);
        setState({ feed: items, next: first, cards: items.slice(0, first).map((item, i) => ({ key: i, item })) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    // Nothing to cycle until there are more items than slots.
    if (feed.length <= visible || prefersReducedMotion()) return undefined;
    const timer = setInterval(() => {
      if (pausedRef.current || document.hidden) return;
      setState((s) => ({
        ...s,
        next: s.next + 1,
        cards: [{ key: s.next, item: s.feed[s.next % s.feed.length], fresh: true }, ...s.cards].slice(0, visible + 1),
      }));
    }, ARRIVE_EVERY_MS);
    return () => clearInterval(timer);
  }, [feed, visible]);

  return {
    cards: state.cards,
    pause: () => (pausedRef.current = true),
    resume: () => (pausedRef.current = false),
  };
}

// `visible`: how many slots show. 4 beside the headline, 3 when it floats
// over the photo.
function LiveActivity({ className, visible = 4 }) {
  const { cards, pause, resume } = useLiveFeed(visible);

  return (
    <aside className={cn("min-w-0 text-left", className)} aria-label="Recent activity on ABRI">
      <div className="mb-3 flex items-center gap-3">
        <h2 className="m-0 flex items-center gap-2.5 font-display text-[17px] leading-tight font-bold text-ink dark:text-foreground">
          <span className="relative size-2.5 flex-none rounded-full bg-green-500" aria-hidden>
            <span className="absolute -inset-1 rounded-full border-2 border-green-500 motion-safe:animate-ping" />
          </span>
          Live
        </h2>
      </div>

      <div
        className={cn("relative px-1", BOTTOM_FADE)}
        style={{ height: visible * STEP - GAP }}
        onMouseEnter={pause}
        onMouseLeave={resume}
      >
        {cards.map(({ key, item, fresh }, i) => (
          <div
            key={key}
            className="absolute inset-x-1 top-0"
            style={{
              transform: `translateY(${i * STEP}px)`,
              opacity: i < visible ? 1 : 0,
              transition: `transform 700ms ${EASE}, opacity 700ms ${EASE}`,
            }}
            aria-hidden={i >= visible || undefined}
          >
            {/* The newcomer's own entrance: in from just above, slightly
                small, settling as the rest make room. */}
            <div className={fresh ? "motion-safe:animate-[abri-activity-in_700ms_cubic-bezier(0.22,1,0.36,1)_both]" : undefined}>
              <ActivityCard item={item} />
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

export { LiveActivity };
