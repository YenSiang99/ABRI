import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BadgeCheck, Search } from "lucide-react";

import heroImage from "@/assets/home/hero.jpg";
import { HeroFacts } from "@/components/sections/HeroFacts";
import { LiveActivity } from "@/components/sections/LiveActivity";
import { NetworkMap } from "@/components/sections/NetworkMap";
import { NetworkBackground } from "@/components/sections/NetworkBackground";
import { hasSignedInBefore } from "@/lib/returningVisitor";
import { cn } from "@/lib/utils";

// The hero follows Homepage v6 in the Oct 2026 draft (itself modelled on
// blinq.me): a centred headline, then a wide rounded "stage" that runs past
// the bottom of the first screen so the page visibly continues. Floating
// cards around the stage come from Homepage v5.
//
// The stage plays HERO_VIDEO when one is set and shows the photo until then.
// Drop an mp4 in src/assets/home/ and import it here to switch it on.
const HERO_VIDEO = null;

// Two hero layouts, both kept:
//  - true:  from 1200px, headline and search on the left and the Live
//           activity panel on the right (the Nov 2026 landing draft), with
//           the panel floating over the photo from 1024 to 1199px;
//  - false: centred like blinq.me at every width, with the panel floating
//           over the photo's top-right corner from 1024px.
// Flip this to switch; nothing else needs to change.
const LIVE_FEED_BESIDE_HEADLINE = true;
const split = LIVE_FEED_BESIDE_HEADLINE;

// A floating card. The three of them bob out of step with each other.
const BUBBLE =
  "absolute z-10 rounded-[20px] bg-white p-4 text-left text-ink shadow-[0_18px_50px_rgba(20,20,19,0.16),0_2px_6px_rgba(20,20,19,0.06)] motion-safe:animate-[abri-float_7s_ease-in-out_infinite] dark:bg-card dark:text-foreground";

const AVATAR = "grid flex-none place-items-center font-display font-bold";

function VerifiedPill() {
  return (
    <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-yellow px-2.5 py-0.5 text-[12px] font-bold text-ink">
      <BadgeCheck className="size-3.5" aria-hidden />
      ABRI Verified
    </span>
  );
}

