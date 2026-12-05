import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BadgeCheck } from "lucide-react";

import { BTN_OUTLINE, BTN_PRIMARY, CONTAINER, H2, SAMPLE_TAG } from "@/components/sections/marketing";
import { cn } from "@/lib/utils";

// The Opportunity Hub as the requests board looked in the app (26d3667, Sep
// 2026, shelved in 0073580): a LinkedIn-Jobs split, the list on the left and
// the selected one on the right. Simplified for the landing page: no tabs,
// filters or offer threads, just the list and one opportunity read in full.
//
// Illustrative, not live data: there is no opportunities board in the app
// right now. The list and the detail both say "Sample". The businesses are
// made up, named to sound like real Malaysian firms without being any one.
const OPPORTUNITIES = [
  {
    title: "Corporate lawyer for a shareholder agreement",
    business: "Harbourline Trading Sdn Bhd",
    category: "Legal",
    location: "Kuala Lumpur",
    posted: "2d ago",
    offers: 3,
    tags: ["Corporate law", "Shareholder agreements", "One-off project"],
    detail: "Two founders bringing in a third. Need the agreement drafted and reviewed within two weeks.",
  },
  {
    title: "Logistics partner for weekly deliveries",
    business: "Greenleaf Foods Enterprise",
    category: "Logistics",
    location: "Petaling Jaya",
    posted: "4d ago",
    offers: 5,
    tags: ["Chilled transport", "Klang Valley", "Ongoing"],
    detail: "Weekly runs to 12 cafés around the Klang Valley, starting next month.",
  },
  {
    title: "Bookkeeper familiar with e-invoicing",
    business: "Studio Arka Design",
    category: "Accounting",
    location: "Shah Alam",
    posted: "1w ago",
    offers: 2,
    tags: ["Bookkeeping", "e-Invoicing", "Ongoing"],
    detail: "A small studio getting ready for e-invoicing. A few hours a month.",
  },
  {
    title: "Packaging supplier for a new product line",
    business: "Lumina Beauty Sdn Bhd",
    category: "Manufacturing",
    location: "Johor Bahru",
    posted: "1w ago",
    offers: 4,
    tags: ["Packaging", "Small batches", "One-off project"],
    detail: "Boxes and labels for 2,000 units, with a sample run first.",
  },
];

function Initial({ name, className }) {
  return (
    <div
      className={cn(
        "grid size-11 flex-none place-items-center rounded-xl bg-ink font-display text-lg font-bold text-yellow dark:bg-foreground dark:text-background",
        className,
      )}
      aria-hidden
    >
      {name.charAt(0)}
    </div>
  );
}

function Verified() {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-grey-500 dark:text-muted-foreground">
      <BadgeCheck className="size-3.5 text-yellow-ink dark:text-yellow" aria-hidden />
      ABRI Verified
    </span>
  );
}

// One row of the list, as a LinkedIn job result: who, what, where, when.
function Row({ opportunity, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex w-full gap-3 border-b border-l-[3px] border-b-grey-200 px-4 py-4 text-left transition-colors last:border-b-0 dark:border-b-border",
        selected
          ? "border-l-yellow bg-yellow-soft/60 dark:bg-yellow/10"
          : "border-l-transparent hover:bg-black/[0.03] dark:hover:bg-white/[0.03]",
      )}
    >
      <Initial name={opportunity.business} />
      <div className="min-w-0 flex-1">
        <p className="font-display text-[15px] leading-snug font-semibold text-ink dark:text-foreground">
          {opportunity.title}
        </p>
        <p className="mt-0.5 truncate text-[13px] text-grey-600 dark:text-muted-foreground">{opportunity.business}</p>
        <p className="mt-0.5 text-[13px] text-grey-500 dark:text-muted-foreground">
          {opportunity.location} · {opportunity.posted}
        </p>
      </div>
    </button>
  );
}

// The selected opportunity, read in full: the company line on top, as a
// LinkedIn job does, then the ask, its tags and the one button.
function Detail({ opportunity }) {
  return (
    <div className="flex h-full flex-col rounded-[20px] border border-grey-200 bg-white p-6 sm:p-8 dark:border-border dark:bg-card">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Initial name={opportunity.business} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink dark:text-foreground">{opportunity.business}</p>
            <Verified />
          </div>
        </div>
        <span className={SAMPLE_TAG}>Sample</span>
      </div>

      <h3 className="mt-6 font-display text-[24px] leading-[1.25] font-bold tracking-[-0.02em] text-ink sm:text-[28px] dark:text-foreground">
        {opportunity.title}
      </h3>
      <p className="mt-2 text-sm text-grey-600 dark:text-muted-foreground">
        {opportunity.location} · {opportunity.posted} · {opportunity.offers} offers
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {[opportunity.category, ...opportunity.tags].map((tag, i) => (
          <span
            key={tag}
            className={cn(
              "rounded-full px-3 py-1 text-[13px] font-medium",
              i === 0
                ? "bg-yellow text-ink"
                : "border border-grey-200 text-grey-700 dark:border-border dark:text-muted-foreground",
            )}
          >
            {tag}
          </span>
        ))}
      </div>

      <p className="mt-6 border-t border-grey-200 pt-6 text-[15px] leading-relaxed text-grey-700 dark:border-border dark:text-foreground/80">
        {opportunity.detail}
      </p>

      <div className="mt-auto flex flex-wrap gap-3 pt-8">
        <Link to="/register" className={BTN_PRIMARY}>
          Make an offer
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

function OpportunityHub() {
  const [selected, setSelected] = useState(0);
  return (
    <section id="opportunities" className={cn(CONTAINER, "pt-16 pb-14 md:pt-[120px] md:pb-24")}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <h2 className={H2}>Opportunity Hub</h2>
        <Link to="/register" className={BTN_OUTLINE}>
          Explore opportunities
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-stretch">
        <div className="overflow-hidden rounded-[20px] border border-grey-200 bg-white dark:border-border dark:bg-card">
          <div className="border-b border-grey-200 px-4 py-3 text-xs font-semibold tracking-wider text-grey-500 uppercase dark:border-border dark:text-muted-foreground">
            {OPPORTUNITIES.length} sample opportunities
          </div>
          {OPPORTUNITIES.map((o, i) => (
            <Row key={o.title} opportunity={o} selected={i === selected} onSelect={() => setSelected(i)} />
          ))}
        </div>
        <Detail opportunity={OPPORTUNITIES[selected]} />
      </div>
    </section>
  );
}

export { OpportunityHub };
