import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";

import { BTN_PRIMARY, CONTAINER, H2, TEXT_LINK } from "@/components/sections/marketing";
import { SceneStage } from "@/components/sections/WhyScenes";
import { cn } from "@/lib/utils";

// "Why ABRI": four cards, one per point, each with its title and line at
// the top, Join / Explore at the bottom and its own picture (owner's call,
// 5 Dec 2026). The pictures follow one made-up business, Lebuh Coffee, and
// play with the scroll. The section pins under the menu bar as a timeline
// over a stack of cards: the current card holds still at the top while the scroll
// plays its picture (and rewinds it, scrolling up), the next card peeking
// in below; once the picture is done the stack slides up one card. A step
// in the timeline jumps to its card. Once a reader has scrolled through all
// four, the section turns into plain cards whose pictures loop by
// themselves, for good on this browser (owner's call, 5 Dec 2026): the
// scroll-driven version is for the first look, not every visit. The
// "Explore" links go to the nearest existing page until each feature has
// its own.

const STEPS = [
  {
    title: "Get verified",
    line: "Our team checks every business by hand. So you know it’s real.",
    explore: { label: "Explore ABRI Verified", to: "/faq" },
  },
  {
    title: "Earn endorsements",
    line: "People you worked with say you did a good job.",
    explore: { label: "Explore endorsements", to: "/directory" },
  },
  {
    title: "Get introduced",
    line: "People who trust you send you new customers.",
    explore: { label: "Explore introductions", to: "/faq" },
  },
  {
    title: "Tap your NFC card",
    line: "Tap your card on any phone. Your details pop up.",
    explore: { label: "Explore NFC cards", to: "/faq" },
  },
];

// Scroll lengths, in screen heights: PLAY to play a card's picture (its
// last fifth holds it finished), SLIDE to move the stack on to the next card.
const PLAY = 0.8;
const SLIDE = 0.35;
const UNITS = STEPS.length * PLAY + (STEPS.length - 1) * SLIDE;
const startOf = (i) => i * (PLAY + SLIDE);

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => x * x * (3 - 2 * x);
// The section after this one on the page, which peeks in under the last card.
const nextSection = () => document.getElementById("how-it-works")?.nextElementSibling ?? null;

// How far below the last card the next section's heading peeks in.
const NEXT_GAP = 48;
const START = { active: 0, fills: STEPS.map(() => 0), ats: STEPS.map(() => 0), shift: 0, tail: 0 };

// Where the reader is: `active` is the card in view, `fills[i]` how far the
// timeline runs from step i to the next, `ats[i]` how far card i's picture
// has played, `shift` how far the stack has slid up, in px, and `tail` how
// far the next section is pulled up under the wrapper (see below).
// `onDone` is called once every picture has played through and the
// section has gone off the top of the screen.
function useSectionScroll(wrapper, sticky, cards, onDone) {
  const [pos, setPos] = useState(START);
  const played = useRef(STEPS.map(() => false));
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const w = wrapper.current;
      const st = sticky.current;
      if (!w || !st) return;
      const top = parseFloat(getComputedStyle(st).top) || 0;
      const r = w.getBoundingClientRect();
      const s = clamp01((top - r.top) / (r.height - st.offsetHeight)) * UNITS;
      const tops = cards.current.map((el) => el?.offsetTop ?? 0);

      let active = 0;
      let shift = 0;
      STEPS.forEach((_, i) => {
        const local = s - startOf(i);
        if (local < 0) return;
        active = i;
        shift = tops[i];
        const slide = (local - PLAY) / SLIDE;
        if (i < STEPS.length - 1 && slide > 0) {
          shift = tops[i] + (tops[i + 1] - tops[i]) * ease(clamp01(slide));
          if (slide > 0.5) active = i + 1;
        }
      });
      const ats = STEPS.map((_, i) => clamp01((s - startOf(i)) / (PLAY * 0.8)));
      const fills = STEPS.map((_, i) => clamp01((s - startOf(i)) / (PLAY + SLIDE)));
      // A picture counts as played once it has been seen part-way through:
      // jumping past the section from the menu lands beyond it instead.
      ats.forEach((at, i) => {
        if (at > 0 && at < 1) played.current[i] = true;
      });
      // The next section rides along under the last card, NEXT_GAP below it,
      // like a card peeking in, and is never further down than that: so it
      // peeks in under card 4 the whole time card 4 is pinned (owner's call,
      // 5 Dec 2026). It is held there with `position: sticky` and a `bottom`
      // worked out here, not with a transform set from the scroll: the
      // browser scrolls the page a frame before this code can answer, so a
      // transform made the section jump on every scroll step, while sticky
      // is held in place by the browser itself and `bottom` only changes
      // when the stack slides. `tail` pulls the section up by the empty
      // height under the last card, so that when this section lets go the
      // next one is already in place and its sticky lets go too.
      const last = cards.current[STEPS.length - 1];
      const view = last?.parentElement?.parentElement;
      const next = nextSection();
      let tail = 0;
      if (last && view && next) {
        const padTop = parseFloat(getComputedStyle(next).paddingTop) || 0;
        tail = Math.max(0, st.offsetHeight - (view.offsetTop + last.offsetHeight + NEXT_GAP - padTop));
        // Measured from where the box sits while pinned (`top`), not where it
        // is now: that keeps `bottom` fixed except while the stack slides, and
        // the hold lets go exactly when the box does.
        const lastBottom = top + view.offsetTop + last.offsetTop - shift + last.offsetHeight;
        const wantTop = lastBottom + NEXT_GAP - padTop;
        next.style.position = "sticky";
        next.style.bottom = `${Math.round(window.innerHeight - wantTop - next.offsetHeight)}px`;
      }
      setPos({ active, fills, ats, shift, tail });
      if (r.bottom < 0 && played.current.every(Boolean)) done.current?.();
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      const next = nextSection();
      if (next) {
        next.style.position = "";
        next.style.bottom = "";
      }
    };
  }, [wrapper, sticky, cards]);

  // Scroll to where card i's picture starts.
  const jump = (i) => {
    const w = wrapper.current;
    const st = sticky.current;
    if (!w || !st) return;
    const top = parseFloat(getComputedStyle(st).top) || 0;
    const r = w.getBoundingClientRect();
    const run = r.height - st.offsetHeight;
    window.scrollTo({ top: window.scrollY + r.top - top + (startOf(i) / UNITS) * run + 1, behavior: "smooth" });
  };

  return { ...pos, jump };
}

