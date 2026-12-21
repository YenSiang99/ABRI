import { parseDetail } from "./postFormat";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, Lock, XCircle } from "lucide-react";
import { MoreMenu } from "@/components/ui/more-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AppVerificationBadge } from "@/components/badge/AppVerificationBadge";
import { ProjectTimeline } from "@/components/app/ProjectTimeline";
import {
  closeOpportunity,
  completeProject,
  fetchOpportunity,
  pickPartners,
  postProjectUpdate,
  replyToOpportunity,
  withdrawReply,
} from "@/lib/api/opportunities";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { StatusPill } from "./shared";
import { timeAgo } from "./format";

// The post's text. Guided posts (see postFormat.js) get their parts laid out;
// older free-text posts show as written.
function PostBody({ detail }) {
  const post = parseDetail(detail);
  if (!post) {
    return <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed text-foreground">{detail}</p>;
  }
  return (
    <div className="mt-6 space-y-5">
      <div>
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">What they need</div>
        <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-foreground">{post.need}</p>
      </div>
      {(post.budget || post.timing) && (
        <div className="flex flex-wrap gap-2">
          {post.budget && (
            <span className="rounded-full border border-border bg-secondary px-3 py-1 text-sm text-foreground">
              Budget: {post.budget}
            </span>
          )}
          {post.timing && (
            <span className="rounded-full border border-border bg-secondary px-3 py-1 text-sm text-foreground">
              When: {post.timing}
            </span>
          )}
        </div>
      )}
      {post.about && (
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">About them</div>
          <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-foreground">{post.about}</p>
        </div>
      )}
    </div>
  );
}

function Section({ title, description, children, className }) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card p-6", className)}>
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function BusinessLine({ business, suffix }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-foreground text-sm font-semibold text-background">
        {business.name.charAt(0)}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <Link
            to={`/app/business/${business.id}`}
            className="truncate text-sm font-semibold text-foreground hover:underline"
          >
            {business.name}
          </Link>
          <AppVerificationBadge verificationLevel={business.verificationLevel} />
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {[business.category, business.location, suffix].filter(Boolean).join(" · ")}
        </div>
      </div>
    </div>
  );
}

// Run a write, replace the page's state with what it returns, toast the result.
function useAction(setOpportunity) {
  const [busy, setBusy] = useState(null);
  async function run(key, fn, success) {
    setBusy(key);
    try {
      const next = await fn();
      setOpportunity(next);
      if (success) toast.success(success);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(null);
    }
  }
  return [busy, run];
}

function ReplyBox({ opportunity, busy, run }) {
  const [message, setMessage] = useState("");
  const mine = opportunity.myReply;

  if (mine) {
    return (
      <Section
        title="Your reply"
        description={
          mine.status === "picked"
            ? "You were picked. You're on the project."
            : "Sent to the poster. They'll pick who to work with from the replies."
        }
      >
        <p className="whitespace-pre-line rounded-xl bg-secondary px-4 py-3 text-sm text-foreground">{mine.message}</p>
        {mine.status === "pending" && opportunity.status === "open" && (
          <Button
            className="mt-3"
            variant="ghost"
            size="sm"
            disabled={busy === "withdraw"}
            onClick={() => run("withdraw", () => withdrawReply(opportunity.id), "Reply withdrawn")}
          >
            Withdraw reply
          </Button>
        )}
      </Section>
    );
  }

  if (!opportunity.canReply) return null;

  return (
    <Section
      title="Interested?"
      description="Tell them why you're a good fit. Only the poster sees your reply."
    >
      <Textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={1000}
        rows={4}
        placeholder="What you'd bring, relevant work you've done, when you could start…"
      />
      <Button
        className="mt-3"
        disabled={busy === "reply" || !message.trim()}
        onClick={async () => {
          if (await run("reply", () => replyToOpportunity(opportunity.id, message), "Reply sent")) setMessage("");
        }}
      >
        {busy === "reply" ? "Sending…" : "I'd like to work on this"}
      </Button>
    </Section>
  );
}