// Bottom left: what a verified profile looks like.
function ProfileBubble() {
  return (
    <div
      className={cn(BUBBLE, "bottom-32 -left-9 hidden w-[310px] lg:block")}
      aria-hidden
    >
      <div className="flex items-center gap-3">
        <span
          className={cn(
            AVATAR,
            "size-[46px] rounded-[14px] bg-ink text-[18px] text-yellow",
          )}
        >
          C
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-[15px] leading-tight font-bold">
            Contoh Trading Sdn Bhd
          </p>
          <p className="text-[13px] text-grey-600 dark:text-muted-foreground">
            Trading · Kuala Lumpur
          </p>
          <VerifiedPill />
        </div>
      </div>
      <div className="mt-3.5 hidden gap-2 border-t border-grey-200 pt-3 sm:flex dark:border-border">
        {[
          ["3", "endorsements"],
          ["2", "intros made"],
          ["Active", "with SSM"],
        ].map(([value, label]) => (
          <span
            key={label}
            className="flex-1 rounded-[10px] bg-surface-2 px-2.5 py-2 text-[12px] leading-tight text-grey-600 dark:bg-muted dark:text-muted-foreground"
          >
            <b className="block font-display text-[16px] text-ink dark:text-foreground">
              {value}
            </b>
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

// Top right: the rotating "Just claimed" card that used to sit under the old hero copy.
// The search from Homepage v3, in the place blinq.me keeps its two buttons:
// one field and a gold button in a white box (white in both themes, as V3
// sets it on a dark hero). No "Try" chips: the moving row of industries under
// it does that job. It hands off to /directory, which matches names,
// industries, SSM numbers and websites from ?q=.
function HeroSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");


  return (
    <div className={cn("mx-auto grid w-full max-w-[calc(var(--hr)*46)] justify-items-center gap-4", split && "min-[1200px]:mx-0")}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const q = query.trim();
          navigate(q ? `/directory?q=${encodeURIComponent(q)}` : "/directory");
        }}
        className="flex w-full gap-1.5 rounded-xl border border-grey-200 bg-white p-1 min-[480px]:gap-2 min-[480px]:p-[calc(var(--hr)*0.4)] shadow-[0_12px_40px_rgba(17,24,39,0.08)] dark:border-transparent dark:shadow-none"
      >
        <label className="flex min-w-0 flex-1 items-center gap-2 pl-2 text-grey-600 min-[480px]:gap-2.5 min-[480px]:pl-3">
          <Search className="size-[18px] flex-none" aria-hidden />
          <span className="sr-only">Search businesses</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Company or industry"
            autoComplete="off"
            className="h-10 w-full min-w-0 border-0 bg-transparent text-[15px] text-ink min-[480px]:h-[calc(var(--hr)*3.2)] min-[480px]:text-[length:calc(var(--hr)*1.2)] outline-none placeholder:text-grey-500"
          />
        </label>
        <button
          type="submit"
          className="inline-flex h-10 items-center justify-center rounded-lg bg-yellow px-4 text-[14px] min-[480px]:h-[calc(var(--hr)*3.2)] min-[480px]:text-[15px] font-bold whitespace-nowrap text-ink transition-all duration-150 hover:-translate-y-px hover:bg-yellow-hi min-[480px]:px-[22px]"
        >
          Search
        </button>
      </form>


    </div>
  );
}

// Linear's load-in, measured frame by frame on linear.app (Nov 2026):
//  - the headline comes in as whole LINES, not words, about 50ms apart;
//  - each line goes from invisible and 10px blurred to sharp, the blur
//    clearing in step with the fade, with no movement;
//  - a smooth cubic ease-out over about one second;
//  - nothing starts until the web fonts are ready, so no line redraws in a
//    different font halfway through;
//  - the sub-copy, search and row below are there from the start;
//  - the photo / video fades in, opacity only, after the headline has
//    landed, and never before its file has loaded: a fade that runs before
//    the image arrives ends with it popping in at full strength. Linear's
//    image reaches half strength ~275ms in and eases out over ~1.3s.
// Written out in full (cubic ease-out) so Tailwind can see the class name.
const LINE_IN = "motion-safe:animate-[abri-blur-in_1000ms_cubic-bezier(0.33,1,0.68,1)_backwards]";
const LINE_STEP = 50; // ms between the label and each headline line
const MEDIA_DELAY = 900; // ms after the fonts are ready: the headline has landed
const MEDIA_IN = "motion-safe:animate-[abri-fade-in_1300ms_cubic-bezier(0.33,1,0.68,1)_backwards]";

// When the hero photo (or video) finished loading (a performance.now() time),
// or null before, so its fade never runs ahead of the file. Gives up waiting
// after 4s and shows it regardless.
function useMediaLoadedAt() {
  const ref = useRef(null);
  const [loadedAt, setLoadedAt] = useState(null);
  const markLoaded = () => setLoadedAt((t) => t ?? performance.now());
  useEffect(() => {
    const el = ref.current;
    // Already loaded (from cache) before React attached the handler.
    const frame = requestAnimationFrame(() => {
      if (el && (el.complete || el.readyState >= 2)) markLoaded();
    });
    const timer = setTimeout(markLoaded, 4000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, []);
  return [ref, loadedAt, markLoaded];
}

// True once the hero's fonts have loaded, or after 800ms regardless so a slow
// font never holds the page back. Until then the animated pieces wait,
// invisible (only for visitors who allow motion).
// Returns when that happened (a performance.now() time), or null before.
function useFontsReady() {
  const [readyAt, setReadyAt] = useState(null);
  useEffect(() => {
    let done = false;
    const go = () => {
      if (!done) {
        done = true;
        setReadyAt(performance.now());
      }
    };
    const timer = setTimeout(go, 800);
    if (document.fonts?.ready) document.fonts.ready.then(go);
    else go();
    return () => clearTimeout(timer);
  }, []);
  return readyAt;
}

function Hero() {
  const readyAt = useFontsReady();
  const ready = readyAt !== null;
  const [mediaRef, mediaLoadedAt, onMediaLoad] = useMediaLoadedAt();
  // Each animated piece is held invisible until the fonts are ready, then
  // plays its entrance with the given delay.
  const enter = (animation, delay) => ({
    className: ready ? animation : "motion-safe:opacity-0",
    style: ready ? { animationDelay: `${delay}ms` } : undefined,
  });
  const label = enter(LINE_IN, 0);
  const line1 = enter(LINE_IN, LINE_STEP);
  const line2 = enter(LINE_IN, LINE_STEP * 2);
  // First visit on this device: the cascade carries on down through the
  // sub-copy, search and moving row. Someone who has signed in here before
  // gets those three from the first frame (as Linear does), so the search is
  // ready the moment they land; the headline and photo still play.
  const [firstVisit] = useState(() => !hasSignedInBefore());
  const still = { className: undefined, style: undefined };
  const subCopy = firstVisit ? enter(LINE_IN, LINE_STEP * 3) : still;
  const search = firstVisit ? enter(LINE_IN, LINE_STEP * 4) : still;
  const row = firstVisit ? enter(LINE_IN, LINE_STEP * 5) : still;
  const activity = enter(LINE_IN, LINE_STEP * 4);
  const network = enter(MEDIA_IN, MEDIA_DELAY);
  // The photo waits for both the fonts and its own file. If the file came
  // late, it uses only what is left of the usual delay, so it fades in as
  // soon as it arrives rather than popping in.
  const photo =
    ready && mediaLoadedAt !== null
      ? {
          className: MEDIA_IN,
          style: { animationDelay: `${Math.round(Math.max(0, MEDIA_DELAY - Math.max(0, mediaLoadedAt - readyAt)))}ms` },
        }
      : { className: "motion-safe:opacity-0", style: undefined };

  return (
    // blinq.me's hero proportions. Blinq sets its root font size fluidly,
    // clamp(0.7rem, 0.45rem + 0.46vw, 0.9rem) (about 13px on a 1280px
    // laptop, 14.4px from ~1560px up), and lays the hero out in rem, so the
    // whole block shrinks with the window and the photo always shows on the
    // first screen. Our root stays 16px for the rest of the app, so the hero
    // carries that size as --hr and every size from 480px up is a multiple of
    // it: 5 above, 8 at the sides from 992px (2 below), 3 between blocks, a
    // 4.5 headline. Below 480px, Blinq's phone layout measured in px.
    <header
      style={{ "--hr": "clamp(11.2px, calc(7.2px + 0.46vw), 14.4px)" }}
      className="relative isolate overflow-x-clip px-[17px] pt-[50px] text-center min-[480px]:px-[calc(var(--hr)*2)] min-[480px]:pt-[calc(var(--hr)*5)] min-[992px]:px-[calc(var(--hr)*8)]"
    >
      <NetworkBackground className={network.className} style={network.style} />
      {/* Below 480px, Blinq's phone layout as measured at 390px: 17px sides,
          50px above, a 42px headline, 14px sub-copy, 28px between blocks,
          21px video corners, so the whole video sits on the first screen. */}
      <div className="mx-auto grid max-w-[calc(var(--hr)*120)] grid-cols-[minmax(0,1fr)] gap-7 min-[480px]:gap-[calc(var(--hr)*3)]">
        <div className="grid gap-7 min-[480px]:gap-[calc(var(--hr)*3)]">
          {/* From 1200px, two columns across the photo's width: headline and
              search on the left, Live activity on the right (the Nov 2026
              landing draft). The headline drops to 4.2 so it still sets on
              two lines, and the left column comes out about as tall as the
              panel, so the photo starts where it does in the centred layout.
              Below 1200px the hero is centred as on blinq.me. */}
          <div className={cn("grid gap-7 min-[480px]:gap-[calc(var(--hr)*3)]", split && "min-[1200px]:mx-auto min-[1200px]:w-full min-[1200px]:max-w-[calc(var(--hr)*104)] min-[1200px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] min-[1200px]:items-center min-[1200px]:gap-x-[calc(var(--hr)*4)]")}>
          <div className={cn("grid gap-7 min-[480px]:gap-[calc(var(--hr)*3)]", split && "min-[1200px]:gap-[calc(var(--hr)*2)] min-[1200px]:text-left")}>
          <div className={cn("grid justify-items-center gap-4 min-[480px]:gap-[calc(var(--hr)*1.25)]", split && "min-[1200px]:justify-items-start")}>
            <span
              style={label.style}
              className={cn(
                label.className,
                "inline-flex items-center gap-2 rounded-full bg-yellow-soft py-1.5 pr-3.5 pl-2 text-[13px] font-semibold whitespace-nowrap text-ink sm:gap-2.5 sm:py-2 sm:pr-4 sm:pl-2.5 sm:text-[14px] dark:bg-yellow/15 dark:text-foreground",
              )}
            >
              <span className="inline-flex items-center gap-1 rounded-full bg-yellow px-2 py-0.5 text-[12px] font-bold text-ink">
                <BadgeCheck className="size-3.5" aria-hidden />
                <span className="max-[399px]:sr-only">Verified</span>
              </span>
              Malaysia’s verified business network
            </span>
            <h1
              className={cn(
                "mx-auto w-[80%] font-display text-[42px] leading-none font-semibold tracking-[-0.03em] text-ink min-[480px]:w-3/4 min-[480px]:text-[length:calc(var(--hr)*4.5)] min-[768px]:w-[65%] min-[992px]:w-auto min-[992px]:max-w-[calc(var(--hr)*52)] dark:text-foreground",
                split && "min-[1200px]:mx-0 min-[1200px]:text-[length:calc(var(--hr)*4.2)]",
              )}
            >
              <span className={cn("block", line1.className)} style={line1.style}>
                Do business with people
              </span>
              <span className={cn("inline-block", line2.className)} style={line2.style}>
                <span className="bg-[linear-gradient(transparent_82%,var(--yellow)_82%)] px-[0.04em]">you can trust.</span>
              </span>
            </h1>
          </div>

          <div className={cn("mx-auto grid w-full max-w-[calc(var(--hr)*50)] gap-7 min-[480px]:gap-[calc(var(--hr)*2)]", split && "min-[1200px]:mx-0")}>
            <p
              className={cn("mx-auto w-[85%] text-[14px] leading-[1.35] text-grey-600 min-[480px]:w-auto min-[480px]:text-[length:calc(var(--hr)*1.25)] dark:text-muted-foreground", split && "min-[1200px]:mx-0", subCopy.className)}
              style={subCopy.style}
            >
              Find partners, build trust and discover opportunities.
            </p>
            <div className={search.className} style={search.style}>
              <HeroSearch />
            </div>
          </div>
          </div>
          {split && (
            <div className={cn("hidden min-[1200px]:block", activity.className)} style={activity.style}>
              <NetworkMap />
            </div>
          )}
          </div>

          {/* Closer to the search than the usual block gap, as Blinq's trust
              row sits under its buttons. */}
          <div className={cn("min-w-0 min-[480px]:-mt-[calc(var(--hr)*2)]", row.className)} style={row.style}>
            <HeroFacts />
          </div>
        </div>

        {/* blinq.me's video box: always 16:9; full width up to 90 from 992px,
            three quarters and centred from 768px to 991px, full width below
            768px; corners 3.125, 21px on a phone. */}
        <div
          className={cn("relative mx-auto w-full max-w-[calc(var(--hr)*90)] min-[768px]:max-[991px]:w-3/4", photo.className)}
          style={photo.style}
        >
          <div className="aspect-video overflow-hidden rounded-[21px] bg-surface-2 min-[480px]:rounded-[calc(var(--hr)*3.125)] dark:bg-muted">
            {HERO_VIDEO ? (
              <video
                ref={mediaRef}
                onLoadedData={onMediaLoad}
                src={HERO_VIDEO}
                poster={heroImage}
                autoPlay
                muted
                loop
                playsInline
                className="size-full object-cover object-[center_45%]"
              />
            ) : (
              <img
                ref={mediaRef}
                onLoad={onMediaLoad}
                src={heroImage}
                alt="Malaysian professionals connecting over a business conversation in Kuala Lumpur"
                className="size-full object-cover object-[center_45%]"
              />
            )}
          </div>
          <ProfileBubble />
          {/* Between 1024 and 1199px, where the hero is centred, the Live
              activity panel floats over the photo's top-right corner instead,
              like Blinq's cards over its video. It replaced the "Just
              claimed" and "Introduction accepted" cards, which showed the
              same kind of event. */}
          <div
            className={cn(
              BUBBLE,
              "top-12 -right-9 hidden w-[350px] p-4 [animation-delay:-2.3s]",
              split ? "lg:max-[1199px]:block" : "lg:block",
            )}
          >
            <LiveActivity visible={3} />
          </div>
        </div>
      </div>
    </header>
  );
}

export { Hero };
