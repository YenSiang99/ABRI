import { Link } from "react-router-dom";
import { CircleCheck } from "lucide-react";

import ribbon from "@/assets/home/light/ribbon.png";
import { WIDE } from "@/components/sections/marketing";
import { cn } from "@/lib/utils";

// "Opportunity hub" from "ABRI Website – Light BG" (Dec 2026): the pitch on
// the left, one sample request and its replies on the right, on the design's
// lavender ground with a glass ribbon at either bottom corner. Green is only
// ever ABRI Verified, always with the check and how they were verified.
// The businesses are made up ("contoh" and "sampel": example, sample).

const RESPONSES = [
  { initials: "CL", name: "Contoh Legal & Associates", method: "Documents", when: "2h ago", tone: "bg-[#ffde59]" },
  { initials: "SL", name: "Sampel Law Chambers", method: "Peer vouch", when: "Yesterday", tone: "bg-[#ffb299]" },
];

function Verified({ method }) {
  return (
    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-verified sm:text-[13px]">
      <CircleCheck className="size-3.5" aria-hidden />
      ABRI Verified · {method}
    </span>
  );
}

function Avatar({ children, className }) {
  return (
    <span
      className={cn("grid size-10 flex-none place-items-center rounded-lg text-[13px] font-bold text-ink sm:size-11", className)}
      aria-hidden
    >
      {children}
    </span>
  );
}

function SampleOpportunity() {
  return (
    <div className="rounded-[28px] bg-white p-5 shadow-[0_24px_60px_-28px_rgba(20,20,19,0.25)] sm:p-8 dark:bg-card">
      <span className="rounded-md bg-surface-2 px-2.5 py-1 text-[13px] text-grey-700 dark:bg-muted dark:text-muted-foreground">
        Legal
      </span>
      <h3 className="mt-4 font-display text-[20px] leading-snug font-bold tracking-[-0.01em] text-ink sm:text-[26px] dark:text-foreground">
        Corporate lawyer for a shareholder agreement
      </h3>
      <p className="mt-1.5 text-[15px] leading-relaxed text-grey-600 sm:text-[17px] dark:text-muted-foreground">
        We are bringing in a new partner and need an agreement drafted and reviewed before signing.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {["Kuala Lumpur", "Within 2 weeks", "Legal services"].map((tag) => (
          <span key={tag} className="rounded-full bg-[#f4eefc] px-3.5 py-1.5 text-[13px] font-semibold text-ink sm:text-[14px] dark:bg-muted dark:text-foreground">
            {tag}
          </span>
        ))}
      </div>

      <div className="mt-5 flex items-center gap-3 border-t border-grey-200 pt-5 dark:border-border">
        <Avatar className="bg-[#2e1a47] text-white">CT</Avatar>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-ink sm:text-[15px] dark:text-foreground">Contoh Trading Sdn Bhd</p>
          <Verified method="Documents" />
        </div>
      </div>

      <div className="mt-5 rounded-2xl bg-surface-2 px-4 pt-3 pb-1 sm:px-6 dark:bg-muted">
        <div className="flex justify-between border-b border-grey-200 pb-2.5 text-[13px] font-semibold text-grey-600 sm:text-[14px] dark:border-border dark:text-muted-foreground">
          <span>Responses</span>
          <span>{RESPONSES.length}</span>
        </div>
        <ul>
          {RESPONSES.map((r) => (
            <li key={r.name} className="flex items-center gap-3 border-b border-grey-200 py-3 last:border-0 dark:border-border">
              <Avatar className={r.tone}>{r.initials}</Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold text-ink dark:text-foreground">{r.name}</p>
                <Verified method={r.method} />
              </div>
              <span className="flex-none text-[13px] text-grey-500 dark:text-muted-foreground">{r.when}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Link
          to="/register"
          className="inline-flex h-11 items-center justify-center rounded-full bg-yellow text-[15px] font-bold text-ink transition-colors hover:bg-yellow-hi sm:h-12 sm:text-[17px]"
        >
          Respond
        </Link>
        <Link
          to="/register"
          className="inline-flex h-11 items-center justify-center rounded-full border border-grey-300 text-[14px] font-bold text-ink transition-colors hover:border-ink sm:h-12 sm:text-[17px] dark:border-border dark:text-foreground dark:hover:border-foreground"
        >
          View all opportunities
        </Link>
      </div>
    </div>
  );
}

function HomeOpportunities() {
  return (
    <section
      id="opportunities"
      className="relative -mt-16 rounded-t-[36px] bg-[linear-gradient(165deg,#f5effe_0%,#faf7ff_45%,#f4f9fe_100%)] pt-16 pb-28 lg:-mt-24 lg:rounded-t-[64px] lg:pt-28 lg:pb-40 dark:bg-none dark:bg-background"
    >
      <img
        src={ribbon}
        alt=""
        aria-hidden
        className="pointer-events-none absolute bottom-[-150px] left-[-130px] hidden w-[400px] max-w-none -rotate-[20deg] select-none lg:block"
      />
      <img
        src={ribbon}
        alt=""
        aria-hidden
        className="pointer-events-none absolute right-[-120px] bottom-[-170px] w-[240px] max-w-none -scale-x-100 rotate-[15deg] select-none lg:w-[420px]"
      />
      <div className={cn(WIDE, "relative grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-20")}>
        <div className="text-center lg:text-left">
          <h2 className="font-display text-[44px] leading-[1.05] font-bold tracking-[-0.03em] text-ink lg:text-[72px] dark:text-foreground">
            Opportunity hub
          </h2>
          <p className="mx-auto mt-4 max-w-[560px] text-[18px] leading-[1.5] text-grey-600 lg:mx-0 lg:text-[26px] lg:leading-[1.75] dark:text-muted-foreground">
            Post what your business needs. Verified members reply with how they were verified, so you know who you
            are dealing with before the first call.
          </p>
          <Link
            to="/register"
            className="mt-8 inline-flex h-12 items-center gap-3 rounded-full bg-yellow px-8 text-[17px] font-bold text-ink transition-all hover:-translate-y-px hover:bg-yellow-hi lg:mt-14 lg:h-[50px] lg:text-[19px]"
          >
            Explore opportunities
          </Link>
        </div>
        <SampleOpportunity />
      </div>
    </section>
  );
}

export { HomeOpportunities };
