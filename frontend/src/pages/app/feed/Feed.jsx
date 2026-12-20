import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/app/ActionList";
import { EndorseDialog } from "@/components/app/EndorseDialog";
import { UpgradePrompt, useUpgradeGate } from "@/components/app/UpgradePrompt";
import { useAuth } from "@/context/AuthContext";
import { fetchFeed } from "@/lib/api/feed";
import { FeedRow } from "./FeedCard";

// The network's news, shown on Home. It was its own Feed page until the Dec
// 2026 menu change; the rows and the endorse action are unchanged. See
// backend/src/routes/feed.js for what counts as news and what never does.
function NetworkNews({ className }) {
  // "connections": news touching the businesses you're connected with (this
  // is what Follow used to do, folded into Connect in Dec 2026).
  // "network": everything on ABRI.
  const [scope, setScope] = useState("network");
  const [events, setEvents] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const { refreshAccount } = useAuth();
  const endorsementGate = useUpgradeGate("giveEndorsement");
  const [endorsementTarget, setEndorsementTarget] = useState(null);
  const openEndorsement = endorsementGate.guard((target) => setEndorsementTarget(target));

  useEffect(() => {
    let live = true;
    fetchFeed({ scope })
      .then(({ events: page, nextCursor }) => {
        if (!live) return;
        setEvents(page);
        setCursor(nextCursor);
      })
      .catch(() => live && setEvents([]));
    return () => {
      live = false;
    };
  }, [scope]);

  function changeScope(next) {
    if (next === scope) return;
    setEvents(null);
    setScope(next);
  }

  async function more() {
    setLoadingMore(true);
    try {
      const { events: page, nextCursor } = await fetchFeed({ scope, cursor });
      setEvents((prev) => [...prev, ...page]);
      setCursor(nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className={className}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">News</h2>
          <p className="mt-1 text-sm text-muted-foreground">New members, newly verified businesses and endorsements.</p>
        </div>
        <Segmented
          value={scope}
          onChange={changeScope}
          options={[
            { value: "network", label: "Everyone" },
            { value: "connections", label: "Your connections" },
          ]}
        />
      </div>
      {events === null ? (
        <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
      ) : events.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-border bg-card p-6">
          {scope === "connections" ? (
            <>
              <div className="text-sm font-semibold text-foreground">Nothing from your connections yet</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Connect with businesses you know, and their news shows here.
              </p>
              <Button size="sm" className="mt-4" render={<Link to="/app/directory" />} nativeButton={false}>
                Find businesses
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing new yet.</p>
          )}
        </div>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card px-5">
            {events.map((event) => (
              <FeedRow key={event.id} event={event} onEndorse={openEndorsement} />
            ))}
          </ul>
          {cursor && (
            <Button variant="ghost" size="sm" className="mt-3" disabled={loadingMore} onClick={more}>
              {loadingMore ? "Loading…" : "Show more"}
            </Button>
          )}
        </>
      )}
      <EndorseDialog
        open={Boolean(endorsementTarget)}
        onOpenChange={(next) => !next && setEndorsementTarget(null)}
        targetBusiness={endorsementTarget}
        onSuccess={async () => {
          setEndorsementTarget(null);
          await refreshAccount();
        }}
      />
      <UpgradePrompt gate={endorsementGate} />
    </section>
  );
}

export { NetworkNews };