function RepliesForPoster({ opportunity, busy, run }) {
  const [selected, setSelected] = useState([]);
  const replies = opportunity.replies ?? [];
  const canPick = ["open", "in_progress"].includes(opportunity.status);
  const pending = replies.filter((r) => r.status === "pending");
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Section
      title={`Replies (${replies.length})`}
      description={
        replies.length === 0
          ? "No replies yet. You'll get a notification when a business replies."
          : canPick && pending.length
            ? opportunity.project
              ? "Pick more partners to add them to the project."
              : "Pick the businesses you want to work with. Picking starts the project."
            : null
      }
    >
      {replies.length > 0 && (
        <ul className="space-y-3">
          {replies.map((r) => {
            const picked = r.status === "picked";
            const checked = selected.includes(r.id);
            return (
              <li
                key={r.id}
                className={cn(
                  "rounded-xl border p-4 transition-colors",
                  checked ? "border-foreground/40 bg-secondary" : "border-border",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <BusinessLine business={r.business} suffix={timeAgo(r.createdAt)} />
                  {picked ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
                      <Check className="h-3 w-3" /> On the project
                    </span>
                  ) : (
                    canPick && (
                      <Button size="sm" variant={checked ? "default" : "outline"} onClick={() => toggle(r.id)}>
                        {checked ? "Selected" : "Select"}
                      </Button>
                    )
                  )}
                </div>
                <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{r.message}</p>
              </li>
            );
          })}
        </ul>
      )}
      {selected.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            disabled={busy === "pick"}
            onClick={async () => {
              const ok = await run(
                "pick",
                () => pickPartners(opportunity.id, selected),
                opportunity.project ? "Added to the project" : "Project started",
              );
              if (ok) setSelected([]);
            }}
          >
            {busy === "pick"
              ? "Saving…"
              : opportunity.project
                ? `Add ${selected.length} to the project`
                : `Start project with ${selected.length} ${selected.length === 1 ? "partner" : "partners"}`}
          </Button>
          <Button variant="ghost" onClick={() => setSelected([])}>
            Clear
          </Button>
        </div>
      )}
    </Section>
  );
}

