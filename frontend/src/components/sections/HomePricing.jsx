import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";

import ribbon from "@/assets/home/light/ribbon.png";
import {
  MEMBERSHIP_TIER_ORDER,
  membershipTierLabel,
  membershipTierPitch,
  membershipTierPrice,
  membershipTierPriceNote,
  membershipTierUpgrades,
} from "@/lib/membershipTiers";
import { cn } from "@/lib/utils";

// Pricing from "ABRI Website – Light BG" (Dec 2026). Four cumulative cards
// (each lists only what it adds over the one before; the reasoning is in
// MembershipTierComparison.jsx), Plus featured in black with a warm glow. On
// a phone they become a sideways row, the current card in the middle, with
// arrows under it. The plans, prices and features come from
// lib/membershipTiers.js, as everywhere else.

const FEATURED = "plus";

const CTA = {
  free: { label: "Create free account", to: "/register" },
  plus: { label: "Claim your business", to: "/register" },
  pro: { label: "Explore Pro", to: "/register" },
  enterprise: { label: "Talk to us", to: "/contact" },
};

function TierCard({ tier }) {
  const featured = tier === FEATURED;
  const below = MEMBERSHIP_TIER_ORDER[MEMBERSHIP_TIER_ORDER.indexOf(tier) - 1];
  return (
    <div
      data-tier
      data-featured={featured || undefined}
      className={cn(
        "relative flex w-[72vw] max-w-[360px] flex-none snap-center flex-col rounded-[6px] px-6 pt-12 pb-10 text-center lg:w-auto lg:max-w-none",
        featured
          ? "bg-black bg-[radial-gradient(120%_70%_at_90%_100%,rgba(166,112,46,0.85),transparent_70%)] text-white shadow-[0_24px_60px_-24px_rgba(20,20,19,0.6)]"
          : "border border-grey-200 bg-[#f9f8f6] text-ink dark:border-border dark:bg-card dark:text-foreground",
      )}
    >
      {featured && (
        <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded-[4px] bg-yellow px-7 py-2 text-[17px] font-bold whitespace-nowrap text-ink">
          Most members
        </span>
      )}
      <h3 className="font-display text-[26px] font-bold">{membershipTierLabel[tier]}</h3>
      <p className={cn("mt-1 min-h-[3rem] text-[17px]", featured ? "text-white/85" : "text-grey-600 dark:text-muted-foreground")}>
        {membershipTierPitch[tier]}
      </p>
      <p className="mt-3 font-display text-[48px] leading-none font-extrabold tracking-[-0.03em] xl:text-[56px]">
        {membershipTierPrice[tier]}
      </p>
      <p className={cn("mt-2 text-[17px]", featured ? "text-white/85" : "text-grey-600 dark:text-muted-foreground")}>
        {membershipTierPriceNote[tier].replace("/ year", "per year")}
      </p>

      <Link
        to={CTA[tier].to}
        className={cn(
          "mx-auto mt-8 inline-flex h-12 w-full max-w-[320px] items-center justify-center gap-2 rounded-full text-[17px] font-semibold sm:h-14 sm:gap-3 sm:text-[19px] transition-all hover:-translate-y-px xl:text-[21px]",
          featured
            ? "bg-yellow font-bold text-ink hover:bg-yellow-hi"
            : "border border-grey-300 bg-white text-ink hover:border-ink dark:border-border dark:bg-background dark:text-foreground dark:hover:border-foreground",
        )}
      >
        {CTA[tier].label}
      </Link>

      <div className="mt-10 text-left">
        <p className="text-[17px] font-bold">{below ? `Everything in ${membershipTierLabel[below]}, plus:` : "What you get:"}</p>
        <ul className="mt-4 grid gap-3.5">
          {membershipTierUpgrades(tier).map((f) => (
            <li key={f.label} className="flex items-start gap-3 text-[17px] leading-[1.6]">
              {/* A plain tick, never the verified mark: on the page where
                  money changes hands, nothing paid for may look like trust. */}
              <Check className={cn("mt-1.5 size-4 flex-none", featured ? "text-white/80" : "text-grey-500")} aria-hidden />
              <span className={featured ? "text-white" : "text-grey-700 dark:text-muted-foreground"}>
                {f.label}
                {f.detail && `: ${f.detail}`}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function HomePricing() {
  const row = useRef(null);
  // On a phone, open with the featured plan in the middle, as the design does.
  useEffect(() => {
    const el = row.current;
    const card = el?.querySelector("[data-featured]");
    if (el && card && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2;
    }
  }, []);
  const step = (dir) => {
    const el = row.current;
    const card = el?.querySelector("[data-tier]");
    if (el && card) el.scrollBy({ left: dir * (card.offsetWidth + 20), behavior: "smooth" });
  };

  return (
    <section id="pricing" className="relative -mt-16 overflow-hidden rounded-t-[36px] bg-white pt-16 pb-28 lg:-mt-24 lg:rounded-t-[64px] lg:pt-28 lg:pb-36 dark:bg-card">
      <img
        src={ribbon}
        alt=""
        aria-hidden
        className="pointer-events-none absolute bottom-[-260px] left-[-140px] hidden w-[720px] max-w-none rotate-[70deg] opacity-40 select-none lg:block"
      />
      <img
        src={ribbon}
        alt=""
        aria-hidden
        className="pointer-events-none absolute right-[-160px] bottom-[-300px] hidden w-[760px] max-w-none -scale-x-100 -rotate-[60deg] opacity-30 select-none lg:block"
      />
      <div className="relative mx-auto w-full max-w-[1760px] px-5 sm:px-6 lg:px-12">
        <div className="mx-auto max-w-[1100px] text-center">
          <h2 className="font-display text-[38px] leading-[1.1] font-extrabold tracking-[-0.03em] text-ink sm:text-[52px] lg:text-[72px] dark:text-foreground">
            Free to list.
            <br />
            Pay when you want more.
          </h2>
          <p className="mt-4 text-[18px] leading-snug text-grey-600 lg:text-[26px] dark:text-muted-foreground">
            Every business can claim its listing for free. Paid plans are billed yearly, in ringgit.
          </p>
        </div>

        <div
          ref={row}
          className="no-scrollbar -mx-5 mt-14 flex snap-x snap-mandatory gap-5 overflow-x-auto px-[14vw] pt-5 pb-2 sm:-mx-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-3 lg:overflow-visible lg:px-0 xl:gap-4"
        >
          {MEMBERSHIP_TIER_ORDER.map((tier) => (
            <TierCard key={tier} tier={tier} />
          ))}
        </div>

        <div className="mt-6 flex justify-center gap-5 lg:hidden">
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous plan"
            className="grid size-12 place-items-center rounded-full bg-white text-ink shadow-[0_6px_18px_rgba(20,20,19,0.14)] dark:bg-background dark:text-foreground"
          >
            <ChevronLeft className="size-6" />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next plan"
            className="grid size-12 place-items-center rounded-full bg-yellow text-ink shadow-[0_6px_18px_rgba(20,20,19,0.14)]"
          >
            <ChevronRight className="size-6" />
          </button>
        </div>
      </div>
    </section>
  );
}

export { HomePricing };
