import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight, MessageSquare, Plus, Search } from "lucide-react";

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
import { VerificationBadge } from "@/components/badge/VerificationBadge";
import { BusinessLogo } from "@/components/business/BusinessLogo";
import { useBlocked } from "@/components/app/Blocked";
import { clearDraft, readDraft, saveDraft } from "@/lib/drafts";
import { useKeptDraft } from "@/lib/useKeptDraft";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { BUSINESS_CATEGORIES, BUSINESS_LOCATIONS } from "@/lib/businessVocab";
import { createOpportunity, fetchOpportunityPage } from "@/lib/api/opportunities";
import { Pagination } from "@/components/Pagination";
import { toast } from "@/lib/toast";
import { Empty } from "@/pages/app/network/NetworkCard";
import { EmptyState } from "@/components/app/PageHeader";
import { StatusPill } from "./shared";
import { ENGAGEMENT_SHORT, SELECT_CLASS, placeLine, timeAgo } from "./format";
import { composeDetail } from "./postFormat";
import { OpportunityPane } from "./OpportunityDetail";

// The board. Three views of the same list, each one tab:
//   open    — everything still taking replies (anyone's, yours included)
//   mine    — what you posted, any status
//   working — what you replied to or are on the project of ("Your replies")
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
    title: "You haven't replied to anything yet",
    body: "When you offer your business on a post, it shows here with where it stands.",
  },
};

// Filled-in posts a member can start from. Picking one fills every box, which
// shows what each question is asking far better than a hint would. Tester
// feedback (Dec 2026): left with one "Details" box, people wrote a single
// sentence and picked their OWN industry as the category.
const EXAMPLES = [
  {
    label: "Packaging supplier",
    title: "Packaging supplier for a new skincare range",
    category: "Manufacturing",
    about: "We make handmade skincare in Puchong and sell online and through 30 pharmacies.",
    project: "We're launching a 12-product range in March and our current boxes can't keep up.",
    need: "Printed folding cartons for 12 products, about 3,000 of each to start, then monthly reorders.",
    location: "Puchong",
    workMode: "",
    engagement: "ongoing",
    timing: "First order by mid-February",
    requirements: "Food- or cosmetic-grade printing",
    budget: "RM 0.80 – 1.20 per box",
  },
  {
    label: "Accountant",
    title: "Accountant for our yearly tax filing",
    category: "Accounting & Tax",
    about: "A 6-person bakery in Petaling Jaya, open since 2021.",
    project: "We've only ever done our own books and this is our first year as a Sdn Bhd.",
    need: "Prepare our accounts and file our company tax return for this year.",
    location: "Petaling Jaya",
    workMode: "either",
    engagement: "one_off",
    timing: "Before March",
    requirements: "Chartered accountant (MIA)",
    budget: "RM 3,000",
  },
  {
    label: "Office catering",
    title: "Caterer for our weekly team lunch",
    category: "Food & Beverage",
    about: "A 40-person software company in Cyberjaya.",
    project: "We're bringing everyone into the office on Fridays from January.",
    need: "Lunch for about 40 people every Friday, delivered and set up by 12.30pm.",
    location: "Cyberjaya",
    workMode: "onsite",
    engagement: "ongoing",
    timing: "From January",
    requirements: "Halal certified, with vegetarian options",
    budget: "RM 25 – 30 per pax",
  },
];

const isExample = (form) =>
  EXAMPLES.some((ex) => ex.title === form.title.trim() || ex.need === form.need.trim());

const BLANK = {
  title: "",
  category: "",
  about: "",
  project: "",
  need: "",
  location: "",
  workMode: "",
  engagement: "",
  timing: "",
  requirements: "",
  budget: "",
};

