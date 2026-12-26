import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader, EmptyState } from "@/components/app/PageHeader";
import { ActionList, ActionRow, BusinessName, Segmented } from "@/components/app/ActionList";
import { EndorsementRequestCard } from "@/components/app/EndorsementRequestCard";
import { useBlocked } from "@/components/app/Blocked";
import { useConnections } from "@/context/ConnectionsContext";
import { useNotifications } from "@/context/NotificationsContext";
import { acceptEndorsement, fetchEndorsementRequests } from "@/lib/api/endorsements";
import {
  fetchPortfolio,
  confirmPortfolioEntry,
  declinePortfolioEntry,
  withdrawPortfolioEntry,
} from "@/lib/api/portfolio";
import { fetchFeedbackWaiting } from "@/lib/api/feedback";
import { monthYear } from "@/lib/feedback";
import { fetchOpportunities } from "@/lib/api/opportunities";
import { FeedbackDialog } from "@/pages/app/opportunities/FeedbackDialog";
import { canAccept, isUnderReview } from "@/lib/endorsementRules";
import { toast } from "@/lib/toast";
import { timeAgo } from "@/pages/app/opportunities/format";

// Everything that involves this member and another business and isn't
// finished yet, as ONE list. "Needs you" is what they owe; "Waiting on
// others" is what they asked for and are waiting to hear back on.
//
// It replaced a page with a tab per kind of request (Endorsements /
// Connections / Portfolio), which made a member work out what KIND of thing
// was waiting before they could see it. Every row now says what happened in
// one sentence and carries its own buttons. Anything with more to it (an
// endorsement's history, sending it back for edits, reporting it) opens in a
// dialog with the full card, so there is still one implementation of each.

// explain: shows a refusal as a dialog and says whether it did (useBlocked).
function useBusy(explain) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (err) {
      if (!explain?.(err)) toast.error(err?.message ?? "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- explain only sets state
  }, []);
  return [busy, run];
}

function bizDetail(b) {
  return [b?.category, b?.location].filter(Boolean).join(" · ");
}

// ---- rows ------------------------------------------------------------------

function ConnectionRow({ connection }) {
  const { acceptConnection, disconnect } = useConnections();
  const [busy, run] = useBusy();
  const b = connection.counterparty;
  const call = async (fn) => {
    const result = await fn(connection.id);
    if (!result.ok) throw new Error(result.error);
  };

  if (connection.requestedByYou) {
    return (
      <ActionRow
        business={b}
        title={<>You asked <BusinessName business={b} /> to connect</>}
        detail={bizDetail(b)}
        meta={`Sent ${timeAgo(connection.createdAt)}`}
        actions={
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => call(disconnect), "Request withdrawn")}>
            Withdraw
          </Button>
        }
      />
    );
  }
  return (
    <ActionRow
      business={b}
      title={<><BusinessName business={b} /> wants to connect</>}
      detail={bizDetail(b)}
      meta={timeAgo(connection.createdAt)}
      actions={
        <>
          <Button size="sm" disabled={busy} onClick={() => run(() => call(acceptConnection), `You're connected with ${b.name}`)}>
            Accept
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => call(disconnect), "Request declined")}>
            Decline
          </Button>
        </>
      }
    />
  );
}

function EndorsementRow({ endorsement, onOpen, onChanged }) {
  const blocked = useBlocked();
  const [busy, run] = useBusy(blocked.explain);
  const b = endorsement.counterparty;
  const yourTurn = endorsement.waitingOn === "you";
  const giver = endorsement.role === "giver";
  const when = timeAgo(endorsement.lastActionAt ?? endorsement.createdAt);

  let title;
  let actions;
  if (isUnderReview(endorsement)) {
    title = <>The ABRI team is reviewing the endorsement {giver ? "you gave" : "from"} <BusinessName business={b} /></>;
  } else if (yourTurn && !giver) {
    title = <><BusinessName business={b} /> endorsed you</>;
    actions = (
      <>
        {canAccept(endorsement) && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await acceptEndorsement(endorsement.id);
                await onChanged();
              }, "Accepted. It now counts on your profile.")
            }
          >
            Accept
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => onOpen(endorsement)}>
          Review
        </Button>
      </>
    );
  } else if (yourTurn && giver) {
    title = <><BusinessName business={b} /> asked you to edit your endorsement</>;
    actions = (
      <Button size="sm" onClick={() => onOpen(endorsement)}>
        Edit
      </Button>
    );
  } else if (giver) {
    title = <>You endorsed <BusinessName business={b} />. Waiting for them to accept.</>;
  } else {
    title = <>You asked <BusinessName business={b} /> to edit their endorsement</>;
  }

  return (
    <>
      <ActionRow
        business={b}
        title={title}
        quote={endorsement.testimonial}
        meta={when}
        actions={
          actions ?? (
            <Button size="sm" variant="ghost" onClick={() => onOpen(endorsement)}>
              Details
            </Button>
          )
        }
      />
      {blocked.dialog}
    </>
  );
}