function ProjectSection({ opportunity, busy, run }) {
  const project = opportunity.project;
  const [body, setBody] = useState("");
  const [completing, setCompleting] = useState(false);
  const [note, setNote] = useState("");
  if (!project) return null;

  const active = project.status === "active";
  const statusLine = {
    active: `Started ${timeAgo(project.createdAt)}`,
    completed: `Completed ${timeAgo(project.completedAt)}`,
    cancelled: `Cancelled ${timeAgo(project.cancelledAt)}`,
  }[project.status];

  return (
    <Section title="Project" description={statusLine}>
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        On this project ({project.participants.length})
      </div>
      <ul className="mt-3 space-y-3">
        {project.participants.map((p) => (
          <li key={p.business.id}>
            <BusinessLine business={p.business} suffix={p.role === "owner" ? "Posted this" : "Partner"} />
          </li>
        ))}
      </ul>

      <div className="mt-6 text-xs font-medium uppercase tracking-wider text-muted-foreground">Progress</div>
      {project.isParticipant ? (
        <div className="mt-4 space-y-4">
          <ProjectTimeline updates={project.updates} />

          {active && (
            <div className="rounded-xl border border-border p-4">
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Post a progress update for everyone on the project…"
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  disabled={busy === "update" || !body.trim()}
                  onClick={async () => {
                    if (await run("update", () => postProjectUpdate(opportunity.id, body), "Update posted")) setBody("");
                  }}
                >
                  {busy === "update" ? "Posting…" : "Post update"}
                </Button>
                {opportunity.isPoster && !completing && (
                  <Button variant="outline" onClick={() => setCompleting(true)}>
                    <Check className="h-4 w-4" /> Mark complete
                  </Button>
                )}
              </div>
            </div>
          )}

          {active && opportunity.isPoster && completing && (
            <div className="rounded-xl border border-border p-4">
              <div className="text-sm font-medium text-foreground">Mark the project complete</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Everyone on the project is notified and the timeline closes.
              </p>
              <Textarea
                className="mt-3"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={2000}
                rows={2}
                placeholder="A closing note (optional)"
              />
              <div className="mt-3 flex gap-2">
                <Button
                  disabled={busy === "complete"}
                  onClick={() => run("complete", () => completeProject(opportunity.id, note), "Project completed")}
                >
                  {busy === "complete" ? "Saving…" : "Complete project"}
                </Button>
                <Button variant="ghost" onClick={() => setCompleting(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="h-3.5 w-3.5" /> Only the businesses on this project can see its progress.
        </p>
      )}
    </Section>
  );
}

function OpportunityDetail() {
  const { id } = useParams();
  // Keyed by id so navigating between opportunities reads as loading until
  // the new one lands, without resetting state inside the effect.
  const [loaded, setLoaded] = useState({ id: null, opportunity: null, error: null });
  const setOpportunity = (next) => setLoaded({ id, opportunity: next, error: null });
  const [busy, run] = useAction(setOpportunity);
  const [confirmClose, setConfirmClose] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchOpportunity(id)
      .then((o) => !cancelled && setLoaded({ id, opportunity: o, error: null }))
      .catch((err) => !cancelled && setLoaded({ id, opportunity: null, error: err }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const opportunity = loaded.id === id ? loaded.opportunity : null;
  const error = loaded.id === id ? loaded.error : null;

  const back = (
    <Link
      to="/app/opportunities"
      className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="h-4 w-4" /> All opportunities
    </Link>
  );

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        {back}
        <p className="mt-6 text-sm text-muted-foreground">
          {error.status === 404 ? "This opportunity doesn't exist." : error.message}
        </p>
      </div>
    );
  }
  if (!opportunity) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        {back}
        <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  const o = opportunity;
  const live = ["open", "in_progress"].includes(o.status);
  const ownerCanClose = o.isPoster && live;

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      {back}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <StatusPill status={o.status} />
        {o.category && (
          <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">
            {o.category}
          </span>
        )}
        <span className="text-xs text-muted-foreground">Posted {timeAgo(o.createdAt)}</span>
        {/* Rare, final actions live behind "⋯", not on the page. */}
        {ownerCanClose && (
          <MoreMenu
            className="ml-auto"
            label="Options for this post"
            items={[
              {
                label: o.project ? "Cancel project" : "Close opportunity",
                icon: XCircle,
                destructive: true,
                onClick: () => setConfirmClose(true),
              },
            ]}
          />
        )}
      </div>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground md:text-4xl">{o.title}</h1>
      <div className="mt-4">
        <BusinessLine business={o.postedBy} suffix={o.isPoster ? "You posted this" : null} />
      </div>
      <PostBody detail={o.detail} />
      {!o.isPoster && (
        <p className="mt-4 text-sm text-muted-foreground">
          {o.replyCount} {o.replyCount === 1 ? "reply" : "replies"} so far
          {o.status === "in_progress" && " · the poster has picked partners and stopped taking replies"}
        </p>
      )}

      <div className="mt-8 space-y-6">
        {o.isPoster ? (
          <RepliesForPoster opportunity={o} busy={busy} run={run} />
        ) : (
          <ReplyBox opportunity={o} busy={busy} run={run} />
        )}
        <ProjectSection opportunity={o} busy={busy} run={run} />

      </div>
      <Dialog open={confirmClose} onOpenChange={setConfirmClose}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{o.project ? "Cancel this project?" : "Close this opportunity?"}</DialogTitle>
            <DialogDescription>
              {o.project
                ? "The project ends and everyone on it is told. This can't be undone."
                : "It stops taking replies and leaves the open list. This can't be undone."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmClose(false)}>
              Keep it open
            </Button>
            <Button
              variant="destructive"
              disabled={busy === "close"}
              onClick={async () => {
                setConfirmClose(false);
                await run("close", () => closeOpportunity(o.id), o.project ? "Project cancelled" : "Opportunity closed");
              }}
            >
              {o.project ? "Cancel project" : "Close opportunity"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export { OpportunityDetail };
