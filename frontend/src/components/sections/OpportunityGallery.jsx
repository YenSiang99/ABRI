import { Link } from "react-router-dom";
import { ChefHat, CircleCheck, MonitorSmartphone, PenLine, Scale, Truck } from "lucide-react";

import { WIDE } from "@/components/sections/marketing";
import { cn } from "@/lib/utils";

// Opportunity hub (chosen by the partners, 13 Dec 2026, over the single
// sample request in HomeOpportunities.jsx, which is kept): a gallery of example requests laid
// out like a portfolio grid, two large cards over three small ones. With no
// photos yet, each cover is a poster: the request in big type on its
// industry's colour, with one oversized icon. When photos come, they go in
// the cover slot and nothing else changes.
//
// The businesses are made up ("Contoh", "Sampel": example, sample), as in
// the rest of the page, and the section is labelled "Example requests".

const ITEMS = [
  {
    need: "A corporate lawyer",
    business: "Contoh Trading Sdn Bhd",
    industry: "Legal · Kuala Lumpur",
    line: "A shareholder agreement drafted and reviewed before a new partner signs.",
    replies: 3,
    due: "Within 2 weeks",
    icon: Scale,
    cover: "bg-[linear-gradient(150deg,#9a6bff_0%,#7e34ed_55%,#5b2fc0_100%)] text-white",
  },
  {
    need: "Cold-chain trucking",
    business: "Sampel Frozen Foods",
    industry: "Logistics · Johor Bahru",
    line: "Weekly chilled runs from Johor Bahru to the Klang Valley.",
    replies: 5,
    due: "Ongoing",
    icon: Truck,
    cover: "bg-[linear-gradient(150deg,#ffb15c_0%,#ff8a3d_50%,#ff6a3d_100%)] text-ink",
  },
  {
    need: "A halal caterer",
    business: "Contoh Events",
    industry: "Food & beverage · Penang",
    line: "Lunch for 200 guests at a product launch in March.",
    replies: 4,
    due: "By March",
    icon: ChefHat,
    cover: "bg-[#ffd000] text-ink",
  },
  {
    need: "A Bahasa copywriter",
    business: "Sampel Skincare",
    industry: "Marketing · Petaling Jaya",
    line: "Product pages and social posts for a new range.",
    replies: 2,
    due: "This month",
    icon: PenLine,
    cover: "bg-[linear-gradient(150deg,#ff4f9a_0%,#f60063_55%,#bf0167_100%)] text-white",
  },
  {
    need: "A POS system set up",
    business: "Contoh Kopitiam",
    industry: "Technology · Ipoh",
    line: "Ordering and payments for two outlets, with staff training.",
    replies: 6,
    due: "Within a month",
    icon: MonitorSmartphone,
    cover: "bg-[#141413] text-white",
  },
];

function Card({ item, index, large }) {
  const Icon = item.icon;
  return (
    <Link
      to="/register"
      className={cn(
        "group block rounded-[26px] bg-white p-2.5 ring-1 ring-black/[0.06] transition-shadow hover:shadow-[0_24px_50px_-28px_rgba(20,20,19,0.35)] dark:bg-card dark:ring-border",
        // Phones show the first three; the rest come in from sm.
        index >= 3 && "hidden sm:block",
      )}
    >
      <div
        className={cn(
          "relative isolate overflow-hidden rounded-[20px] p-6 sm:p-7",
          large ? "aspect-[16/10]" : "aspect-[4/3]",
          item.cover,
        )}
      >
        <Icon
          className={cn(
            "absolute -z-10 opacity-[0.16] transition-transform duration-500 group-hover:scale-105 group-hover:-rotate-3",
            large ? "-right-[6%] -bottom-[14%] size-[62%]" : "-right-[8%] -bottom-[16%] size-[72%]",
          )}
          strokeWidth={1.4}
          aria-hidden
        />
        <span className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-white/90 text-[13px] font-semibold text-ink">
          {String(index + 1).padStart(2, "0")}
        </span>

        <p className="text-[13px] font-bold tracking-[0.14em] uppercase opacity-75">Need</p>
        <p
          className={cn(
            "mt-2 max-w-[85%] font-display font-extrabold tracking-[-0.03em] uppercase",
            large ? "text-[clamp(34px,4.2vw,60px)]" : "text-[clamp(28px,2.6vw,38px)]",
          )}
          style={{ lineHeight: 0.95 }}
        >
          {item.need}
        </p>

        <div className="absolute right-5 bottom-5 left-5 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[13px] font-semibold text-ink">
            <CircleCheck className="size-4 text-verified" aria-hidden />
            {item.replies} verified replies
          </span>
          <span className="rounded-full bg-black/15 px-3.5 py-1.5 text-[13px] font-semibold backdrop-blur-sm">
            {item.due}
          </span>
        </div>
      </div>

      <div className="px-3 pt-4 pb-3">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="truncate font-display text-[20px] font-bold tracking-[-0.01em] text-ink sm:text-[22px] dark:text-foreground">
            {item.business}
          </h3>
          <span className="flex-none text-[13px] text-grey-600 dark:text-muted-foreground">{item.industry}</span>
        </div>
        <p className="mt-1 text-[15px] leading-snug text-grey-600 dark:text-muted-foreground">{item.line}</p>
      </div>
    </Link>
  );
}

function OpportunityGallery() {
  return (
    <section
      id="opportunities"
      className="relative -mt-16 rounded-t-[36px] bg-[#f4f4f6] pt-16 pb-28 lg:-mt-24 lg:rounded-t-[64px] lg:pt-24 lg:pb-40 dark:bg-background"
    >
      <div className={WIDE}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <span className="inline-block rounded-full bg-[#ece3fd] px-3.5 py-1 text-[14px] font-medium text-[#5b2fc0] dark:bg-muted dark:text-foreground">
              Example requests
            </span>
            <h2 className="mt-4 font-display text-[44px] leading-[1.05] font-bold tracking-[-0.03em] text-ink lg:text-[72px] dark:text-foreground">
              Opportunity hub
            </h2>
            <p className="mt-3 max-w-[560px] text-[18px] leading-[1.5] text-grey-600 lg:text-[22px] dark:text-muted-foreground">
              Businesses post what they need. Verified members reply, and you see how each one was verified.
            </p>
          </div>
          <Link
            to="/register"
            className="inline-flex h-12 items-center rounded-full bg-yellow px-8 text-[17px] font-bold text-ink transition-colors hover:bg-yellow-hi"
          >
            Explore opportunities
          </Link>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:mt-14 lg:gap-6">
          {ITEMS.slice(0, 2).map((item, i) => (
            <Card key={item.need} item={item} index={i} large />
          ))}
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:mt-6 lg:grid-cols-3 lg:gap-6">
          {ITEMS.slice(2).map((item, i) => (
            <Card key={item.need} item={item} index={i + 2} />
          ))}
        </div>
      </div>
    </section>
  );
}

export { OpportunityGallery };
