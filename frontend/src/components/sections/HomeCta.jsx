import { Link } from "react-router-dom";

import worldMap from "@/assets/home/world-map.png";
import fluid from "@/assets/home/light/cta-fluid.jpg";
import { WIDE } from "@/components/sections/marketing";
import { cn } from "@/lib/utils";

// The closing call to action from "ABRI Website – Light BG" (Dec 2026): the
// design's purple and pink fluid band (its own artwork, from the PDF), white
// heading, and a gold card with a black button.
function HomeCta() {
  return (
    <section
      id="claim"
      className="relative z-10 overflow-hidden rounded-b-[36px] bg-[#290e65] pt-16 pb-16 lg:rounded-b-[64px] lg:pt-24 lg:pb-24"
    >
      <img
        src={fluid}
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full object-cover select-none"
      />
      <div className={cn(WIDE, "relative text-center")}>
        <h2 className="font-display text-[36px] leading-[1.1] font-extrabold tracking-[-0.03em] text-white lg:text-[64px]">
          {/* v11's heading (19 Dec 2026): "Your business may already be here"
              now heads the steps section above (JoinSteps.jsx). */}
          Make your next connection count
        </h2>
        <div className="relative mx-auto mt-9 max-w-[1400px] overflow-hidden rounded-[24px] bg-[#ffd33d] px-6 py-10 lg:mt-12 lg:rounded-[32px] lg:py-14">
          <img
            src={worldMap}
            alt=""
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-[6%] hidden w-[440px] max-w-none -translate-y-1/2 opacity-30 mix-blend-multiply lg:block"
          />
          <div className="relative">
            <p className="font-display text-[26px] leading-tight font-bold tracking-[-0.02em] text-ink lg:text-[40px]">
              Search for it, claim it, and confirm your email.
            </p>
            <p className="mt-2 text-[16px] text-ink/85 lg:text-[20px]">
              Claiming is free. You can add documents for the ABRI Verified badge later.
            </p>
            <Link
              to="/register"
              className="mt-6 inline-flex h-12 min-w-[240px] items-center justify-center rounded-full bg-black px-8 text-[17px] font-bold text-white transition-all hover:-translate-y-px hover:bg-ink lg:h-14 lg:min-w-[320px] lg:text-[22px]"
            >
              Claim your business
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export { HomeCta };
