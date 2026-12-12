import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";

import verifiedPhoto from "@/assets/home/light/verified.jpg";
import endorsePhoto from "@/assets/home/light/endorse.jpg";
import introducePhoto from "@/assets/home/light/introduce.jpg";
import cardPhoto from "@/assets/home/light/card.jpg";
import { WIDE } from "@/components/sections/marketing";
import { cn } from "@/lib/utils";

// "Why ABRI" from "ABRI Website – Light BG" (Dec 2026): four photo cards. On
// a desktop they loop as a carousel, the current card in the middle with its
// neighbours cut off at either side, dots and arrows underneath; on a phone
// they stack. "Get introduced" is a planned feature (the old screen was
// removed in Aug 2026), so its card carries a Coming soon tag until it
// ships. Card colours follow the hero ribbon: violet, hot pink, warm
// orange and white, each with a soft sheen in the corner like the silk.
//
// (The scroll-driven phone story this replaced is HowItWorks.jsx, kept.)

const STEPS = [
  { title: "Get verified", line: "Send us your documents. We check the business is real, then add the badge.", photo: verifiedPhoto,
    alt: "A business owner checking his ABRI profile on his phone", tone: "bg-[linear-gradient(150deg,#9a6bff_0%,#7e34ed_55%,#5b2fc0_100%)] text-white" },
  { title: "Collect endorsements", line: "Clients and partners vouch for you by name, on your profile.", photo: endorsePhoto,
    alt: "A client giving a thumbs up to a business owner", tone: "bg-[linear-gradient(150deg,#ff4f9a_0%,#f60063_55%,#bf0167_100%)] text-white" },
  { title: "Get introduced", line: "Ask someone you trust to introduce you, instead of a cold call.", soon: true, photo: introducePhoto,
    alt: "Three business owners talking over coffee", tone: "bg-[linear-gradient(150deg,#ffb15c_0%,#ff8a3d_60%,#ff6a3d_100%)] text-ink" },
  { title: "ABRI card", line: "Tap it on any phone and your verified profile opens.", photo: cardPhoto,
    alt: "An ABRI card tapped on a phone, opening a verified profile", tone: "bg-white text-ink ring-1 ring-grey-200 dark:bg-card dark:text-foreground dark:ring-border" },
];
const N = STEPS.length;

function StepCard({ step, index, className, ...rest }) {
  return (
    <article
      className={cn("relative isolate flex flex-col overflow-hidden rounded-[28px] p-3 sm:p-[18px] lg:rounded-[36px]", step.tone, className)}
      {...rest}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -top-1/4 -right-1/4 -z-10 size-[70%] rounded-full bg-white/25 blur-3xl"
      />
      <img
        src={step.photo}
        alt={step.alt}
        loading="lazy"
        className="aspect-[1.1/1] w-full rounded-[20px] object-cover lg:rounded-[26px]"
      />
      <div className="px-3 pt-5 pb-4 sm:px-4 lg:pt-8 lg:pb-7">
        <h3 className="font-display text-[26px] leading-tight font-bold tracking-[-0.02em] lg:text-[40px]">
          {String(index + 1).padStart(2, "0")}
          <span className="mx-3 align-middle text-[0.5em]" aria-hidden>
            •
          </span>
          {step.title}
        </h3>
        {step.soon && (
          <span className="mt-2 inline-block rounded-full border border-current/40 px-2.5 py-0.5 text-[12px] font-semibold lg:text-[13px]">
            Coming soon
          </span>
        )}
        <p className="mt-1.5 text-[16px] opacity-85 lg:mt-3 lg:text-[22px]">{step.line}</p>
      </div>
    </article>
  );
}

// Where each card sits relative to the current one, -2 to 2. The spare card
// waits off-screen on the side the next move comes from.
function offsetsFor(active, dir) {
  return STEPS.map((_, i) => (dir < 0 ? ((i - active + N + 2) % N) - 2 : ((i - active + N + 1) % N) - 1));
}