function PastWorkRow({ entry, onChanged }) {
  const [busy, run] = useBusy();
  const b = entry.counterparty;
  const what = [entry.title, entry.service !== entry.title && entry.service, monthYear(entry.occurredOn)].filter(Boolean).join(" · ");

  if (entry.proposedByYou) {
    return (
      <ActionRow
        business={b}
        title={<>You asked <BusinessName business={b} /> to confirm past work</>}
        detail={what}
        meta={timeAgo(entry.createdAt)}
        actions={
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => run(async () => { await withdrawPortfolioEntry(entry.id); await onChanged(); }, "Withdrawn")}
          >
            Withdraw
          </Button>
        }
      />
    );
  }
  return (
    <ActionRow
      business={b}
      title={<><BusinessName business={b} /> says you worked together</>}
      detail={what}
      quote={entry.note}
      meta={`${timeAgo(entry.createdAt)} · Confirming shows it on both your profiles`}
      actions={
        <>
          <Button
            size="sm"
            disabled={busy}
            onClick={() => run(async () => { await confirmPortfolioEntry(entry.id); await onChanged(); }, "Confirmed. It's on both profiles now.")}
          >
            Confirm
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => run(async () => { await declinePortfolioEntry(entry.id); await onChanged(); }, "Declined. Only they are told.")}
          >
            Not us
          </Button>
        </>
      }
    />
  );
}

function RepliesRow({ opportunity, me }) {
  const n = opportunity.replyCount;
  return (
    <ActionRow
      business={me}
      title={
        <>
          <span className="font-semibold">{n} {n === 1 ? "business" : "businesses"}</span> replied to your post
        </>
      }
      detail={opportunity.title}
      meta={timeAgo(opportunity.lastActivityAt)}
      actions={
        <Button size="sm" render={<Link to={`/app/opportunities/${opportunity.id}`} />} nativeButton={false}>
          Choose who to work with
        </Button>
      }
    />
  );
}

// A job both sides finished, that this member hasn't said anything about yet.
function FeedbackRow({ job, onChanged }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ActionRow
        business={job.business}
        title={<>How was it working with <BusinessName business={job.business} />?</>}
        detail={job.title}
        meta={`${job.opportunityId ? "Completed" : "Confirmed"} ${timeAgo(job.confirmedAt)}`}
        actions={
          <>
            <Button size="sm" onClick={() => setOpen(true)}>
              Leave feedback
            </Button>
            <Button
              size="sm"
              variant="ghost"
              render={<Link to={job.opportunityId ? `/app/opportunities/${job.opportunityId}` : "/app/profile/past-work"} />}
              nativeButton={false}
            >
              See the job
            </Button>
          </>
        }
      />
      <FeedbackDialog
        open={open}
        onOpenChange={setOpen}
        entryId={job.id}
        opportunityId={job.opportunityId}
        role={job.role}
        partner={job.business}
        onSaved={onChanged}
      />
    </>
  );
}

function SkeletonList() {
  return (
    <ActionList className="mt-6">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-4 px-5 py-5">
          <div className="h-11 w-11 animate-pulse rounded-xl bg-secondary" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-secondary" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-secondary" />
          </div>
        </li>
      ))}
    </ActionList>
  );
}

// ---- page ------------------------------------------------------------------

