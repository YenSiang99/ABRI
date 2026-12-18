import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CircleCheck, Search } from "lucide-react";

import handshake from "@/assets/home/light/handshake.jpg";
import { LiveMapCard } from "@/components/sections/LiveMapCard";
import { cn } from "@/lib/utils";
import { V11_WRAP } from "@/components/sections/marketing";

// The top of the homepage. Since 19 Dec 2026 it follows the "Homepage v11"
// design's LAYOUT (~/Downloads/Homepage v11): its widths, gaps, text sizes
// and spacing, with our own fonts and colours (the owner: "copy its text
// spacing and size, but keep our typography"). Two panels, as v11 has them:
//  1. the hero: a warm-white sheet with rounded top corners over the black,
//     headline, line and search on the left and the Live card on the right
//     (under them on narrower screens, phones included);
//  2. the photo, on a white panel that overlaps the hero's foot and has
//     rounded bottom corners.
//
// Tighter than v11 top and bottom (owner, 19 Dec 2026): the top of the photo
// (a brand video later) must show above the fold on a laptop, like
// blinq.com, so people see there is more and scroll. The headline also
// shrinks on short screens (9.5vh) for the same reason.
//
// From v11 too: the headline "Is your business ___?" with its last word
// rotating in gold, and the line "Claim your spot…". The purple ribbon was
// removed (the owner: it looked tacky; HeroWave.jsx keeps the code). The
// "Malaysia's verified business network" pill is ours and stays: the owner
// calls it important.

function HeroSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const q = query.trim();
        navigate(q ? `/directory?q=${encodeURIComponent(q)}` : "/directory");
      }}
      className="mt-8 flex max-w-[540px] items-center gap-2 rounded-full border-[1.5px] border-yellow bg-white py-1.5 pr-1.5 pl-[18px] shadow-[0_14px_36px_rgb(19_16_14/0.08)] transition-shadow focus-within:shadow-[0_0_0_4px_rgb(251_202_6/0.28),0_14px_36px_rgb(19_16_14/0.08)] max-[720px]:pl-[18px] dark:bg-card"
    >
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <Search className="size-5 flex-none text-grey-500 max-[720px]:hidden" aria-hidden />
        <span className="sr-only">Search businesses</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Company or industry"
          autoComplete="off"
          className="h-11 w-full min-w-0 border-0 bg-transparent text-[16px] font-medium text-ink outline-none placeholder:text-grey-500 max-[720px]:text-[15px] dark:text-foreground"
        />
      </label>
      <button
        type="submit"
        className="inline-flex h-11 flex-none items-center rounded-full bg-yellow px-6 text-[15px] font-bold text-ink transition-colors hover:bg-yellow-hi max-[720px]:px-[18px]"
      >
        Search
      </button>
    </form>
  );
}

const WORDS = ["trusted?", "verified?", "endorsed?", "recognised?", "credible?", "visible?"];

// The headline's last word, changing every 2.5 s while it is on screen.
// Still under reduced motion. Screen readers get one fixed sentence.
function RotatingWord() {
  const [index, setIndex] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let onScreen = true;
    const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting), { threshold: 0.15 });
    io.observe(ref.current);
    const timer = setInterval(() => {
      if (onScreen && !document.hidden) setIndex((i) => (i + 1) % WORDS.length);
    }, 2500);
    return () => {
      clearInterval(timer);
      io.disconnect();
    };
  }, []);
  const prev = (index + WORDS.length - 1) % WORDS.length;
  return (
    <span ref={ref} className="rot">
      {WORDS.map((w, i) => (
        <span key={w} className={i === index ? "is-on" : i === prev ? "is-out" : undefined}>
          {w}
        </span>
      ))}
    </span>
  );
}

function HomeHero() {
  return (
    <>
      <section className="v11 relative overflow-hidden rounded-t-[28px] bg-gradient-to-b from-[#fdfcfb] to-[#f9f5f2] pt-8 pb-[88px] min-[721px]:rounded-t-[48px] min-[721px]:pb-24 dark:from-background dark:to-background">
        <div className={cn(V11_WRAP, "grid items-center gap-12 min-[1101px]:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] min-[1101px]:gap-14")}>
          <div className="min-w-0">
            <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-grey-300 bg-white/70 py-1.5 pr-4 pl-3 text-[14px] font-medium text-ink min-[480px]:text-[15px] dark:border-border dark:bg-transparent dark:text-foreground">
              <CircleCheck className="size-[18px] flex-none text-verified" aria-hidden />
              Malaysia&rsquo;s verified business network
            </p>

            <h1 className="font-display text-[clamp(38px,11.4vw,56px)] leading-[0.96] font-extrabold tracking-[-0.03em] text-balance text-ink uppercase min-[721px]:text-[clamp(46px,9vw,84px)] min-[1101px]:text-[clamp(46px,min(6vw,9.5vh),84px)] dark:text-foreground">
              <span className="sr-only">Is your business trusted?</span>
              <span aria-hidden>
                Is your business{" "}
                <span className="text-[#f2a900]">
                  <RotatingWord />
                </span>
              </span>
            </h1>

            <p className="mt-6 max-w-[44ch] text-[17px] leading-[1.6] text-grey-700 min-[721px]:text-[19px] min-[1101px]:max-w-[34ch] dark:text-muted-foreground">
              Claim your spot in the network and let your reputation speak for you.
            </p>
            <HeroSearch />
          </div>

          <div className="w-full max-w-[620px]">
            <LiveMapCard />
          </div>
        </div>
      </section>

      {/* The photo, on its own white panel over the hero's foot. */}
      <section
        aria-label="ABRI members meeting"
        className="relative z-10 -mt-20 rounded-b-[28px] bg-white pt-8 pb-12 min-[721px]:-mt-24 min-[721px]:rounded-b-[48px] min-[721px]:pt-10 min-[721px]:pb-[72px] dark:bg-card"
      >
        <div className={V11_WRAP}>
          <img
            src={handshake}
            alt="Two business owners shaking hands in a lounge overlooking Kuala Lumpur"
            className="aspect-[4/3] w-full rounded-[20px] object-cover object-[center_40%] shadow-[0_30px_70px_rgb(19_16_14/0.14)] min-[721px]:aspect-[16/8.2] min-[721px]:rounded-[28px]"
          />
        </div>
      </section>
    </>
  );
}

export { HomeHero };