function Carousel() {
  const [state, setState] = useState(() => {
    const offsets = offsetsFor(0, 1);
    return { active: 0, offsets, before: offsets };
  });
  const go = (to, dir) =>
    setState((s) => {
      const active = (to + N) % N;
      return { active, offsets: offsetsFor(active, dir), before: s.offsets };
    });

  return (
    <div className="hidden lg:block">
      <div className="grid overflow-hidden" aria-roledescription="carousel">
        {STEPS.map((step, i) => {
          const at = state.offsets[i];
          // A card that wraps round jumps rather than sweeping across the
          // row; only its fade animates.
          const jump = Math.abs(at - state.before[i]) > 1;
          return (
            <StepCard
              key={step.title}
              step={step}
              index={i}
              className={cn(
                "col-start-1 row-start-1 w-[52%] justify-self-center duration-500 ease-[cubic-bezier(0.33,1,0.68,1)]",
                jump ? "transition-opacity" : "transition-[transform,opacity]",
                Math.abs(at) > 1 && "opacity-0",
              )}
              style={{ transform: `translateX(calc(${at} * (100% + 28px)))` }}
              aria-hidden={at !== 0}
            />
          );
        })}
      </div>

      <div className="mt-10 flex items-center justify-between">
        <div className="flex items-center gap-4">
          {STEPS.map((step, i) => (
            <button
              key={step.title}
              type="button"
              onClick={() => go(i, i < state.active ? -1 : 1)}
              aria-label={`Show ${step.title}`}
              aria-current={i === state.active}
              className={cn(
                "h-3.5 rounded-full transition-all duration-300",
                i === state.active ? "w-[72px] bg-yellow" : "w-3.5 bg-grey-300 hover:bg-grey-400",
              )}
            />
          ))}
        </div>
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => go(state.active - 1, -1)}
            aria-label="Previous"
            className="grid size-12 place-items-center rounded-full bg-white text-ink shadow-[0_6px_18px_rgba(20,20,19,0.14)] transition-transform hover:-translate-y-px dark:bg-card dark:text-foreground"
          >
            <ChevronLeft className="size-6" />
          </button>
          <button
            type="button"
            onClick={() => go(state.active + 1, 1)}
            aria-label="Next"
            className="grid size-12 place-items-center rounded-full bg-yellow text-ink shadow-[0_6px_18px_rgba(20,20,19,0.14)] transition-transform hover:-translate-y-px"
          >
            <ChevronRight className="size-6" />
          </button>
        </div>
      </div>
    </div>
  );
}

function WhyAbri() {
  return (
    <section id="how-it-works" className="relative -mt-16 rounded-t-[36px] lg:-mt-24 bg-surface-2 pt-14 pb-28 lg:rounded-t-[64px] lg:pt-24 lg:pb-40 dark:bg-background">
      <div className={WIDE}>
        <div className="flex flex-col items-center gap-6 text-center lg:flex-row lg:items-end lg:justify-between lg:text-left">
          <div>
            <h2 className="font-display text-[44px] leading-tight font-bold tracking-[-0.03em] text-ink lg:text-[64px] dark:text-foreground">
              Why ABRI
            </h2>
            <p className="mt-2 max-w-[760px] text-[18px] leading-snug text-grey-600 lg:text-[26px] dark:text-muted-foreground">
              How it works, from listing to handshake.
            </p>
          </div>
          <Link
            to="/faq"
            className="inline-flex h-12 flex-none items-center gap-3 rounded-full bg-yellow px-7 text-[17px] font-bold text-ink transition-all hover:-translate-y-px hover:bg-yellow-hi"
          >
            Read the FAQ
          </Link>
        </div>

        <div className="mt-10 lg:mt-14">
          <Carousel />
          <div className="grid gap-8 sm:grid-cols-2 lg:hidden">
            {STEPS.map((step, i) => (
              <StepCard key={step.title} step={step} index={i} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export { WhyAbri };