function Inbox() {
  const { incoming, outgoing } = useConnections();
  const { refreshEndorsementActions } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get("view") === "waiting" ? "waiting" : "you";

  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    const [endorsements, entries, mine, jobs] = await Promise.all([
      fetchEndorsementRequests().catch(() => []),
      fetchPortfolio("pending").catch(() => []),
      fetchOpportunities({ view: "mine" }).catch(() => []),
      fetchFeedbackWaiting().catch(() => []),
    ]);
    setData({ endorsements, entries, mine, jobs });
    refreshEndorsementActions?.();
  }, [refreshEndorsementActions]);

  useEffect(() => {
    let live = true;
    Promise.all([
      fetchEndorsementRequests().catch(() => []),
      fetchPortfolio("pending").catch(() => []),
      fetchOpportunities({ view: "mine" }).catch(() => []),
      fetchFeedbackWaiting().catch(() => []),
    ]).then(([endorsements, entries, mine, jobs]) => {
      if (live) setData({ endorsements, entries, mine, jobs });
    });
    return () => {
      live = false;
    };
  }, []);

  // Each request becomes { key, at, node }, then the two lists are sorted
  // newest first, so a member reads one timeline, not one pile per kind.
  const lists = useMemo(() => {
    if (!data) return null;
    const you = [];
    const waiting = [];
    const onOpen = (e) => setOpen(e);

    for (const c of incoming)
      you.push({ key: `c${c.id}`, at: c.createdAt, node: <ConnectionRow key={`c${c.id}`} connection={c} /> });
    for (const c of outgoing)
      waiting.push({ key: `c${c.id}`, at: c.createdAt, node: <ConnectionRow key={`c${c.id}`} connection={c} /> });

    for (const e of data.endorsements) {
      if (!e.counterparty) continue;
      const row = {
        key: `e${e.id}`,
        at: e.lastActionAt ?? e.createdAt,
        node: <EndorsementRow key={`e${e.id}`} endorsement={e} onOpen={onOpen} onChanged={load} />,
      };
      (e.waitingOn === "you" ? you : waiting).push(row);
    }

    for (const p of data.entries) {
      if (!p.counterparty) continue;
      const row = { key: `p${p.id}`, at: p.createdAt, node: <PastWorkRow key={`p${p.id}`} entry={p} onChanged={load} /> };
      (p.proposedByYou ? waiting : you).push(row);
    }

    for (const j of data.jobs)
      you.push({ key: `f${j.id}`, at: j.closedAt, node: <FeedbackRow key={`f${j.id}`} job={j} onChanged={load} /> });

    for (const o of data.mine) {
      if (o.status !== "open" || o.replyCount === 0) continue;
      you.push({ key: `o${o.id}`, at: o.lastActivityAt, node: <RepliesRow key={`o${o.id}`} opportunity={o} me={o.postedBy} /> });
    }

    const newest = (a, b) => new Date(b.at) - new Date(a.at);
    return { you: you.sort(newest), waiting: waiting.sort(newest) };
  }, [data, incoming, outgoing, load]);

  const rows = lists ? lists[view] : null;
  const youCount = lists?.you.length ?? 0;

  function setView(next) {
    setSearchParams(next === "waiting" ? { view: "waiting" } : {}, { replace: true });
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader title="Inbox">
        {!lists
          ? "Requests from other businesses, and what you're waiting to hear back on."
          : youCount === 0
            ? "Requests from other businesses, and what you're waiting to hear back on."
            : `${youCount} ${youCount === 1 ? "thing needs" : "things need"} your reply.`}
      </PageHeader>

      <Segmented
        className="mt-8"
        value={view}
        onChange={setView}
        options={[
          { value: "you", label: "Needs you", count: youCount },
          { value: "waiting", label: "Waiting on others", count: lists?.waiting.length ?? 0 },
        ]}
      />

      {!rows ? (
        <SkeletonList />
      ) : rows.length === 0 ? (
        view === "you" ? (
          <EmptyState
            title="You're all caught up"
            action={
              <>
                <Button size="sm" render={<Link to="/app/directory" />} nativeButton={false}>
                  Find businesses to connect with
                </Button>
                <Button size="sm" variant="outline" render={<Link to="/app/opportunities?post=1" />} nativeButton={false}>
                  Post what you need
                </Button>
              </>
            }
          >
            When a business wants to connect, endorses you, says you worked together, or replies to your post, it
            shows up here.
          </EmptyState>
        ) : (
          <EmptyState title="Nothing pending">
            Requests you send, and endorsements you give, wait here until the other business answers.
          </EmptyState>
        )
      ) : (
        <ActionList className="mt-6">{rows.map((r) => r.node)}</ActionList>
      )}

      <Dialog open={Boolean(open)} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Endorsement</DialogTitle>
          </DialogHeader>
          {open && (
            <EndorsementRequestCard
              endorsement={open}
              onChanged={async () => {
                setOpen(null);
                await load();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export { Inbox };