// For the plain cards: `active` is the last card whose top has passed the
// middle of the screen, `fills[i]` how far the timeline runs from step i to
// the next.
function useFreeScroll(cards) {
  const [pos, setPos] = useState({ active: 0, fills: STEPS.map(() => 0) });

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const mid = window.innerHeight / 2;
      const tops = cards.current.map((el) => el?.getBoundingClientRect().top ?? Infinity);
      let active = 0;
      tops.forEach((top, i) => {
        if (top <= mid) active = i;
      });
      const fills = tops.map((top, i) => (i < tops.length - 1 ? clamp01((mid - top) / (tops[i + 1] - top)) : 0));
      setPos({ active, fills });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [cards]);

  return pos;
}

// The timeline under the menu bar. On a phone only the current step's name
// shows beside the dots.
function Timeline({ active, fills, onPick, className }) {
  const current = STEPS[active];
  return (
    <div className={cn("flex-none py-3", className)}>
      <ol className="flex items-center">
        {STEPS.map((step, i) => {
          const done = i < active;
          const on = i === active;
          return (
            <li key={step.title} className={cn("flex items-center", i < STEPS.length - 1 && "flex-1")}>
              <button
                type="button"
                onClick={() => onPick(i)}
                aria-current={on ? "step" : undefined}
                className="group flex flex-none items-center gap-2.5"
              >
                <span
                  className={cn(
                    "grid size-7 place-items-center rounded-full font-display text-[12px] font-bold tabular-nums transition-colors duration-300",
                    on && "bg-yellow text-ink",
                    done && "bg-ink text-yellow dark:bg-white dark:text-ink",
                    !on &&
                      !done &&
                      "border border-grey-300 text-grey-500 group-hover:border-ink group-hover:text-ink dark:border-white/15 dark:text-muted-foreground dark:group-hover:border-foreground dark:group-hover:text-foreground",
                  )}
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <span
                  className={cn(
                    "hidden font-display text-[14px] font-bold whitespace-nowrap transition-colors duration-300 lg:inline",
                    on
                      ? "text-ink dark:text-foreground"
                      : "text-grey-500 group-hover:text-ink dark:text-muted-foreground dark:group-hover:text-foreground",
                  )}
                >
                  {step.title}
                </span>
              </button>
              {i < STEPS.length - 1 && (
                <span
                  className="mx-3 h-0.5 flex-1 overflow-hidden rounded-full bg-grey-200 dark:bg-white/10"
                  aria-hidden
                >
                  <span className="block h-full origin-left bg-yellow" style={{ transform: `scaleX(${fills[i]})` }} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 font-display text-[14px] font-bold text-ink lg:hidden dark:text-foreground" aria-hidden>
        {current.title}
      </p>
    </div>
  );
}

// `at` is how far the picture has played, from the scroll; left out, the
// picture loops by itself.
function Card({ step, index, at, cardRef }) {
  return (
    <article
      ref={cardRef}
      className="grid scroll-mt-[calc(var(--nav)+var(--tl)+8px)] gap-6 rounded-[28px] border border-grey-200 bg-white p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12 lg:rounded-[32px] lg:p-10 dark:border-border dark:bg-card"
    >
      <div className="flex flex-col lg:py-2">
        <span className="font-display text-[15px] font-bold tabular-nums text-yellow-ink dark:text-yellow">
          {String(index + 1).padStart(2, "0")}
        </span>
        <h3 className="mt-2 font-display text-[32px] leading-[1.1] font-bold tracking-[-0.03em] text-ink md:text-[44px] dark:text-foreground">
          {step.title}
        </h3>
        <p className="mt-3 max-w-[420px] text-[17px] leading-[1.5] text-grey-600 md:text-[19px] dark:text-muted-foreground">
          {step.line}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 lg:mt-auto lg:pt-8">
          <Link to="/register" className={BTN_PRIMARY}>
            Join ABRI
          </Link>
          <Link to={step.explore.to} className={TEXT_LINK}>
            {step.explore.label}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
      <div className="max-lg:order-first">
        <SceneStage
          index={index}
          at={at}
          className="aspect-[4/3] max-h-[calc(100svh-var(--nav)-var(--tl)-300px)] w-full rounded-[20px] bg-yellow-soft lg:max-h-[calc(100svh-var(--nav)-var(--tl)-200px)] lg:rounded-[24px] dark:bg-yellow/10"
        />
      </div>
    </article>
  );
}

// The first look: a tall wrapper, and inside it a box pinned under the menu
// bar holding the timeline and the window onto the stack of cards.
function PinnedStory({ onDone }) {
  const wrapper = useRef(null);
  const sticky = useRef(null);
  const cards = useRef([]);
  const { active, fills, ats, shift, tail, jump } = useSectionScroll(wrapper, sticky, cards, onDone);

  // The next section is pulled up by `tail` (see useSectionScroll) so it
  // peeks in under the last card. The pinned box lets clicks through its
  // empty parts to it.
  return (
    <div
      ref={wrapper}
      className="relative mt-4"
      style={{ height: `calc(100svh - var(--nav) + ${UNITS * 100}svh)`, marginBottom: -tail }}
    >
      <div ref={sticky} className="pointer-events-none sticky top-(--nav) flex h-[calc(100svh-var(--nav))] flex-col">
        <Timeline active={active} fills={fills} onPick={jump} className="pointer-events-auto" />
        {/* The window onto the stack, the current card at its top, fading
            out at the bottom where the next card peeks in. */}
        <div className="relative min-h-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_bottom,black_calc(100%-56px),transparent)]">
          <div className="pointer-events-auto grid gap-6 pt-1" style={{ transform: `translateY(${-shift}px)` }}>
            {STEPS.map((step, i) => (
              <Card key={step.title} step={step} index={i} at={ats[i]} cardRef={(el) => (cards.current[i] = el)} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// After the first look: the cards scroll by as usual, each picture looping
// by itself, under a timeline that sticks below the menu bar.
function PlainCards() {
  const cards = useRef([]);
  const { active, fills } = useFreeScroll(cards);
  const pick = (i) => cards.current[i]?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="mt-4">
      <Timeline
        active={active}
        fills={fills}
        onPick={pick}
        className="sticky top-(--nav) z-20 -mx-5 border-b border-grey-200 bg-surface/90 px-5 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-12 lg:px-12 dark:border-border dark:bg-background/90"
      />
      <div className="mt-6 grid gap-6">
        {STEPS.map((step, i) => (
          <Card key={step.title} step={step} index={i} cardRef={(el) => (cards.current[i] = el)} />
        ))}
      </div>
    </div>
  );
}

const SEEN_KEY = "abri.whyAbriSeen";

// The screen position the switch keeps still: the next section's top, or
// this section's bottom when it is the last on the page.
const anchorTop = (sectionEl) => {
  const next = sectionEl?.nextElementSibling;
  if (next) return next.getBoundingClientRect().top;
  return sectionEl?.getBoundingClientRect().bottom ?? null;
};

const seenBefore = () => {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
};

function HowItWorks() {
  const section = useRef(null);
  const [plain, setPlain] = useState(seenBefore);
  // Where the next section's top (or, with none, this section's bottom) sat
  // on screen just before the switch, so the page can be put back where it
  // was once this section is shorter. The next section, not this one's
  // bottom: the pinned version pulls the next section up with a negative
  // margin that sits outside this section's box.
  const bottomBefore = useRef(null);

  const finish = () => {
    if (plain) return;
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Private mode or storage off: plain for this visit only.
    }
    bottomBefore.current = anchorTop(section.current);
    setPlain(true);
  };

  // The switch happens with the section above the screen, and shortens it
  // by several screens: scroll by the same amount so nothing on screen moves.
  useLayoutEffect(() => {
    if (!plain || bottomBefore.current == null || !section.current) return;
    window.scrollBy(0, anchorTop(section.current) - bottomBefore.current);
    bottomBefore.current = null;
  }, [plain]);

  return (
    <section
      ref={section}
      id="how-it-works"
      className={cn(CONTAINER, "pt-16 [--nav:64px] [--tl:96px] md:pt-[120px] min-[480px]:[--nav:82px] lg:[--tl:72px]")}
    >
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 className={H2}>Why ABRI</h2>
          <p className="mt-2 text-[17px] leading-[1.5] text-grey-600 dark:text-muted-foreground">
            Follow one business, Lebuh Coffee, as it builds trust on ABRI.
          </p>
        </div>
        <Link to="/faq" className={TEXT_LINK}>
          Read the FAQ
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>

      {plain ? <PlainCards /> : <PinnedStory onDone={finish} />}
    </section>
  );
}

export { HowItWorks };
