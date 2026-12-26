import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { EndorsementLadder } from "@/components/app/EndorsementLadder";
import { EndorsementListItem } from "@/components/app/EndorsementListItem";
import { EndorseDialog } from "@/components/app/EndorseDialog";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationsContext";
import { fetchBusinesses } from "@/lib/api/businesses";
import { fetchEndorsementsGiven, fetchEndorsementsReceived, fetchEndorsementRequests } from "@/lib/api/endorsements";
import { toast } from "@/lib/toast";
import { EmptyState } from "@/components/app/PageHeader";
import { PageFrame } from "@/components/app/SectionLayout";

// The tabs split on what KIND of thing an endorsement is, not on direction.
// "Requests" is a workflow — an in-flight negotiation where what matters is
// whose turn it is, and direction is almost incidental. "Received"/"Given"
// are records — settled, no state machine, where direction is the only
// thing that matters. The old three tabs mixed the two, which is how
// "Pending review" ended up listing endorsements that needed nobody and "Given"
// ended up listing four unrelated states side by side.
function Section({ title, count, hint, children }) {
  return (
    <div className="md:col-span-2">
      <div className="mb-3 flex items-baseline gap-2">
        <h2 className="text-sm font-semibold text-foreground">
          {title} <span className="font-normal text-muted-foreground">{count}</span>
        </h2>
        {hint && <span className="text-xs text-muted-foreground">· {hint}</span>}
      </div>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </div>
  );
}

// Where the first endorsement will sit, in the shape of the real card, so an
// empty page shows what it's for. Outlines only: no invented words or names.
function FirstEndorsement() {
  return (
    <>
      <div className="rounded-2xl border border-dashed border-border p-5" aria-hidden>
        <div className="h-3 w-11/12 rounded-full bg-secondary" />
        <div className="mt-2.5 h-3 w-3/5 rounded-full bg-secondary" />
        <div className="mt-6 flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-secondary" />
          <div className="space-y-2">
            <div className="h-2.5 w-32 rounded-full bg-secondary" />
            <div className="h-2 w-20 rounded-full bg-secondary" />
          </div>
        </div>
      </div>
      <div className="self-center">
        <h2 className="text-base font-semibold text-foreground">Your first endorsement goes here</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Ask a business you&rsquo;ve worked with to endorse you. You read it first, then accept it onto your profile.
        </p>
      </div>
    </>
  );
}

const TABS = ["received", "given"];

