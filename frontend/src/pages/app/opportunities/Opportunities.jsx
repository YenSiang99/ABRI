import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MessageSquare, Plus, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AppVerificationBadge } from "@/components/badge/AppVerificationBadge";
import { BUSINESS_CATEGORIES } from "@/lib/businessVocab";
import { createOpportunity, fetchOpportunities } from "@/lib/api/opportunities";
import { toast } from "@/lib/toast";
import { Empty } from "@/pages/app/network/NetworkCard";
import { PageHeader, EmptyState } from "@/components/app/PageHeader";
import { StatusPill } from "./shared";
import { SELECT_CLASS, timeAgo } from "./format";

// The board. Three views of the same list, each one tab:
//   open    — everything still taking replies (anyone's, yours included)
//   mine    — what you posted, any status
//   working — what you replied to or are on the project of
const TABS = ["open", "mine", "working"];

const EMPTY_COPY = {
  open: {
    title: "No one has posted yet",
    body: "Need a supplier, a lawyer or a partner? Post it here and verified businesses can reply.",
  },
  mine: {
    title: "You haven't posted anything yet",
    body: "Say what your business needs. You choose who to work with from the replies.",
  },
  working: {
    title: "Nothing here yet",
    body: "Posts you reply to, and projects you're picked for, will show up here.",
  },
};

function PostOpportunityDialog({ open, onOpenChange }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: "", detail: "", category: "" });
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit() {
    if (!form.title.trim() || !form.detail.trim()) {
      toast.error("Add a title and a few details");
      return;
    }
    setSaving(true);
    try {
      const created = await createOpportunity(form);
      toast.success("Opportunity posted");
      onOpenChange(false);
      setForm({ title: "", detail: "", category: "" });
      navigate(`/app/opportunities/${created.id}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Post an opportunity</DialogTitle>
          <DialogDescription>
            Say what your business needs. Members who can help reply, and you pick who to work with.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-foreground">What do you need?</span>
            <Input
              value={form.title}
              onChange={set("title")}
              maxLength={120}
              placeholder="e.g. Contract lawyer to review a supplier agreement"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-foreground">Details</span>
            <Textarea
              value={form.detail}
              onChange={set("detail")}
              maxLength={2000}
              rows={5}
              placeholder="Scope, timing, budget range — whatever helps the right business say yes."
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-foreground">
              Category <span className="font-normal text-muted-foreground">(optional)</span>
            </span>
            <select className={`${SELECT_CLASS} w-full`} value={form.category} onChange={set("category")}>
              <option value="">Any kind of business</option>
              {BUSINESS_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Posting…" : "Post opportunity"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OpportunityCard({ item }) {
  return (
    <Link
      to={`/app/opportunities/${item.id}`}
      className="flex flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:border-foreground/20"
    >
      <div className="flex items-center justify-between gap-2">
        <StatusPill status={item.status} />
        <span className="text-xs text-muted-foreground">{timeAgo(item.lastActivityAt)}</span>
      </div>
      <div className="mt-3 line-clamp-2 text-base font-semibold text-foreground">{item.title}</div>
      <p className="mt-1.5 line-clamp-3 text-sm text-muted-foreground">{item.detail}</p>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {item.category && (
          <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">
            {item.category}
          </span>
        )}
        {item.isPoster && (
          <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
            Yours
          </span>
        )}
        {item.myReplyStatus === "picked" && (
          <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
            You're on the project
          </span>
        )}
        {item.myReplyStatus === "pending" && (
          <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
            You replied
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3 text-sm">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-muted-foreground">{item.postedBy.name}</span>
          <AppVerificationBadge verificationLevel={item.postedBy.verificationLevel} />
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="h-3.5 w-3.5" /> {item.replyCount}
          </span>
          {item.participantCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" /> {item.participantCount}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

function Opportunities() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("tab");
  const tab = TABS.includes(requested) ? requested : "open";
  const category = searchParams.get("category") ?? "";

  // Keyed by the query it answers, so a tab or filter change reads as loading
  // until its own result lands, without resetting state inside the effect.
  const queryKey = `${tab}|${category}`;
  const [result, setResult] = useState({ key: null, items: null, error: null });
  // ?post=1 (the Home page's "Post what you need") opens the dialog on arrival.
  const [posting, setPosting] = useState(searchParams.get("post") === "1");

  useEffect(() => {
    let cancelled = false;
    fetchOpportunities({ view: tab, category })
      .then((rows) => !cancelled && setResult({ key: queryKey, items: rows, error: null }))
      .catch((err) => !cancelled && setResult({ key: queryKey, items: null, error: err.message }));
    return () => {
      cancelled = true;
    };
  }, [tab, category, queryKey]);

  const current = result.key === queryKey ? result : { items: null, error: null };
  const { items, error } = current;

  function update(next) {
    const params = { tab, category, ...next };
    setSearchParams(
      Object.fromEntries(Object.entries(params).filter(([k, v]) => v && !(k === "tab" && v === "open"))),
      { replace: true },
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <PageHeader
        title="Opportunities"
        action={
          <Button onClick={() => setPosting(true)}>
            <Plus className="h-4 w-4" /> Post what you need
          </Button>
        }
      >
        Work that businesses on ABRI are looking for. Reply to win it, or post your own.
      </PageHeader>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onValueChange={(v) => update({ tab: v })}>
          <TabsList>
            <TabsTrigger value="open">Open</TabsTrigger>
            <TabsTrigger value="mine">My posts</TabsTrigger>
            <TabsTrigger value="working">My projects</TabsTrigger>
          </TabsList>
        </Tabs>
        <select
          aria-label="Filter by category"
          className={SELECT_CLASS}
          value={category}
          onChange={(e) => update({ category: e.target.value })}
        >
          <option value="">All categories</option>
          {BUSINESS_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <Empty>Couldn&rsquo;t load opportunities. {error}</Empty>
      ) : items === null ? (
        <Empty>Loading…</Empty>
      ) : items.length === 0 ? (
        <EmptyState
          title={category ? `Nothing in ${category} yet` : EMPTY_COPY[tab].title}
          action={
            tab !== "working" && (
              <Button size="sm" onClick={() => setPosting(true)}>
                Post what you need
              </Button>
            )
          }
        >
          {category ? "Try another category, or post what you need." : EMPTY_COPY[tab].body}
        </EmptyState>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <OpportunityCard key={item.id} item={item} />
          ))}
        </div>
      )}

      <PostOpportunityDialog open={posting} onOpenChange={setPosting} />
    </div>
  );
}

export { Opportunities };
