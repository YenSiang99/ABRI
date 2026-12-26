import { Link } from "react-router-dom";

import { BusinessLogo } from "@/components/business/BusinessLogo";
import { cn } from "@/lib/utils";

// The app's one list pattern for "something involving another business":
// their logo, one sentence saying what happened, one line of context, and the
// buttons to answer it on the same row. Inbox, Network and Opportunities all
// use it, so a member learns the shape once.
//
// Rows sit inside one bordered panel with dividers rather than as separate
// cards: a list of requests should read as a list, and a stack of cards each
// with their own border and shadow made every page look like a dashboard.

function ActionList({ children, className }) {
  return (
    <ul className={cn("divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card", className)}>
      {children}
    </ul>
  );
}

function initials(name = "") {
  return (
    name
      .replace(/\b(sdn|bhd|berhad|plt|enterprise)\b\.?/gi, "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0))
      .join("")
      .toUpperCase() || "?"
  );
}

function ActionRow({ business, title, detail, quote, actions, meta, className }) {
  const profile = business?.id ? `/app/business/${encodeURIComponent(business.id)}` : null;
  const logo = (
    <BusinessLogo
      business={business}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-sm font-semibold text-foreground"
    >
      {initials(business?.name)}
    </BusinessLogo>
  );

  return (
    <li className={cn("flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center", className)}>
      <div className="flex min-w-0 flex-1 items-start gap-4">
        {profile ? (
          <Link to={profile} className="shrink-0" aria-label={business.name}>
            {logo}
          </Link>
        ) : (
          logo
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[15px] leading-snug text-foreground">{title}</div>
          {detail && <div className="mt-0.5 truncate text-sm text-muted-foreground">{detail}</div>}
          {quote && (
            <p className="mt-2 line-clamp-2 border-l-2 border-accent pl-3 text-sm text-foreground/80">
              &ldquo;{quote}&rdquo;
            </p>
          )}
          {meta && <div className="mt-1 text-xs text-muted-foreground">{meta}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2 pl-15 sm:pl-0">{actions}</div>}
    </li>
  );
}

// A business name inside a row's sentence, linking to their profile.
function BusinessName({ business }) {
  if (!business) return null;
  if (!business.id) return <span className="font-semibold text-foreground">{business.name}</span>;
  return (
    <Link
      to={`/app/business/${encodeURIComponent(business.id)}`}
      className="font-semibold text-foreground hover:underline"
    >
      {business.name}
    </Link>
  );
}

// Two or three views of one list ("Needs you" / "Waiting on others"). A
// segmented control rather than underlined tabs: it reads as a filter on the
// same list, which is what it is.
function Segmented({ value, onChange, options, className }) {
  return (
    <div role="tablist" className={cn("inline-flex rounded-xl border border-border bg-secondary/60 p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
            {o.count > 0 && (
              <span
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-5",
                  active ? "bg-accent text-accent-foreground" : "bg-border text-foreground",
                )}
              >
                {o.count > 99 ? "99+" : o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export { ActionList, ActionRow, BusinessName, Segmented };