function Endorsements() {
  const { business, refreshAccount } = useAuth();
  const { refreshEndorsementActions } = useNotifications();

  // The open tab lives in the URL so the dashboard's activity feed can link
  // straight to it — "X accepted your endorsement" belongs on Given, and landing on
  // Requests (which only lists in-flight endorsements) would show an empty list for
  // an event that just told you something happened. Unrecognised values fall
  // back rather than rendering no tab at all.
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("tab");
  const tab = TABS.includes(requested) ? requested : "received";

  function handleTabChange(next) {
    // replace: switching tabs isn't a navigation step worth a back-button
    // press, but arriving from a notification link is — that one stays.
    setSearchParams(next === "received" ? {} : { tab: next }, { replace: true });
  }

  const [open, setOpen] = useState(false);
  const [allBusinesses, setAllBusinesses] = useState([]);
  const [given, setGiven] = useState([]);
  const [received, setReceived] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  // Mount-time load, matching pages/BusinessProfile.jsx's fetch-effect
  // shape (inline .then() chain with a `cancelled` guard) rather than
  // calling out to a shared function reference from within the effect.
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchBusinesses(), fetchEndorsementsGiven(), fetchEndorsementsReceived(), fetchEndorsementRequests()])
      .then(([biz, giv, rec, reqs]) => {
        if (cancelled) return;
        setAllBusinesses(biz);
        setGiven(giv);
        setReceived(rec);
        setRequests(reqs);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Reusable refetch for post-action callbacks (endorsement submitted/accepted/
  // declined/etc) — an event-handler call, not an effect, so setState
  // here is unrelated to the effect-only lint constraint above. Also
  // refreshes AuthContext's `business` — accepting an endorsement changes *this*
  // business's own received-endorsement state (endorsementCount/endorsementLevel/endorsements),
  // which AuthContext otherwise only fetches once on mount and nothing
  // else would refresh.
  function refetchAll() {
    setLoading(true);
    refreshAccount();
    // Keeps the sidebar's Endorsements badge honest — accepting or declining here
    // changes whose turn it is, and the badge is rendered outside this page's
    // subtree so nothing else would tell it.
    refreshEndorsementActions();
    Promise.all([fetchBusinesses(), fetchEndorsementsGiven(), fetchEndorsementsReceived(), fetchEndorsementRequests()])
      .then(([biz, giv, rec, reqs]) => {
        setAllBusinesses(biz);
        setGiven(giv);
        setReceived(rec);
        setRequests(reqs);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }

  const needsYou = requests.filter((v) => v.waitingOn === "you");
  const published = given.filter((v) => v.status === "published");
  const closed = given.filter((v) => v.status === "cancelled");
  // Received is published-only: an endorsement someone else tried and failed to
  // give you isn't a record of anything you received.
  const receivedPublished = received.filter((v) => v.status === "published");

  return (
    <PageFrame
      title="Endorsements"
      description="Vouch for businesses you've worked with. Each endorsement shows on their profile."
      action={
        <>
          <Button onClick={() => setOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Endorse a business
          </Button>
          <EndorseDialog open={open} onOpenChange={setOpen} businesses={allBusinesses} onSuccess={refetchAll} />
        </>
      }
    >
      {/* Endorsements in progress are answered in the Inbox, the one place
          for anything waiting on a reply. This only says they exist. */}
      {requests.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-secondary/50 px-4 py-3 text-sm text-foreground">
          <span>
            {needsYou.length > 0
              ? `${needsYou.length} ${needsYou.length === 1 ? "endorsement needs" : "endorsements need"} your reply.`
              : `${requests.length} in progress, waiting on the other business.`}
          </span>
          <Button size="sm" variant="outline" render={<Link to={needsYou.length > 0 ? "/app/inbox" : "/app/inbox?view=waiting"} />} nativeButton={false}>
            Open Inbox
          </Button>
        </div>
      )}

      <div className="mb-8">
        <EndorsementLadder
          levelKey={business.endorsementLevel}
          received={receivedPublished.length}
          given={published.length}
          loading={loading}
        />
      </div>

      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="received">Received ({receivedPublished.length})</TabsTrigger>
          <TabsTrigger value="given">Given ({published.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="received" className="mt-6 grid gap-4 md:grid-cols-2">
          {loading ? (
            <p className="text-sm text-muted-foreground md:col-span-2">Loading…</p>
          ) : receivedPublished.length > 0 ? (
            receivedPublished.map((v) => (
              <EndorsementListItem key={v.id} endorsement={v} mode="received" onChanged={refetchAll} />
            ))
          ) : (
            <FirstEndorsement />
          )}
        </TabsContent>

        <TabsContent value="given" className="mt-6 grid gap-8 md:grid-cols-2">
          {loading ? (
            <p className="text-sm text-muted-foreground md:col-span-2">Loading…</p>
          ) : given.length === 0 ? (
            <EmptyState
              className="mt-0 md:col-span-2"
              title="You haven't endorsed anyone yet"
              action={
                <Button size="sm" onClick={() => setOpen(true)}>
                  Endorse a business
                </Button>
              }
            />
          ) : (
            <>
              {published.length > 0 && closed.length === 0 && (
                <div className="grid gap-4 md:col-span-2 md:grid-cols-2">
                  {published.map((v) => (
                    <EndorsementListItem key={v.id} endorsement={v} mode="given" onChanged={refetchAll} />
                  ))}
                </div>
              )}
              {published.length > 0 && closed.length > 0 && (
                <Section title="Published" count={published.length}>
                  {published.map((v) => (
                    <EndorsementListItem key={v.id} endorsement={v} mode="given" onChanged={refetchAll} />
                  ))}
                </Section>
              )}
              {closed.length > 0 && (
                <Section title="Closed" count={closed.length} hint="cancelled or expired">
                  {closed.map((v) => (
                    <EndorsementListItem key={v.id} endorsement={v} mode="given" onChanged={refetchAll} />
                  ))}
                </Section>
              )}
            </>
          )}
        </TabsContent>
      </Tabs>
    </PageFrame>
  );
}

export { Endorsements };
