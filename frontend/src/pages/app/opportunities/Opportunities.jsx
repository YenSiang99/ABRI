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
import { composeDetail, previewOf } from "./postFormat";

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

// Filled-in posts a member can start from. Picking one fills every box, which
// shows what each question is asking far better than a hint would. Tester
// feedback (Dec 2026): left with one "Details" box, people wrote a single
// sentence and picked their OWN industry as the category.
const EXAMPLES = [
  {
    label: "Product photographer",
    title: "Photographer for product photos",
    category: "Marketing & Media",
    about: "We sell handmade skincare online, mostly on Shopee and Instagram.",
    need: "Photos of 12 products on a clean background, plus a few lifestyle shots for ads.",
    budget: "RM 1,500",
    timing: "Within 2 weeks",
  },
  {
    label: "Accountant",
    title: "Accountant for our yearly tax filing",
    category: "Accounting & Tax",
    about: "A 6-person bakery in Petaling Jaya, open since 2021.",
    need: "Prepare our accounts and file our company tax return for this year.",
    budget: "RM 3,000",
    timing: "Before March",
  },
  {
    label: "Online shop automation",
    title: "AI automation for my online shop",
    category: "IT Consulting",
    about: "We sell skincare online and answer every customer message by hand.",
    need: "Set up automatic replies and order updates on WhatsApp and our website.",
    budget: "RM 10,000",
    timing: "Within a month",
  },
];

const BLANK = { title: "", category: "", about: "", need: "", budget: "", timing: "" };

function Question({ n, label, hint, children }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">
        {n}
      </span>
      <label className="block min-w-0 flex-1 space-y-1.5">
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
        {children}
      </label>
    </div>
  );
}

function PostOpportunityDialog({ open, onOpenChange }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit() {
    if (!form.title.trim() || !form.need.trim()) {
      toast.error("Say who you need and what they'd do");
      return;
    }
    // An example is a starting point, not a post.
    if (EXAMPLES.some((ex) => ex.title === form.title.trim() || ex.need === form.need.trim())) {
      toast.error("Change the example to your own details first");
      return;
    }
    setSaving(true);
    try {
      const created = await createOpportunity({
        title: form.title.trim(),
        category: form.category,
        detail: composeDetail(form),
      });
      toast.success("Posted. Businesses that can help will reply here.");
      onOpenChange(false);
      setForm(BLANK);
      navigate(`/app/opportunities/${created.id}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Post what you need</DialogTitle>
          <DialogDescription>Answer four short questions. Businesses that can help will reply.</DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-5 overflow-y-auto pr-1">
          <div>
            <div className="text-xs font-medium text-muted-foreground">Not sure what to write? Start from an example:</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {EXAMPLES.map(({ label, ...example }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setForm(example)}
                  className="rounded-full border border-border bg-secondary px-3 py-1 text-xs text-foreground transition-colors hover:border-foreground/30 hover:bg-background"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <Question n={1} label="Who do you need?" hint="A short headline, like a job title.">
            <Input
              autoFocus
              value={form.title}
              onChange={set("title")}
              maxLength={80}
              placeholder="e.g. Photographer for product photos"
            />
          </Question>

          <Question n={2} label="What kind of business is that?" hint="The business you're looking for, not your own.">
            <select className={`${SELECT_CLASS} w-full`} value={form.category} onChange={set("category")}>
              <option value="">Not sure / any</option>
              {BUSINESS_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Question>

          <Question n={3} label="What does your business do?" hint="One line is enough.">
            <Textarea
              value={form.about}
              onChange={set("about")}
              maxLength={300}
              rows={2}
              placeholder="e.g. We sell handmade skincare online."
            />
          </Question>

          <Question n={4} label="What do you need done?">
            <Textarea
              value={form.need}
              onChange={set("need")}
              maxLength={1200}
              rows={3}
              placeholder="e.g. Photos of 12 products on a clean background, plus a few for ads."
            />
            <div className="grid grid-cols-2 gap-3 pt-2">
              <label className="block space-y-1">
                <span className="block text-xs text-muted-foreground">Budget (optional)</span>
                <Input value={form.budget} onChange={set("budget")} maxLength={40} placeholder="e.g. RM 1,500" />
              </label>
              <label className="block space-y-1">
                <span className="block text-xs text-muted-foreground">When (optional)</span>
                <Input value={form.timing} onChange={set("timing")} maxLength={40} placeholder="e.g. Within 2 weeks" />
              </label>
            </div>
          </Question>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Posting…" : "Post"}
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
      <p className="mt-1.5 line-clamp-3 text-sm text-muted-foreground">{previewOf(item.detail)}</p>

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
