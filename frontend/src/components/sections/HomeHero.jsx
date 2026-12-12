import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CircleCheck, Search } from "lucide-react";

import handshake from "@/assets/home/light/handshake.jpg";
import { LiveMapCard } from "@/components/sections/LiveMapCard";
import { HeroFacts } from "@/components/sections/HeroFacts";
import { HeroWave } from "@/components/sections/HeroWave";
import { cn } from "@/lib/utils";

// The top of "ABRI Website – Light BG" (Dec 2026), in the landing palette:
//  1. the hero, a cream section square to the black bar,
//     headline and search on the left and the Live card on the right;
//  2. in the same cream section (no separate panel, at the owner's request,
//     12 Dec 2026): the facts row under the hero (HeroFacts: live listings
//     count, Malaysia's MSMEs, checked by our team, free to claim), then the
//     handshake photo. The design's black logo band was dropped.
//
// "YOU CAN TRUST." is solid violet, the ribbon's colour. (A gradient
// clipped to text read as template-made. The big tinted badge box above it
// was rebuilt the same day as a plain one-line pill with the green verified
// check: the message is a requirement, the boxed all-caps styling wasn't.)
//
// Spacing is Blinq's (blinq.me), as the earlier hero had it: one fluid unit,
// --hr, of clamp(11.2px, 7.2px + 0.46vw, 14.4px), about 13.8px on a 1440px
// screen, and from 480px up every margin, gap and type size is a multiple of
// it. Phones below 480px use fixed sizes.
const HR = { "--hr": "clamp(11.2px, calc(7.2px + 0.46vw), 14.4px)" };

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
      className="flex w-full items-center gap-2 rounded-full border-2 border-yellow bg-white p-1.5 pl-4 shadow-[0_12px_40px_rgba(20,20,19,0.06)] sm:pl-5 dark:bg-card"
    >
      <label className="flex min-w-0 flex-1 items-center gap-2.5">
        <Search className="size-[18px] flex-none text-gold-text" aria-hidden />
        <span className="sr-only">Search businesses</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Company or industry"
          autoComplete="off"
          className="h-10 w-full min-w-0 border-0 bg-transparent text-[16px] text-ink outline-none placeholder:text-grey-500 sm:h-11 dark:text-foreground"
        />
      </label>
      <button
        type="submit"
        className="inline-flex h-10 items-center rounded-full bg-yellow px-5 text-[16px] font-bold text-ink transition-all hover:-translate-y-px hover:bg-yellow-hi sm:h-11 sm:px-8 sm:text-[18px]"
      >
        Search
      </button>
    </form>
  );
}

function HomeHero() {
  return (
    <>
      <section
        style={HR}
        className={cn(
          "relative bg-background pb-24 min-[480px]:pb-[calc(var(--hr)*11)]",
        )}
      >
        {/* The top block: headline, search and Live card. The ribbon is kept
            to it and fades out above the facts row, so it never sits behind text. */}
        <div className="relative px-[17px] min-[480px]:px-[calc(var(--hr)*2)] min-[992px]:px-[calc(var(--hr)*8)] pt-[50px] pb-9 min-[480px]:pt-[calc(var(--hr)*5)] min-[480px]:pb-[calc(var(--hr)*3.5)]">
          {/* The hero's glass ribbon, ABRI's own Stripe-like flowing band. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 hidden overflow-hidden [mask-image:linear-gradient(to_bottom,black_calc(100%-90px),transparent)] lg:block"
          >
            {/* Bleeds 60px past the top and right, so the moving folds never
              show an edge. */}
            <div className="absolute -top-[60px] -right-[60px] bottom-0 left-0">
              <HeroWave className="absolute top-0 right-0 h-full w-full" />
            </div>
          </div>

          <div className="relative mx-auto grid w-full max-w-[calc(var(--hr)*104)] items-center gap-7 min-[480px]:gap-[calc(var(--hr)*3)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-x-[calc(var(--hr)*4)]">
            <div className="min-w-0">
              <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-grey-300 bg-white/70 py-1.5 pr-4 pl-3 text-[14px] font-medium text-ink min-[480px]:mb-[calc(var(--hr)*2)] min-[480px]:text-[15px] dark:border-border dark:bg-transparent dark:text-foreground">

                <CircleCheck className="size-[18px] flex-none text-verified" aria-hidden />

                Malaysia&rsquo;s verified business network

              </p>

              <h1 className="font-display text-[clamp(30px,10.6vw,76px)] leading-[0.98] font-extrabold tracking-[-0.035em] whitespace-nowrap text-ink uppercase lg:text-[length:calc(var(--hr)*4.2)] dark:text-foreground">
                <span className="block">Do business</span>
                <span className="block">with people</span>
                <span className="block text-[#7e34ed] dark:text-[#b79cff]">You can trust.</span>
              </h1>

              <p className="mt-7 max-w-[calc(var(--hr)*40)] text-[16px] leading-[1.45] text-grey-600 min-[480px]:mt-[calc(var(--hr)*2)] min-[480px]:text-[length:calc(var(--hr)*1.25)] dark:text-muted-foreground">
                Look up any Malaysian business before you deal with it. See if our team has verified it, and who has vouched for it.
              </p>
              <div className="mt-6 max-w-[calc(var(--hr)*46)] min-[480px]:mt-[calc(var(--hr)*2)]">
                <HeroSearch />
              </div>
            </div>

            <div className="hidden lg:block">
              <LiveMapCard />
            </div>
          </div>

        </div>

        <div className="px-[17px] min-[480px]:px-[calc(var(--hr)*2)] min-[992px]:px-[calc(var(--hr)*8)]">
          <div className="mx-auto w-full max-w-[calc(var(--hr)*104)]">
            <HeroFacts className="mb-7 min-[480px]:mb-[calc(var(--hr)*3)]" />
            <img
              src={handshake}
              alt="Two business owners shaking hands in a lounge overlooking Kuala Lumpur"
              className="aspect-[16/9] w-full rounded-[21px] object-cover min-[480px]:rounded-[calc(var(--hr)*3.125)] lg:aspect-[2.15/1]"
            />
          </div>
        </div>
      </section>
    </>
  );
}

export { HomeHero };
