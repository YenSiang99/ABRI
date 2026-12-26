import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Search, X } from "lucide-react";

import { Pagination } from "@/components/Pagination";
import { Segmented } from "@/components/app/ActionList";
import { fetchAudit } from "@/lib/api/admin";
import { AUDIT_AREAS, AUDIT_BY, ONE_SIDED, actionText, fieldText, valueText } from "@/lib/auditText";

// What admins, members and ABRI's own rules did, newest first. Read-only on
// purpose: there is nothing here to edit. It opens on admins' changes;
// ?business=<id> is everything done by or to one business.

const PAGE_SIZE = 50;

const dayOf = (iso) =>
  new Date(iso).toLocaleDateString("en-MY", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeOf = (iso) => new Date(iso).toLocaleTimeString("en-MY", { hour: "numeric", minute: "2-digit" });

function BusinessLink({ id, name }) {
  return (
    <Link to={`/app/admin/activity?business=${id}`} className="hover:underline">
      {name}
    </Link>
  );
}

function Entry({ entry, businessId }) {
  const subject = entry.businessName ?? entry.accountEmail;
  const changes = Object.entries(entry.changes ?? {});
  return (
    <li className="grid gap-x-6 gap-y-1 px-5 py-4 sm:grid-cols-[5.5rem_1fr]">
      <span className="pt-0.5 text-xs text-muted-foreground">{timeOf(entry.at)}</span>
      <div className="min-w-0">
        <div className="text-sm text-foreground">
          <span className="font-medium">{actionText(entry.action)}</span>
          {/* On one business's history, only the other business needs saying. */}
          {subject && entry.businessId !== businessId && (
            <>
              {" · "}
              {entry.businessId ? <BusinessLink id={entry.businessId} name={subject} /> : subject}
            </>
          )}
        </div>
        {(entry.about || entry.otherBusinessName) && (
          <p className="mt-0.5 text-[13px] text-foreground">
            {entry.about}
            {entry.otherBusinessName && (
              <span className="text-muted-foreground">
                {entry.about ? ", with " : "With "}
                <BusinessLink id={entry.otherBusinessId} name={entry.otherBusinessName} />
              </span>
            )}
          </p>
        )}
        {changes.length > 0 && (
          <ul className="mt-1.5 space-y-0.5 text-[13px]">
            {changes.map(([field, [before, after]]) => (
              <li key={field} className="flex flex-wrap items-center gap-x-1.5 text-foreground">
                <span className="text-muted-foreground">{fieldText(field)}</span>
                {ONE_SIDED.has(field) ? (
                  <span className="break-all">{valueText(field, after ?? before)}</span>
                ) : (
                  <>
                    <span className="break-all text-muted-foreground line-through">{valueText(field, before)}</span>
                    <ArrowRight className="h-3 w-3 text-muted-foreground" aria-label="to" />
                    <span className="break-all">{valueText(field, after)}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {entry.reason && <p className="mt-1.5 text-[13px] text-foreground">&ldquo;{entry.reason}&rdquo;</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          {entry.actorType === "system" ? "Automatic" : entry.actorName}
          {entry.accountEmail && entry.businessName && ` · ${entry.accountEmail}`}
        </p>
      </div>
    </li>
  );
}

function AdminActivity() {
  const [params, setParams] = useSearchParams();
  const businessId = params.get("business") ?? "";
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [area, setArea] = useState("");
  // Null until picked: admins, or everyone on one business's history.
  const [pickedBy, setPickedBy] = useState(null);
  const by = pickedBy ?? (businessId ? "" : "admin");
  // The page belongs to the filters it was turned under, so changing any of
  // them starts again at 1.
  const filterKey = [businessId, applied, area, by].join("|");
  const [paging, setPaging] = useState({ key: "", page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setApplied(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let live = true;
    fetchAudit({ businessId, q: applied, area, by, page, pageSize: PAGE_SIZE })
      .then((d) => {
        if (!live) return;
        setData(d);
        setError(null);
      })
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [businessId, applied, area, by, page]);

  const days = [];
  for (const entry of data?.entries ?? []) {
    const day = dayOf(entry.at);
    if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
    days.at(-1).entries.push(entry);
  }
  const mine = businessId && data?.entries.find((e) => [e.businessId, e.otherBusinessId].includes(businessId));
  const businessName = mine && (mine.businessId === businessId ? mine.businessName : mine.otherBusinessName);

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Admin</div>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">Activity</h1>
      <p className="mt-2 max-w-xl text-sm text-muted-foreground">
        Who did what, and why. Entries can&rsquo;t be edited, and are kept for 7 years (2 for day-to-day dealings
        between members).
      </p>

      <Segmented className="mt-6" value={by} onChange={setPickedBy} options={AUDIT_BY} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Business, person, job or reason"
            className="h-9 w-full rounded-lg border border-input bg-transparent pr-3 pl-9 text-sm outline-none focus-visible:border-ring"
          />
        </div>
        <select
          aria-label="Kind of action"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring"
        >
          <option value="">Everything</option>
          {AUDIT_AREAS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
        {businessId && (
          <button
            type="button"
            onClick={() => setParams({})}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-secondary px-3 text-sm text-foreground hover:bg-muted"
          >
            {businessName || "One business"} <X className="size-3.5" aria-label="Show every business" />
          </button>
        )}
      </div>

      {error && <p className="mt-8 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {!data && !error && <p className="mt-8 text-sm text-muted-foreground">Loading…</p>}
      {data?.total === 0 && (
        <p className="mt-8 text-sm text-muted-foreground">
          {applied || area || businessId ? "Nothing matches." : "Nothing yet."}
        </p>
      )}

      {days.map(({ day, entries }) => (
        <section key={day} className="mt-8">
          <h2 className="text-sm font-medium text-muted-foreground">{day}</h2>
          <ul className="mt-2 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {entries.map((entry) => (
              <Entry key={entry.id} entry={entry} businessId={businessId} />
            ))}
          </ul>
        </section>
      ))}

      {data && data.total > PAGE_SIZE && (
        <div className="mt-8">
          <Pagination
            page={page}
            totalPages={Math.ceil(data.total / PAGE_SIZE)}
            onChange={(next) => setPaging({ key: filterKey, page: next })}
          />
        </div>
      )}
    </div>
  );
}

export { AdminActivity };
