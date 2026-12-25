import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { PageFrame } from "@/components/app/SectionLayout";

import { useAuth } from "@/context/AuthContext";
import { fetchBusinessPage } from "@/lib/api/businesses";
import { useConnections } from "@/context/ConnectionsContext";
import { SOURCE_DIRECTORY } from "@/lib/connectionSources";
import { CategoryAreaFilters } from "@/components/directory/CategoryAreaFilters";
import { BusinessCard } from "@/components/business/BusinessCard";
import { NoRecordPanel } from "@/components/business/InviteToClaim";
import { NetworkOverlap } from "@/components/business/NetworkOverlap";
import { WatchButton } from "@/components/business/WatchButton";
import { fetchWatches } from "@/lib/api/watches";
import { Pagination } from "@/components/Pagination";
import { MATCH_COPY } from "@/lib/matchCopy";
import { toast } from "@/lib/toast";
import { UNCLAIMED } from "@/lib/verificationLevels";

// The member's ONE search box.
//
// It absorbed /app/check in Sep 2026. That screen matched registration
// numbers and domains, said why a row matched, and had an honest "no record"
// state with an invite; this one browsed by name and category and dead-ended
// on a miss. Two boxes for one person in one session, and nothing to tell
// them which to use — so this one learned the other's tricks and the other
// was deleted. The public /check followed on 27 Sep 2026 and now redirects
// to /directory, whose search matches the same things.
function AppDirectory() {
  const { business } = useAuth();
  const { connectionStateWith, connect } = useConnections();
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState({ category: "", location: "" });
  const [businesses, setBusinesses] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState("loading");
  // Page in the URL (?page=3), so the back button and a refresh keep your
  // place. The filters stay in the page's own state.
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const [pageSize, setPageSize] = useState(24);
  // Which businesses this member watches, so a card can say "Watching".
  // Below Pro the request 402s and the set stays empty — which renders the
  // unwatched state, correctly, because they have none.
  const [watchedIds, setWatchedIds] = useState(new Set());
  const refreshWatches = useCallback(async () => {
    try {
      const rows = await fetchWatches();
      setWatchedIds(new Set(rows.map((w) => w.business.id)));
    } catch {
      setWatchedIds(new Set());
    }
  }, []);
  useEffect(() => {
    refreshWatches();
  }, [refreshWatches]);
  // Which row's Connect button is mid-flight, so it can show progress and
  // refuse a second click.
  const [connectingId, setConnectingId] = useState(null);

  const goToPage = useCallback(
    (n, { replace = false } = {}) => {
      const next = new URLSearchParams(searchParams);
      if (n > 1) next.set("page", String(n));
      else next.delete("page");
      setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams],
  );

  const load = useCallback(
    async (targetPage) => {
      const data = await fetchBusinessPage({
        search: query.trim(),
        category: place.category || undefined,
        location: place.location || undefined,
        page: targetPage,
      });
      // Your own business is never a search result: you can't connect to,
      // follow or endorse yourself. Filtered here because the same route
      // serves logged-out callers, who have no "own business".
      setBusinesses(data.businesses.filter((b) => b.id !== business?.id));
      setPageSize(data.pageSize ?? 24);
      setTotal(data.total ?? data.businesses.length);
    },
    [query, place.category, place.location, business?.id],
  );

  // A new search or filter starts again at page 1. Compared by value so the
  // first render (or arriving on ?page=3) doesn't reset anything.
  const filterKey = JSON.stringify([query.trim(), place.category, place.location]);
  const lastFilterKey = useRef(filterKey);
  const debounceNext = useRef(false);
  useEffect(() => {
    if (lastFilterKey.current === filterKey) return;
    lastFilterKey.current = filterKey;
    debounceNext.current = true;
    if (page !== 1) goToPage(1, { replace: true });
  }, [filterKey, page, goToPage]);

  // Typing waits 300ms before searching; changing page loads at once. The
  // `cancelled` flag stops a slow early response landing after a later one.
  useEffect(() => {
    let cancelled = false;
    const delay = debounceNext.current ? 300 : 0;
    debounceNext.current = false;
    setStatus("loading");
    const timer = setTimeout(
      () => {
        load(page)
          .then(() => !cancelled && setStatus("ready"))
          .catch(() => !cancelled && setStatus("error"));
      },
      delay,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [load, page]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  // Counted from the page size, not the rows shown: your own business is
  // hidden from results, and "1–23" would look like a missing row.
  const to = Math.min(from + pageSize - 1, total);

  function changePage(n) {
    goToPage(n);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function pageHref(n) {
    const next = new URLSearchParams(searchParams);
    if (n > 1) next.set("page", String(n));
    else next.delete("page");
    return `/app/directory${next.size ? `?${next}` : ""}`;
  }

  // Sends a request, or accepts one already addressed to this member — the
  // server settles that inside POST /connections, so there is one handler
  // here rather than two.
  async function handleConnect(target) {
    setConnectingId(target.id);
    const wasIncoming = connectionStateWith(target.id).state === "incoming";
    const result = await connect(target.id, SOURCE_DIRECTORY);
    setConnectingId(null);
    if (!result.ok) {
      if (!result.limited) toast.error(result.error);
      return;
    }
    // Worded from what the server actually did, not from the button that was
    // pressed. A directory connect normally lands "pending", and saying
    // "Connected with X" when the other side hasn't answered is the exact
    // claim the approval step was added to stop — the member walks away
    // believing they have a connection they don't have.
    if (wasIncoming || result.connection?.status === "accepted") {
      toast.success(`You're connected with ${target.name}`);
    } else {
      toast.success(
        `Request sent to ${target.name}. You'll find it in your Inbox under "Waiting on others".`,
      );
    }
  }

  return (
    <PageFrame
      title="Directory"
      width="max-w-7xl"
      description="Search by name or category, or paste an SSM number or website to check a business."
    >
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, category, SSM number, or website"
          className="w-full rounded-lg border border-border bg-background py-2 pr-3 pl-9 text-sm text-foreground outline-none focus:border-ring"
        />
      </div>

      <CategoryAreaFilters
        className="mt-4"
        category={place.category}
        location={place.location}
        onChange={setPlace}
      />

      {status !== "error" && total > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-muted-foreground">
            {totalPages > 1
              ? `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()} businesses`
              : `${total.toLocaleString()} ${total === 1 ? "business" : "businesses"}`}
          </div>
          <Pagination page={page} totalPages={totalPages} getHref={pageHref} onChange={changePage} />
        </div>
      )}

      {status === "error" ? (
        <div className="mt-6 rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          Something went wrong loading the directory. Please try again.
        </div>
      ) : businesses.length > 0 ? (
        <>
          {/* auto-rows-fr makes every ROW the same height, not just every card
              within a row. Grid sizes rows independently by default, so a row
              whose names all fit on one line came out shorter than its
              neighbours and the grid still read as uneven even once the cards
              in each row matched. */}
          <div className="mt-4 grid auto-rows-fr gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {businesses.map((b) => (
              <div key={b.id} className="relative flex h-full flex-col">
                {/* Only when the member actually typed something, and only
                    above the card it explains. On an unfiltered browse every
                    row would carry "matched on name", which is noise. */}
                {b.matchReason && (
                  <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {MATCH_COPY[b.matchReason] ?? MATCH_COPY.name}
                  </p>
                )}
                <BusinessCard
                  business={b}
                  basePath="/app/business"
                  showActions
                  // No business of your own (a pending claimant) means
                  // nothing to connect FROM; the server would refuse it.
                  connectable={Boolean(business) && b.verificationLevel !== UNCLAIMED}
                  connectionState={connectionStateWith(b.id).state}
                  connecting={connectingId === b.id}
                  onConnect={handleConnect}
                  reserveTopRight={Boolean(business)}
                />
                {/* Plus, and silent when there is no overlap. */}
                <NetworkOverlap
                  endorsers={b.endorsersInYourNetwork}
                  basePath="/app/business"
                />
                {/* Pro. STILL A SIBLING OF THE CARD, NOT A CHILD — BusinessCard
                    is a <Link>, and a button inside an anchor both navigates
                    and fires. It used to sit in its own row below the card,
                    which read as a caption rather than a control and put a
                    Pro action further from the card than the card's own
                    buttons. Absolute positioning gets it into the corner
                    while keeping it out of the anchor: the DOM is unchanged,
                    only the paint order is.

                    The card reserves the space with `reserveTopRight`, so a
                    long business name truncates before it reaches this. */}
                {business && (
                  <div className="absolute right-3 top-3 z-10">
                    <WatchButton
                      business={b}
                      watching={watchedIds.has(b.id)}
                      onChanged={refreshWatches}
                      iconOnly
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
          <Pagination
            className="mt-10"
            page={page}
            totalPages={totalPages}
            getHref={pageHref}
            onChange={changePage}
          />
          {totalPages > 1 && (
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Page {page.toLocaleString()} of {totalPages.toLocaleString()}
            </p>
          )}
        </>
      ) : status === "loading" ? (
        <div className="mt-6 rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          Loading businesses…
        </div>
      ) : query.trim() ? (
        // The honest miss, lifted from the deleted /app/check. A member who
        // pasted a counterparty's name and got nothing has NOT been told that
        // business is fake — ABRI has no registry access and can only speak
        // for its own members. The old copy here was "No businesses match
        // your search", which is fine for browsing and wrong for checking;
        // this box now does both, so it needs the careful sentence.
        <NoRecordPanel query={query.trim()} />
      ) : (
        <div className="mt-6 rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">
          No businesses match those filters.
        </div>
      )}
    </PageFrame>
  );
}

export { AppDirectory };
