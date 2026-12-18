import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import { V11_WRAP } from "@/components/sections/marketing";
import { JOIN_SCENES } from "@/components/sections/joinScenes";
import { cn } from "@/lib/utils";
import "./homeV11.css";

// "Your business may already be here.": the three steps to joining, from the
// Homepage v11 design (brought over 19 Dec 2026). Each step lights up in turn
// while its illustration plays on the right: find the shop, claim it with
// the key, get the ABRI Verified seal. A step runs 7 beats of 650 ms; the
// illustration's moves are classes added from a beat onward, as v11 does.
//
// The count is the real directory size (223,876 on 19 Dec 2026), rounded
// down, like the hero card's.

const STEPS = [
  { title: "Find or add your business", text: "Look for your business name, or add it to the list." },
  { title: "Claim your business", text: "Complete your details and submit them for review." },
  { title: "Get ABRI Verified", text: "Your badge appears once verification is approved." },
];

// [class, from beat] for each step's scene.
const RULES = [
  [["a1", 1], ["lit", 3]],
  [["a1", 1], ["a2", 3], ["a3", 4]],
  [["d0", 1], ["d1", 2], ["d2", 3], ["stamped", 4], ["boom", 4]],
];
const BEAT_MS = 650;
const BEATS = 7;

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function JoinSteps() {
  // Reduced motion: the last step, finished, and still.
  const [beat, setBeat] = useState(() => (reducedMotion() ? 2 * BEATS + 6 : 0));
  const stage = useRef(null);

  useEffect(() => {
    if (reducedMotion()) return undefined;
    let onScreen = false;
    const io = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting), { threshold: 0.15 });
    io.observe(stage.current);
    const timer = setInterval(() => {
      if (onScreen && !document.hidden) setBeat((b) => (b + 1) % (3 * BEATS));
    }, BEAT_MS);
    return () => {
      clearInterval(timer);
      io.disconnect();
    };
  }, []);

  const step = Math.floor(beat / BEATS);
  const phase = beat % BEATS;

  return (
    <section
      id="join"
      aria-labelledby="join-title"
      className="v11 relative -mt-16 rounded-t-[28px] bg-[#f4f1ec] pt-[72px] pb-28 min-[721px]:rounded-t-[48px] min-[721px]:pt-[104px] min-[721px]:pb-36 lg:-mt-24 lg:pb-40 dark:bg-card"
    >
      <div className={cn(V11_WRAP, "grid items-center gap-12 min-[1101px]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] min-[1101px]:gap-16")}>
        <div>
          <h2
            id="join-title"
            className="font-display text-[clamp(34px,4.2vw,52px)] leading-[1.05] font-extrabold tracking-[-0.025em] text-balance text-ink dark:text-foreground"
          >
            Your business may already be here.
          </h2>
          <p className="mt-4 max-w-[38ch] text-[18px] leading-relaxed text-grey-600 dark:text-muted-foreground">
            200,000+ Malaysian businesses are already listed. What are you waiting for?
          </p>

          <ol className="mt-8 grid gap-2.5">
            {STEPS.map((s, i) => {
              const on = i === step;
              return (
                <li
                  key={s.title}
                  aria-current={on ? "step" : undefined}
                  className={cn(
                    "flex items-start gap-4 rounded-[20px] border px-[18px] py-4 transition-[background,box-shadow,border-color] duration-400",
                    on
                      ? "border-[#e6e3db] bg-white shadow-[0_12px_30px_rgb(19_16_14/0.07)] dark:border-border dark:bg-background"
                      : "border-transparent",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-10 flex-none place-items-center rounded-full font-display text-[17px] font-extrabold text-ink tabular-nums transition-colors duration-400",
                      on ? "bg-[#fbca06]" : "bg-[#e6e1d8] dark:bg-white/15 dark:text-foreground",
                    )}
                  >
                    {i + 1}
                  </span>
                  <div>
                    <h3
                      className={cn(
                        "font-display text-[20px] leading-tight font-extrabold",
                        on ? "text-ink dark:text-foreground" : "text-[#2b2a27] dark:text-foreground/80",
                      )}
                    >
                      {s.title}
                    </h3>
                    <p className="mt-1 text-[15px] text-grey-600 dark:text-muted-foreground">{s.text}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          <Link
            to="/directory"
            className="mt-7 inline-flex h-[52px] items-center gap-2.5 rounded-full bg-yellow px-7 text-[16px] font-bold text-ink transition-all hover:-translate-y-px hover:bg-yellow-hi"
          >
            Find my business
            <ArrowRight className="size-[18px]" aria-hidden />
          </Link>
        </div>

        <div ref={stage} className="gs-stage gs dark:ring-1 dark:ring-white/10" aria-hidden>
          <span className="gs-count">{step + 1} / 3</span>
          {JOIN_SCENES.map((svg, i) => {
            const classes = i === step ? ["on", ...RULES[i].filter(([, from]) => phase >= from).map(([c]) => c)] : [];
            return (
              <div
                key={i}
                className={cn("gs-scene", ...classes)}
                // Static artwork from the design file, no user content.
                dangerouslySetInnerHTML={{ __html: svg }}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

export { JoinSteps };