// One part of the form, headed with the same words the post will show, so
// writing a post looks like the post you'll get.
function FormSection({ title, hint, children }) {
  return (
    <section className="space-y-2">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</div>
        {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
      </div>
      {children}
    </section>
  );
}

// A small set of buttons for a one-of-few choice. Clicking the chosen one
// again clears it: every fact is optional.
function Choice({ label, value, options, onChange }) {
  return (
    <div className="space-y-1">
      <span className="block text-xs text-muted-foreground">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(value === v ? "" : v)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              value === v
                ? "border-foreground bg-foreground text-background"
                : "border-border text-foreground hover:border-foreground/30",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function PostOpportunityDialog({ open, onOpenChange }) {
  const navigate = useNavigate();
  const { business, refreshAccount } = useAuth();
  const blocked = useBlocked();
  const [form, setForm] = useState(() => ({ ...BLANK, ...(business && readDraft(business.id, "post")) }));
  const [saving, setSaving] = useState(false);
  useKeptDraft({
    businessId: business?.id,
    name: "post",
    kind: "post",
    value: form,
    started: `${form.title}${form.need}`.trim().length >= 10 && !isExample(form),
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setValue = (key) => (v) => setForm((f) => ({ ...f, [key]: v }));

  async function submit() {
    if (!form.title.trim() || !form.need.trim()) {
      toast.error("Say what you're looking for and what you need");
      return;
    }
    // An example is a starting point, not a post.
    if (isExample(form)) {
      toast.error("Change the example to your own details first");
      return;
    }
    setSaving(true);
    try {
      const created = await createOpportunity({
        title: form.title.trim(),
        category: form.category,
        detail: composeDetail(form),
        location: form.location,
        workMode: form.workMode,
        engagement: form.engagement,
        timing: form.timing.trim(),
        requirements: form.requirements.trim(),
        budget: form.budget.trim(),
      });
      clearDraft(business.id, "post");
      refreshAccount();
      toast.success("Posted. Businesses that can help will reply here.");
      onOpenChange(false);
      setForm(BLANK);
      navigate(`/app/opportunities/${created.id}`);
    } catch (err) {
      if (err.requiresVerification || err.requiredMembershipTier) {
        blocked.explain(err, { kept: saveDraft(business.id, "post", form) });
      } else {
        toast.error(err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-sm:inset-0 max-sm:flex max-sm:h-[100dvh] max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:flex-col max-sm:rounded-none sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Post what your business needs</DialogTitle>
          <DialogDescription>
            Laid out the way businesses will read it. Only the headline and what you need are required.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 overflow-y-auto pr-1 max-sm:min-h-0 max-sm:flex-1 sm:max-h-[68vh]">
          <div>
            <div className="text-xs font-medium text-muted-foreground">
              Not sure what to write? Start from an example:
            </div>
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

          <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
            <label className="block space-y-1">
              <span className="block text-sm font-medium text-foreground">What are you looking for?</span>
              <Input
                autoFocus
                value={form.title}
                onChange={set("title")}
                maxLength={80}
                placeholder="e.g. Packaging supplier for a new skincare range"
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-sm font-medium text-foreground">What kind of business?</span>
              <select className={`${SELECT_CLASS} w-full`} value={form.category} onChange={set("category")}>
                <option value="">Not sure / any</option>
                {BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <FormSection title="Who we are" hint="One line about your business.">
            <Textarea
              value={form.about}
              onChange={set("about")}
              maxLength={300}
              rows={2}
              placeholder="e.g. We sell handmade skincare online."
            />
          </FormSection>

          <FormSection title="What we're working on" hint="The project or situation behind this. Optional.">
            <Textarea
              value={form.project}
              onChange={set("project")}
              maxLength={600}
              rows={2}
              placeholder="e.g. We're launching a new range of 12 products in March."
            />
          </FormSection>

          <FormSection title="What we need">
            <Textarea
              value={form.need}
              onChange={set("need")}
              maxLength={1000}
              rows={3}
              placeholder="e.g. Photos of 12 products on a clean background, plus a few for ads."
            />
          </FormSection>

          <FormSection title="Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="block text-xs text-muted-foreground">Where is the work?</span>
                <select className={`${SELECT_CLASS} w-full`} value={form.location} onChange={set("location")}>
                  <option value="">Anywhere</option>
                  {BUSINESS_LOCATIONS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <Choice
                label="On-site or remote?"
                value={form.workMode}
                onChange={setValue("workMode")}
                options={[
                  ["onsite", "On-site"],
                  ["remote", "Remote"],
                  ["either", "Either"],
                ]}
              />
              <Choice
                label="How long?"
                value={form.engagement}
                onChange={setValue("engagement")}
                options={[
                  ["one_off", "One-off project"],
                  ["ongoing", "Ongoing"],
                ]}
              />
              <label className="block space-y-1">
                <span className="block text-xs text-muted-foreground">When?</span>
                <Input value={form.timing} onChange={set("timing")} maxLength={60} placeholder="e.g. Within 2 weeks" />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="block text-xs text-muted-foreground">Must have (optional)</span>
                <Input
                  value={form.requirements}
                  onChange={set("requirements")}
                  maxLength={300}
                  placeholder="e.g. Halal certified, CIDB G5, HRD Corp registered"
                />
              </label>
            </div>
          </FormSection>

          <FormSection title="Budget">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="max-w-xs"
                value={form.budget}
                onChange={set("budget")}
                maxLength={60}
                placeholder="e.g. RM 5,000 – 8,000, or RM 40 per pax"
              />
              <button
                type="button"
                onClick={() => setValue("budget")("Open to quotes")}
                className="rounded-full border border-border px-3 py-1 text-xs text-foreground hover:border-foreground/30"
              >
                Open to quotes
              </button>
            </div>
          </FormSection>
        </div>

        <DialogFooter className="max-sm:flex-row max-sm:rounded-none max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button className="max-sm:h-11 max-sm:flex-1" onClick={submit} disabled={saving}>
            {saving ? "Posting…" : "Post"}
          </Button>
        </DialogFooter>
        {blocked.dialog}
      </DialogContent>
    </Dialog>
  );
}

// ── The board: list on the left, the chosen post on the right ──────────────
//
// The chosen post is in the URL (/app/opportunities/:id), so a link from a
// notification opens the board with that post selected. On a phone the two
// panes can't sit side by side: no id shows the list, an id shows the post.
// Laid out like LinkedIn Jobs: rich rows on the left, the post beside them.

function Chip({ children, strong }) {
  return (
    <span
      className={cn(
        "whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px]",
        strong ? "border-foreground/20 font-medium text-foreground" : "border-border text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

// What a row needs you to know. On the board: whether it's yours, whether you
// replied, whether it fits you. On your posts and your replies: what happens
// next, which is the only thing those tabs are for.
function StateChips({ item, matches, tab }) {
  if (tab === "mine") {
    if (item.status === "open") {
      return item.replyCount > 0 ? (
        <Chip strong>
          {item.replyCount} {item.replyCount === 1 ? "reply" : "replies"} · choose one
        </Chip>
      ) : (
        <Chip>No replies yet</Chip>
      );
    }
    if (item.status === "in_progress") return <Chip strong>Chosen · mark completed when done</Chip>;
    return <StatusPill status={item.status} />;
  }
  if (tab === "working") {
    if (item.myReplyStatus === "picked") {
      return <Chip strong>{item.status === "completed" ? "Completed" : "You were chosen"}</Chip>;
    }
    if (item.myReplyStatus === "pending") {
      return item.status === "open" ? <Chip>Waiting to hear from them</Chip> : <Chip>Not chosen</Chip>;
    }
    return <StatusPill status={item.status} />;
  }
  return (
    <>
      {item.status !== "open" && <StatusPill status={item.status} />}
      {item.isPoster && <Chip strong>Yours</Chip>}
      {item.myReplyStatus === "picked" && <Chip strong>You were chosen</Chip>}
      {item.myReplyStatus === "pending" && <Chip>You replied</Chip>}
      {matches && !item.isPoster && !item.myReplyStatus && <Chip strong>Matches your services</Chip>}
    </>
  );
}

function LogoTile({ business, className }) {
  return (
    <BusinessLogo
      business={business}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg bg-foreground text-sm font-semibold text-background",
        className,
      )}
    >
      {business.name.charAt(0)}
    </BusinessLogo>
  );
}

// Everything you need to decide whether to open it.
// `selected` is "chosen" (in the URL), "shown" (the first post, which only the
// desktop pane displays unasked) or false.
function SplitRow({ item, to, replace, selected, matches, tab, onOpen }) {
  return (
    <Link
      to={to}
      replace={replace}
      state={{ fromBoard: true }}
      onClick={onOpen}
      aria-current={selected === "chosen" ? "true" : undefined}
      className={cn(
        "flex gap-3 border-b border-l-2 border-b-border px-4 py-3.5 transition-colors",
        selected === "chosen" && "border-l-foreground bg-secondary",
        selected === "shown" && "border-l-transparent hover:bg-secondary/60 lg:border-l-foreground lg:bg-secondary",
        !selected && "border-l-transparent hover:bg-secondary/60",
      )}
    >
      <LogoTile business={item.postedBy} className="h-10 w-10" />
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground">{item.title}</div>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <span className="truncate">{item.postedBy.name}</span>
          <VerificationBadge verificationLevel={item.postedBy.verificationLevel} size="inline" markOnly />
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="truncate">
            {[placeLine(item, { short: true }), ENGAGEMENT_SHORT[item.engagement]].filter(Boolean).join(" · ") ||
              [item.category, item.postedBy.location].filter(Boolean).join(" · ")}
          </span>
          <span className="ml-auto shrink-0">{timeAgo(item.lastActivityAt)}</span>
          <span className="inline-flex shrink-0 items-center gap-1" aria-label={`${item.replyCount} replies`}>
            <MessageSquare className="h-3.5 w-3.5" /> {item.replyCount}
          </span>
        </div>
        {item.budget && <div className="mt-1 text-xs font-medium text-foreground">{item.budget}</div>}
        {(tab !== "open" || item.status !== "open" || item.isPoster || item.myReplyStatus || matches) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <StateChips item={item} matches={matches} tab={tab} />
          </div>
        )}
      </div>
    </Link>
  );
}

const PAGE_SIZE = 20;

// A filter as a pill on phones: the native picker opens as the phone's own
// sheet. Filled in when it's set, so you can see at a glance what's applied.
function PillSelect({ label, value, onChange, all, options }) {
  return (
    <label className="relative shrink-0">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "h-9 appearance-none rounded-full border pr-8 pl-3.5 text-sm font-medium outline-none",
          value ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground",
        )}
      >
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <ChevronDown
        className={cn(
          "pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2",
          value ? "text-background" : "text-muted-foreground",
        )}
      />
    </label>
  );
}

// On a phone the list and a post are separate screens. Coming back from a
// post should land where you were in the list, as LinkedIn's does, not at the
// top: remember the scroll position when a row is opened.
const SCROLL_KEY = "abri.opportunities.scroll";
function rememberListScroll(qs) {
  sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ qs, y: window.scrollY }));
}

// Prev / next and where you are, for the top of the list where the full
// numbered pager wouldn't fit beside the count.
function CompactPager({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;
  const btn =
    "flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-35";
  return (
    <nav aria-label="Pages" className="flex items-center gap-1 text-xs text-muted-foreground">
      <button
        type="button"
        className={btn}
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="tabular-nums">
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        className={btn}
        aria-label="Next page"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
}

function Opportunities() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { business: myBusiness } = useAuth();
  const [searchParams] = useSearchParams();
  const requested = searchParams.get("tab");
  const tab = TABS.includes(requested) ? requested : "open";
  const category = searchParams.get("category") ?? "";
  const location = searchParams.get("location") ?? "";
  const q = searchParams.get("q") ?? "";
  const page = Math.max(Number(searchParams.get("page")) || 1, 1);

  // Keyed by the query it answers, so a tab, filter, search or page change
  // reads as loading until its own result lands.
  const queryKey = `${tab}|${category}|${location}|${q}|${page}`;
  const [result, setResult] = useState({
    key: null,
    items: null,
    total: 0,
    error: null,
  });
  // ?post=1 (the Home page's "Post what you need") opens the dialog on arrival.
  const [posting, setPosting] = useState(searchParams.get("post") === "1");

  useEffect(() => {
    let cancelled = false;
    fetchOpportunityPage({
      view: tab,
      category,
      location,
      q,
      page,
      pageSize: PAGE_SIZE,
    })
      .then(
        (d) =>
          !cancelled &&
          setResult({
            key: queryKey,
            items: d.opportunities,
            total: d.total ?? 0,
            error: null,
          }),
      )
      .catch(
        (err) =>
          !cancelled &&
          setResult({
            key: queryKey,
            items: null,
            total: 0,
            error: err.message,
          }),
      );
    return () => {
      cancelled = true;
    };
  }, [tab, category, location, q, page, queryKey]);

  const current = result.key === queryKey ? result : { items: null, total: 0, error: null };
  const { items, total, error } = current;
  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);

  // The query string every board link carries, so tab, filter, search and
  // page all stick while you move between posts.
  const queryString = (v) => {
    const s = new URLSearchParams(
      Object.entries({
        tab: v.tab === "open" ? "" : v.tab,
        category: v.category,
        location: v.location,
        q: v.q,
        page: v.page > 1 ? String(v.page) : "",
      }).filter(([, x]) => x),
    );
    return s.size ? `?${s}` : "";
  };
  const qs = queryString({ tab, category, location, q, page });

  // A new tab, filter, search or page is a new list, so it clears the chosen
  // post. Anything but a page change starts again from page 1.
  function update(next) {
    const merged = {
      tab,
      category,
      location,
      q,
      page: "page" in next ? next.page : 1,
      ...next,
    };
    navigate(`/app/opportunities${queryString(merged)}`, { replace: true });
  }

  // Search as you type, once typing pauses.
  const [draft, setDraft] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => {
      if (draft.trim() !== q) update({ q: draft.trim() });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on typing only
  }, [draft]);

  // Back on the list (phone): return to where you were.
  useEffect(() => {
    if (id || !items) return;
    const saved = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || "null");
    if (saved?.qs === qs) window.scrollTo(0, saved.y);
    sessionStorage.removeItem(SCROLL_KEY);
  }, [id, items, qs]);

  // A reply or a pick in the pane updates its row without a refetch.
  function patchRow(o) {
    setResult((r) =>
      r.items
        ? {
            ...r,
            items: r.items.map((i) =>
              i.id === o.id
                ? {
                    ...i,
                    status: o.status,
                    replyCount: o.replyCount ?? i.replyCount,
                    myReplyStatus: o.myReply?.status ?? null,
                  }
                : i,
            ),
          }
        : r,
    );
  }

  const matches = (item) => Boolean(myBusiness?.category) && item.category === myBusiness.category;
  // On a wide screen the first post shows straight away; on a phone only a
  // chosen one does, so the list stays the first thing you see.
  const selectedId = id ?? items?.[0]?.id ?? null;
  const rowProps = (item) => ({
    item,
    to: `/app/opportunities/${item.id}${qs}`,
    onOpen: () => !id && rememberListScroll(qs),
    // Moving between posts replaces, so Back leaves the board rather than
    // stepping back through every post you glanced at.
    replace: Boolean(id),
    selected: item.id !== selectedId ? false : id ? "chosen" : "shown",
  });

  const list = items?.map((item) => <SplitRow key={item.id} {...rowProps(item)} matches={matches(item)} tab={tab} />);

  return (
    // On a wide screen the board is exactly the window's height below the top
    // bar: the list and the post scroll inside it, the page never does.
    <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:flex lg:h-[calc(100dvh-3.5rem)] lg:flex-col lg:py-5">
      <div className={cn(id && "hidden lg:block")}>
        <div className="flex items-center gap-2 lg:gap-3">
          <h1 className="sr-only text-2xl font-semibold tracking-tight text-foreground lg:not-sr-only lg:mr-2">
            Opportunities
          </h1>
          <label className="relative min-w-0 flex-1 lg:w-80 lg:flex-none">
            <span className="sr-only">Search opportunities</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Search opportunities"
              className="h-10 rounded-full pl-9 lg:h-9 lg:rounded-lg lg:pl-8"
            />
          </label>
          <Button className="hidden lg:ml-auto lg:inline-flex" onClick={() => setPosting(true)}>
            <Plus className="h-4 w-4" /> Post what you need
          </Button>
          <Button
            size="icon"
            className="h-10 w-10 shrink-0 rounded-full lg:hidden"
            aria-label="Post what you need"
            onClick={() => setPosting(true)}
          >
            <Plus className="h-5 w-5" />
          </Button>
        </div>

        {/* Phone: one row of pills that scrolls sideways, like LinkedIn's
            filters, instead of a tab bar and two full-width dropdowns. */}
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
          {[
            ["open", "Open"],
            ["mine", "Your posts"],
            ["working", "Your replies"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => update({ tab: value })}
              className={cn(
                "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium",
                tab === value
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card text-foreground",
              )}
            >
              {label}
            </button>
          ))}
          <span aria-hidden className="my-1.5 w-px shrink-0 bg-border" />
          <PillSelect label="Category" value={category} onChange={(v) => update({ category: v })} all="All categories" options={BUSINESS_CATEGORIES} />
          <PillSelect label="Location" value={location} onChange={(v) => update({ location: v })} all="All locations" options={BUSINESS_LOCATIONS} />
        </div>

        <div className="mt-3 hidden flex-wrap items-center gap-3 lg:flex">
          <Tabs value={tab} onValueChange={(v) => update({ tab: v })}>
            <TabsList>
              <TabsTrigger value="open">Open</TabsTrigger>
              <TabsTrigger value="mine">Your posts</TabsTrigger>
              <TabsTrigger value="working">Your replies</TabsTrigger>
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
          <select
            aria-label="Filter by location"
            className={SELECT_CLASS}
            value={location}
            onChange={(e) => update({ location: e.target.value })}
          >
            <option value="">All locations</option>
            {BUSINESS_LOCATIONS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <Empty>Couldn&rsquo;t load opportunities. {error}</Empty>
      ) : items === null ? (
        <Empty>Loading…</Empty>
      ) : items.length === 0 && !id ? (
        <EmptyState
          title={
            q
              ? `Nothing matches “${q}”`
              : category || location
                ? `Nothing in ${[category, location].filter(Boolean).join(" in ")} yet`
                : EMPTY_COPY[tab].title
          }
          action={
            tab !== "working" && (
              <Button size="sm" onClick={() => setPosting(true)}>
                Post what you need
              </Button>
            )
          }
        >
          {q
            ? "Try other words, or post what you need."
            : category || location
              ? "Try another filter, or post what you need."
              : EMPTY_COPY[tab].body}
        </EmptyState>
      ) : (
        <div className="lg:mt-4 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[400px_minmax(0,1fr)] lg:overflow-hidden lg:rounded-2xl lg:border lg:border-border lg:bg-card">
          <div
            key={queryKey}
            className={cn(
              "-mx-4 mt-3 border-y border-border bg-card sm:mx-0 sm:overflow-hidden sm:rounded-2xl sm:border lg:mt-0 lg:h-full lg:overflow-y-auto lg:rounded-none lg:border-0 lg:border-r",
              id && "hidden lg:block",
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border bg-card/95 px-4 py-2 backdrop-blur lg:sticky lg:top-0 lg:z-[1]">
              <span className="text-xs text-muted-foreground tabular-nums">
                {total === 0
                  ? "No posts"
                  : totalPages > 1
                    ? `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total}`
                    : `${total} ${total === 1 ? "post" : "posts"}`}
                {q && ` for “${q}”`}
              </span>
              <CompactPager page={page} totalPages={totalPages} onChange={(n) => update({ page: n })} />
            </div>
            {list}
            <Pagination className="py-4" page={page} totalPages={totalPages} onChange={(n) => update({ page: n })} />
          </div>

          <div
            key={selectedId}
            className={cn("lg:h-full lg:overflow-y-auto lg:px-8 lg:py-7", !id && "hidden lg:block")}
          >
            {selectedId && (
              <OpportunityPane id={selectedId} onChanged={patchRow} backTo={`/app/opportunities${qs}`} />
            )}
          </div>
        </div>
      )}

      <PostOpportunityDialog open={posting} onOpenChange={setPosting} />
    </div>
  );
}

export { Opportunities };
