import { Card } from "@/pages/app/Card";
import { Link, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import {
  Pencil,
  MapPin,
  Building2,
  Briefcase,
  Check,
  Gem,
} from "lucide-react";
import {
  PortfolioList,
} from "@/components/business/PortfolioList";
import { VerificationTimeline } from "@/components/business/VerificationTimeline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AppVerificationBadge } from "@/components/badge/AppVerificationBadge";
import { EndorsementBadge } from "@/components/badge/EndorsementBadge";
import { LockedFeature } from "@/components/app/LockedFeature";
import { useAuth } from "@/context/AuthContext";
import { updateMyBusiness, fetchBusinesses, uploadMyLogo, removeMyLogo } from "@/lib/api/businesses";
import { BusinessLogo } from "@/components/business/BusinessLogo";
import { updateMe, uploadMyImage, removeMyImage } from "@/lib/api/auth";
import { ImagePositioner } from "@/components/app/ImagePositioner";
import { API_URL } from "@/lib/api/client";
import { PersonPhoto } from "@/components/app/PersonPhoto";
import { proposePortfolioEntry } from "@/lib/api/portfolio";
import { ReviewsSection } from "@/components/business/ReviewsSection";
import { linkClass } from "@/lib/contactDisplay";
import { membershipTierAllows } from "@/lib/membershipTiers";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { AtSign, Clock, FileText, Globe, ImagePlus, ListChecks, Mail, Phone } from "lucide-react";
import { fetchServiceCatalogue } from "@/lib/api/serviceCatalogue";
import { CLAIMED } from "@/lib/verificationLevels";
import { SectionLayout, PageFrame } from "@/components/app/SectionLayout";

function formatMemberSince(iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

// The fields the Contact card's editor edits, and the empty-string default
// each one resets to. All are nullable, so "" is what an unset field looks
// like in an input — and "" is also what the server reads as "clear it", which
// makes the round trip symmetrical.
const CONTACT_FIELDS = [
  "phone",
  "whatsapp",
  "email",
  "website",
  "linkedin",
  "facebook",
  "instagram",
  "tiktok",
  "address",
  "openingHours",
];

// The social links, in the order the card shows them. A handle is enough
// except on LinkedIn (the server says why: backend lib/contactFields.js).
const SOCIAL_INPUTS = [
  ["linkedin", "LinkedIn", "linkedin.com/company/your-company"],
  ["facebook", "Facebook", "facebook.com/yourpage or @yourpage"],
  ["instagram", "Instagram", "@yourcompany"],
  ["tiktok", "TikTok", "@yourcompany"],
];

// The services picker — the half of this page the directory and the portfolio
// both depend on.
//
// WHY THIS IS NOT A TEXT INPUT ANY MORE. It was one comma-separated field, and
// that made every service a unique string: "SSM filings", "SSM filing" and
// "ssm  filings" are three values no query can join. Category and location were
// closed for exactly this reason (see lib/businessVocab.js) because the
// directory filters on them by equality; services were left behind. Picking
// from a list is what turns this field into something the service browse can
// filter on and something a portfolio entry can be credited against.
//
// CUSTOM SERVICES SURVIVE, deliberately — see backend/src/lib/serviceVocab.js.
// A closed list would be a claim that we can name every professional service in
// the Klang Valley. What the split buys is honesty about which ones match: the
// catalogue ones do, a typed one is shown and searched but routed by nothing,
// and the UI says so rather than letting an owner think they are covered.
// Log work with another business.
//
// THE COUNTERPARTY IS PICKED, NEVER TYPED. A portfolio entry is a claim about a
// specific business that has to reach that business's Inbox to be confirmed —
// a typed name has nobody to send it to. This searches the directory and
// submits an id, which is also why an unclaimed listing cannot be chosen: the
// server refuses one (nobody there could ever confirm) and offering it here
// would produce a failure the member could not have predicted.
function LogWorkDialog({ business, onSaved }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [target, setTarget] = useState(null);
  const [catalogue, setCatalogue] = useState(null);
  const [service, setService] = useState("");
  const [note, setNote] = useState("");
  const [month, setMonth] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  function reset() {
    setQuery("");
    setResults([]);
    setTarget(null);
    setService("");
    setNote("");
    setMonth(new Date().toISOString().slice(0, 7));
    setError(null);
  }

  function onOpenChange(next) {
    setOpen(next);
    if (next) reset();
  }

  // The service list follows the TARGET's category, not the member's own. The
  // work was delivered by whoever did it, and logging "SST advisory" against a
  // law firm because the logger is an accountant would put a service on their
  // profile they do not offer.
  // Stores the category alongside the list rather than clearing it on target
  // change. Clearing meant a synchronous setState in the effect body — the
  // cascading-render pattern react-hooks/set-state-in-effect flags — and the
  // stored key does the same job better: a list fetched for a previous target
  // is simply not `forCategory`, so it is never rendered against the new one.
  useEffect(() => {
    if (!target) return undefined;
    let live = true;
    fetchServiceCatalogue(target.category)
      .then(
        (data) =>
          live && setCatalogue({ forCategory: target.category, ...data }),
      )
      .catch(
        () =>
          live && setCatalogue({ forCategory: target.category, services: [] }),
      );
    return () => {
      live = false;
    };
  }, [target]);

  const catalogueReady = target && catalogue?.forCategory === target.category;

  async function search(value) {
    setQuery(value);
    setTarget(null);
    if (value.trim().length < 2) {
      setResults([]);
      return;
    }
    try {
      const rows = await fetchBusinesses({ search: value.trim(), limit: 8 });
      setResults(
        rows
          .filter((b) => b.id !== business.id && b.verificationLevel !== "L0")
          .slice(0, 6),
      );
    } catch {
      setResults([]);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await proposePortfolioEntry({
        businessId: target.id,
        service: service || undefined,
        note: note.trim() || undefined,
        // The server floors this to the first of the month; sending a day at
        // all is an artefact of <input type="month"> needing one to parse.
        occurredOn: `${month}-01T00:00:00.000Z`,
      });
      await onSaved();
      toast.success(`Sent to ${target.name} to confirm`, {
        description: "It appears on both profiles once they agree.",
      });
      setOpen(false);
    } catch (err) {
      setError(err.message ?? "Couldn't log that.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Briefcase className="h-3.5 w-3.5" /> Log work
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Log work with another business</DialogTitle>
          <DialogDescription>
            They have to confirm it before it appears on either profile.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              Who did you work with?
            </label>
            {target ? (
              <div className="mt-2 flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <span className="text-sm text-foreground">
                  {target.name}
                  <span className="text-muted-foreground">
                    {" "}
                    · {target.category}
                  </span>
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => setTarget(null)}
                >
                  Change
                </Button>
              </div>
            ) : (
              <>
                <Input
                  className="mt-2"
                  placeholder="Search the directory"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {results.length > 0 && (
                  <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
                    {results.map((b) => (
                      <li key={b.id}>
                        <button
                          type="button"
                          onClick={() => setTarget(b)}
                          className="w-full px-3 py-2 text-left text-sm hover:bg-secondary"
                        >
                          {b.name}
                          <span className="text-muted-foreground">
                            {" "}
                            · {b.category}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>

          <div>
            <label className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              When
            </label>
            <Input
              type="month"
              className="mt-2"
              value={month}
              max={new Date().toISOString().slice(0, 7)}
              onChange={(e) => setMonth(e.target.value)}
            />
            {/* Said plainly, because a member who expects day precision will
                otherwise think the field is broken. */}
            <p className="mt-1 text-xs text-muted-foreground">
              Month is enough — nobody remembers the day, and pretending
              otherwise invites arguments about it.
            </p>
          </div>

          <div>
            <label className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              What was the work?
            </label>
            {!target ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Pick a business first.
              </p>
            ) : !catalogueReady ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Loading services…
              </p>
            ) : (
              <>
                <div className="mt-2 flex flex-wrap gap-2">
                  {catalogue.services.map((sv) => (
                    <button
                      key={sv}
                      type="button"
                      onClick={() => setService(service === sv ? "" : sv)}
                      aria-pressed={service === sv}
                      className={
                        "rounded-full border px-3 py-1.5 text-[13px] transition-colors " +
                        (service === sv
                          ? "border-foreground bg-foreground text-background"
                          : "border-border text-muted-foreground hover:text-foreground")
                      }
                    >
                      {sv}
                    </button>
                  ))}
                </div>
                {/* Optional, and the consequence of leaving it out is stated
                    rather than left to be discovered — a entry with no
                    service is real but appears in no aggregate. */}
                <p className="mt-2 text-xs text-muted-foreground">
                  Optional. Without one this still counts as work you did
                  together, but it won&rsquo;t appear under any service on their
                  profile.
                </p>
              </>
            )}
          </div>

          <div>
            <label className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              Note (optional)
            </label>
            <Textarea
              className="mt-2"
              rows={2}
              maxLength={280}
              placeholder="One line, so the two of you can tell it apart later."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!target || saving}>
            {saving ? "Sending…" : "Send to confirm"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// The owner's own Portfolio, plus the thing only they can see: which of
// the services they CLAIM has anybody actually confirmed.
//
// THAT SECOND HALF IS THE POINT OF THIS PANEL. A business can tick every
// service in its category and nothing checks it — this is the only surface in
// the product that shows the owner the gap between what they advertise and
// what a counterparty has stood behind. Shown to the owner alone, and framed
// as something to go and collect rather than as a failing: an unconfirmed
// service is not a lie, it is just unevidenced.
function OwnPortfolio({ business, onChanged }) {
  const entries = business.entries ?? [];
  const summary = business.portfolioSummary ?? {
    total: 0,
    services: [],
  };
  const confirmedServices = new Set(summary.services.map((s) => s.service));
  const claimed = business.services ?? [];

  return (
    <div className="rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Past work
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Only work the other business has confirmed is shown to visitors.
          </p>
        </div>
        <LogWorkDialog business={business} onSaved={onChanged} />
      </div>

      {entries.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Nothing yet. Add a job you did with another business. Once they
          confirm it, it shows on both your profiles.
        </p>
      ) : (
        <PortfolioList
          entries={entries}
          businessId={business.id}
          limit={6}
          className="mt-4"
        />
      )}

      {claimed.length > 0 && (
        <div className="mt-6 border-t border-border pt-4">
          <div className="flex items-center gap-1.5 text-xs font-medium tracking-wider text-muted-foreground uppercase">
            <Gem className="h-3.5 w-3.5" />
            Your services
          </div>
          {/* Every service is a normal tag: it's on your profile either way.
              A yellow tag with a tick means a business you worked with has
              confirmed it. Only you see this list. */}
          <ul className="mt-3 flex flex-wrap gap-2">
            {[...claimed]
              .sort((x, y) => Number(confirmedServices.has(y)) - Number(confirmedServices.has(x)))
              .map((sv) => {
                const backed = confirmedServices.has(sv);
                return (
                  <li
                    key={sv}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px]",
                      backed ? "bg-yellow font-medium text-yellow-ink" : "bg-secondary text-foreground",
                    )}
                  >
                    {backed && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    {sv}
                  </li>
                );
              })}
          </ul>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-yellow text-yellow-ink">
              <Check className="h-2.5 w-2.5" strokeWidth={3} />
            </span>
            Confirmed by a business you worked with. Log past work to get yours confirmed.
          </p>
        </div>
      )}
    </div>
  );
}


function ServicePicker({ category, selected, onChange }) {
  const [catalogue, setCatalogue] = useState(null);
  const [custom, setCustom] = useState("");
  const [showOthers, setShowOthers] = useState(false);

  useEffect(() => {
    let live = true;
    fetchServiceCatalogue(category)
      .then((data) => live && setCatalogue(data))
      .catch(() => live && setCatalogue({ services: [], others: [] }));
    return () => {
      live = false;
    };
  }, [category]);

  const canonical = new Set([
    ...(catalogue?.services ?? []),
    ...(catalogue?.others ?? []).flatMap((o) => o.services),
  ]);
  // Anything selected that the catalogue does not know about. Listed
  // separately so it is visible that it is different, not hidden among the
  // chips that do match.
  const customSelected = selected.filter((s) => !canonical.has(s));

  function toggle(service) {
    onChange(
      selected.includes(service)
        ? selected.filter((s) => s !== service)
        : [...selected, service],
    );
  }

  function addCustom() {
    const value = custom.trim();
    if (!value) return;
    // Case-insensitive, because the server canonicalises on write and a member
    // who types a catalogue service in lower case should see the chip they
    // already have light up rather than get a second one.
    const existing = [...canonical, ...selected].find(
      (s) => s.toLowerCase() === value.toLowerCase(),
    );
    if (existing) {
      if (!selected.includes(existing)) onChange([...selected, existing]);
    } else {
      onChange([...selected, value]);
    }
    setCustom("");
  }

  function Chip({ service }) {
    const on = selected.includes(service);
    return (
      <button
        type="button"
        onClick={() => toggle(service)}
        aria-pressed={on}
        className={
          "rounded-full border px-3 py-1.5 text-[13px] transition-colors " +
          (on
            ? "border-foreground bg-foreground text-background"
            : "border-border text-muted-foreground hover:text-foreground")
        }
      >
        {service}
      </button>
    );
  }

  return (
    <div>
      <label className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
        Services
      </label>
      <p className="mt-1 text-xs text-muted-foreground">
        Pick what you actually do. These are what the directory uses to put
        you in front of somebody searching, and what work gets credited
        against on your portfolio.
      </p>

      {catalogue === null ? (
        <p className="mt-3 text-sm text-muted-foreground">Loading services…</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {catalogue.services.map((s) => (
              <Chip key={s} service={s} />
            ))}
          </div>

          {/* Behind a toggle, not hidden: an accounting firm that genuinely
              does payroll-software integration should be able to say so, but
              showing forty chips from four categories by default would bury
              the twelve that fit. */}
          {catalogue.others?.length > 0 && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setShowOthers((v) => !v)}
                className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                {showOthers ? "Hide" : "Show"} services from other categories
              </button>
              {showOthers &&
                catalogue.others.map((group) => (
                  <div key={group.category} className="mt-3">
                    <div className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                      {group.category}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {group.services.map((s) => (
                        <Chip key={s} service={s} />
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          )}

          {customSelected.length > 0 && (
            <div className="mt-4">
              <div className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                Your own
              </div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {customSelected.map((s) => (
                  <Chip key={s} service={s} />
                ))}
              </div>
              {/* Said plainly rather than left to be discovered. An owner who
                  thinks a typed service makes them findable is worse off than
                  one who knows it does not. */}
              <p className="mt-2 text-xs text-muted-foreground">
                Shown on your profile, but nobody can search or confirm work
                against these — pick from the list above where one fits.
              </p>
            </div>
          )}

          <div className="mt-4 flex gap-2">
            <Input
              placeholder="Add your own service"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  // The dialog's save button is the form's default action;
                  // Enter here means "add this chip", never "submit".
                  e.preventDefault();
                  addCustom();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={addCustom}
              disabled={!custom.trim()}
            >
              Add
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

const LABEL = "text-xs font-medium uppercase tracking-wider text-muted-foreground";

function Field({ label, hint, children }) {
  return (
    <div>
      <label className={LABEL}>{label}</label>
      <div className="mt-2">{children}</div>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// An empty field, shown rather than hidden on the owner's own profile: the
// owner is the one person who can fill it, so they should see the gap.
function NotAdded({ children = "Not added" }) {
  return <span className="text-sm text-muted-foreground/70 italic">{children}</span>;
}

// One labelled value in an owner's card: the label above, the value or
// NotAdded below.
function Detail({ label, children, empty, emptyText, className = "" }) {
  return (
    <div className={className}>
      <div className={LABEL}>{label}</div>
      <div className="mt-1 text-sm break-words text-foreground">{empty ? <NotAdded>{emptyText}</NotAdded> : children}</div>
    </div>
  );
}

// Opens one of the section editors below from anywhere on the page. A window
// event rather than lifted state: the editors live in separate cards and only
// this one checklist ever asks.
const OPEN_EDITOR_EVENT = "abri:open-profile-editor";
function openEditor(key) {
  window.dispatchEvent(new CustomEvent(OPEN_EDITOR_EVENT, { detail: key }));
}

// EDIT WHERE YOU READ IT (30 Nov 2026). There used to be one "Edit profile"
// dialog holding every field on the page, and owners couldn't tell which
// card a field belonged to. Now each card has its own Edit button opening an
// editor for just that card's fields, saved on its own.
//
// `load()` gives the form's starting values when it opens; `save(form)` does
// the write. Async on purpose: it awaits the PATCH and then onSaved (the
// account refresh), so the page shows what the server actually stored (it
// normalises: a WhatsApp number comes back as bare digits, a website gains
// its scheme) before the dialog closes. On failure the dialog STAYS OPEN
// with the server's message; never toast success on a rejected write.
// `title` is the dialog's heading ("Edit your name card"), `label` what the
// Edit button is for, for screen readers.
function SectionEditDialog({ title, label, description, load, save, onSaved, children, editorKey }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  function onOpenChange(next) {
    setOpen(next);
    if (next) {
      setForm(load());
      setError(null);
    }
  }

  // The "Still to add" checklist opens this editor directly (openEditor).
  const openRef = useRef(null);
  useEffect(() => {
    openRef.current = onOpenChange;
  });
  useEffect(() => {
    if (!editorKey) return undefined;
    const handler = (e) => e.detail === editorKey && openRef.current(true);
    window.addEventListener(OPEN_EDITOR_EVENT, handler);
    return () => window.removeEventListener(OPEN_EDITOR_EVENT, handler);
  }, [editorKey]);

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      await save(form);
      await onSaved();
      toast.success("Saved");
      setOpen(false);
    } catch (err) {
      setError(err.message ?? "Couldn't save your changes.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" aria-label={`Edit ${label}`}>
            <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
          {children(form, set)}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SectionCard({ title, subtitle, action, children }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

// You, as your ABRI card shows you: the headline of every tap.
// "instagram.com/meridian" from "https://www.instagram.com/meridian/".
function shortUrl(url) {
  return url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
}

// The owner's own contact card. Every field, always, in two groups by who can
// see them, with empty ones marked "Not added" — unlike the public block
// (components/business/ContactDetails.jsx), which shows only what is there.
function OwnContactCard({ business, onSaved }) {
  const { phone, whatsapp, email, website, address, openingHours } = business;
  // The card offers a mobile phone number as WhatsApp when none is set
  // (backend lib/cards.js cardWhatsapp); say so rather than "Not added".
  const mobile = /^(\+?60|0)1\d/.test((phone ?? "").replace(/[\s-]/g, ""));
  return (
    <SectionCard
      title="Contact details"
      subtitle="How people reach you, from your profile and your ABRI card."
      action={<ContactEditor business={business} onSaved={onSaved} />}
    >
      <p className="mt-1 text-sm font-medium text-foreground">Seen by members and anyone you give your card</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        <Detail label="Phone" empty={!phone}>
          <a href={`tel:${(phone ?? "").replace(/\s+/g, "")}`} className={linkClass}>{phone}</a>
        </Detail>
        <Detail
          label="WhatsApp"
          empty={!whatsapp}
          emptyText={mobile ? "Not added (your phone number is used)" : "Not added"}
        >
          <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer noopener" className={linkClass}>
            +{whatsapp}
          </a>
        </Detail>
        <Detail label="Contact email" empty={!email}>
          <a href={`mailto:${email}`} className={linkClass}>{email}</a>
        </Detail>
      </div>

      <p className="mt-6 border-t border-border pt-5 text-sm font-medium text-foreground">Seen by everyone</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        <Detail label="Website" empty={!website}>
          <a href={website} title={website} target="_blank" rel="noreferrer noopener" className={`block truncate ${linkClass}`}>{website && shortUrl(website)}</a>
        </Detail>
        {SOCIAL_INPUTS.map(([key, label]) => (
          <Detail key={key} label={label} empty={!business[key]}>
            <a href={business[key]} title={business[key]} target="_blank" rel="noreferrer noopener" className={`block truncate ${linkClass}`}>
              {business[key] && shortUrl(business[key])}
            </a>
          </Detail>
        ))}
        <Detail label="Address" empty={!address} className="sm:col-span-2">{address}</Detail>
        <Detail label="Opening hours" empty={!openingHours} className="sm:col-span-3">
          <span className="whitespace-pre-line">{openingHours}</span>
        </Detail>
      </div>
    </SectionCard>
  );
}

// Picking a picture opens ImagePositioner to drag it into place; only the
// framed part is uploaded. `kind`: "photo" or "banner". maxBytes matches
// the server's limits (backend/src/lib/accountPhoto.js).
const IMAGE_KINDS = {
  photo: { aspect: 1, round: true, outWidth: 512, minWidth: 64, maxBytes: 1024 * 1024, title: "Position your photo", noun: "Photo" },
  banner: {
    aspect: 2,
    round: false,
    outWidth: 1200,
    minWidth: 600,
    maxBytes: 2 * 1024 * 1024,
    title: "Position your banner",
    description: "Drag to move it, zoom to fill. On narrow phones the sides are trimmed slightly.",
    noun: "Banner",
  },
};

function useImageEditor(kind, onChanged) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const spec = IMAGE_KINDS[kind];

  async function remove() {
    setBusy(true);
    try {
      await removeMyImage(kind);
      await onChanged();
      toast.success(`${spec.noun} removed`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const input = (id) => (
    <input
      id={id}
      type="file"
      accept="image/jpeg,image/png,image/webp,image/avif,image/heic"
      className="peer sr-only"
      disabled={busy}
      onChange={(e) => {
        setFile(e.target.files?.[0] ?? null);
        e.target.value = "";
      }}
    />
  );

  const dialog = (
    <ImagePositioner
      file={file}
      aspect={spec.aspect}
      round={spec.round}
      outWidth={spec.outWidth}
      minWidth={spec.minWidth}
      maxBytes={spec.maxBytes}
      title={spec.title}
      description={spec.description}
      onCancel={() => setFile(null)}
      onSave={async (blob) => {
        await uploadMyImage(kind, blob);
        await onChanged();
        setFile(null);
        toast.success(`${spec.noun} updated`);
      }}
    />
  );

  return { busy, remove, input, dialog };
}

const LINK_CLASS =
  "cursor-pointer rounded text-xs font-medium text-foreground underline-offset-4 peer-focus-visible:ring-2 peer-focus-visible:ring-ring hover:underline";
const REMOVE_CLASS = "text-xs text-muted-foreground underline-offset-4 hover:underline";

// The member's own photo, separate from the business logo at the top of the
// page. The label under each says which is which.
function PhotoEditor({ account, onChanged }) {
  const { busy, remove, input, dialog } = useImageEditor("photo", onChanged);
  return (
    <div className="flex flex-none flex-col items-center gap-1.5">
      <PersonPhoto person={account} className="size-20 bg-foreground text-2xl font-semibold text-background" />
      {input("profile-photo-input")}
      <label htmlFor="profile-photo-input" className={LINK_CLASS}>
        {busy ? "Saving…" : account.photoUrl ? "Change photo" : "Add your photo"}
      </label>
      {account.photoUrl && !busy && (
        <button type="button" onClick={remove} className={REMOVE_CLASS}>
          Remove
        </button>
      )}
      {dialog}
    </div>
  );
}

// The banner across the top of their name card, behind the photo, name and
// role. Without one the card shows the default ABRI yellow.
function BannerEditor({ account, onChanged }) {
  const { busy, remove, input, dialog } = useImageEditor("banner", onChanged);
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">Card banner</p>
      <div className="mt-1.5 aspect-[2/1] w-full max-w-sm overflow-hidden rounded-xl border border-border bg-[#fdf5df] bg-[radial-gradient(120%_120%_at_85%_0%,rgb(251_191_36/0.35),transparent_65%)] dark:bg-[#1f1d18] dark:bg-[radial-gradient(120%_120%_at_85%_0%,rgb(251_191_36/0.20),transparent_65%)]">
        {account.bannerUrl && <img src={`${API_URL}${account.bannerUrl}`} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="mt-2 flex items-center gap-4">
        {input("profile-banner-input")}
        <label htmlFor="profile-banner-input" className={LINK_CLASS}>
          {busy ? "Saving…" : account.bannerUrl ? "Change banner" : "Add a banner"}
        </label>
        {account.bannerUrl && !busy && (
          <button type="button" onClick={remove} className={REMOVE_CLASS}>
            Use the default
          </button>
        )}
      </div>
      {dialog}
    </div>
  );
}

function YouSection({ account, onSaved }) {
  return (
    <SectionCard
      title="Your name card"
      subtitle="The banner, photo, name and role people see first when they tap your ABRI card."
      action={
        <SectionEditDialog
          title="Edit your name card"
          label="your name card"
          description="The name and role people see first when they tap your ABRI card."
          load={() => ({ name: account.name ?? "", role: account.role ?? "" })}
          save={(form) => updateMe({ name: form.name, role: form.role })}
          onSaved={onSaved}
        >
          {(form, set) => (
            <>
              <Field label="Name">
                <Input value={form.name ?? ""} onChange={(e) => set("name", e.target.value)} />
              </Field>
              <Field label="Role">
                <Input
                  placeholder="e.g. Director, Founder, Sales Manager"
                  value={form.role ?? ""}
                  onChange={(e) => set("role", e.target.value)}
                />
              </Field>
            </>
          )}
        </SectionEditDialog>
      }
    >
      <div className="mt-4 flex items-start gap-6">
        <PhotoEditor account={account} onChanged={onSaved} />
        <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2">
          <Detail label="Name" empty={!account.name}>{account.name}</Detail>
          <Detail label="Role" empty={!account.role}>{account.role}</Detail>
        </div>
      </div>
      <div className="mt-6">
        <BannerEditor account={account} onChanged={onSaved} />
      </div>
    </SectionCard>
  );
}

function AboutEditor({ business, onSaved }) {
  return (
    <SectionEditDialog
      title="Edit about your business"
      label="about your business"
      editorKey="about"
      description="What your business does, in your own words. Shown on your public profile and your card."
      load={() => ({ description: business.description ?? "" })}
      save={(form) => updateMyBusiness({ description: form.description ?? "" })}
      onSaved={onSaved}
    >
      {(form, set) => (
        <Textarea rows={6} value={form.description ?? ""} onChange={(e) => set("description", e.target.value)} />
      )}
    </SectionEditDialog>
  );
}

function ServicesEditor({ business, onSaved }) {
  return (
    <SectionEditDialog
      title="Edit services you offer"
      label="services you offer"
      editorKey="services"
      description="What you offer. Members search the directory by these."
      load={() => ({ services: business.services ?? [] })}
      save={(form) => updateMyBusiness({ services: form.services ?? [] })}
      onSaved={onSaved}
    >
      {(form, set) => (
        <ServicePicker
          category={business.category}
          selected={form.services ?? []}
          onChange={(next) => set("services", next)}
        />
      )}
    </SectionEditDialog>
  );
}

function ContactEditor({ business, onSaved }) {
  return (
    <SectionEditDialog
      title="Edit contact details"
      label="contact details"
      editorKey="contact"
      // The honest statement of who sees what, next to the inputs it governs.
      description="Phone, WhatsApp and email are shown to logged-in members and to anyone you hand your ABRI card. Website, social links, address and opening hours are public."
      load={() => Object.fromEntries(CONTACT_FIELDS.map((f) => [f, business[f] ?? ""]))}
      save={(form) => updateMyBusiness(Object.fromEntries(CONTACT_FIELDS.map((f) => [f, form[f] ?? ""])))}
      onSaved={onSaved}
    >
      {(form, set) => {
        const input = (key, props = {}) => (
          <Input data-field={key} value={form[key] ?? ""} onChange={(e) => set(key, e.target.value)} {...props} />
        );
        return (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone">{input("phone", { placeholder: "03-7955 1234" })}</Field>
              <Field label="WhatsApp" hint="Left empty, a mobile phone number is used.">
                {input("whatsapp", { placeholder: "012-345 6789" })}
              </Field>
            </div>
            <Field label="Contact email">{input("email", { placeholder: "hello@yourcompany.my" })}</Field>
            <Field label="Website">{input("website", { placeholder: "yourcompany.my" })}</Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {SOCIAL_INPUTS.map(([key, label, placeholder]) => (
                <Field key={key} label={label}>
                  {input(key, { placeholder })}
                </Field>
              ))}
            </div>
            <Field label="Address">{input("address")}</Field>
            <Field label="Opening hours">
              <Textarea
                data-field="openingHours"
                rows={3}
                placeholder={"Mon–Fri 9am–6pm\nSat 9am–1pm"}
                value={form.openingHours ?? ""}
                onChange={(e) => set("openingHours", e.target.value)}
              />
            </Field>
          </>
        );
      }}
    </SectionEditDialog>
  );
}

// The logo tile, with Change / Remove under it. Whatever was fetched from the
// business's website is replaced by the owner's upload, and removing it shows
// initials. Neither is ever overwritten by the fetch script afterwards.
function LogoEditor({ business, onChanged }) {
  const [busy, setBusy] = useState(false);
  const inputId = "profile-logo-input";

  async function run(fn, success) {
    setBusy(true);
    try {
      await fn();
      await onChanged();
      toast.success(success);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      <BusinessLogo
        business={business}
        className="flex h-16 w-16 items-center justify-center rounded-2xl bg-foreground text-2xl font-semibold text-background"
      >
        {business.name.charAt(0)}
      </BusinessLogo>
      <input
        id={inputId}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (file.size > 1024 * 1024) {
            toast.error("That image is over 1 MB. Use a smaller one.");
            return;
          }
          run(() => uploadMyLogo(file), "Logo updated");
        }}
      />
      <label
        htmlFor={inputId}
        className="cursor-pointer whitespace-nowrap text-xs font-medium text-foreground underline-offset-4 hover:underline"
      >
        {busy ? "Saving…" : business.logoUrl ? "Change logo" : "Add logo"}
      </label>
      {business.logoUrl && !busy && (
        <button
          type="button"
          onClick={() => run(removeMyLogo, "Logo removed")}
          className="text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          Remove
        </button>
      )}
    </div>
  );
}

// Each missing item opens the place to fill it in: the logo picker, or the
// card's own editor. Biggest gap first (the server's order), so the first row
// gets the solid button.
const STEPS = {
  // Short labels, so each fits on one line beside its button.
  logo: { icon: ImagePlus, label: "Logo" },
  description: { icon: FileText, editor: "about", label: "About your business" },
  services: { icon: ListChecks, editor: "services", label: "Services" },
  phone: { icon: Phone, editor: "contact", label: "Phone or WhatsApp" },
  website: { icon: Globe, editor: "contact", label: "Website" },
  email: { icon: Mail, editor: "contact", label: "Contact email" },
  address: { icon: MapPin, editor: "contact", label: "Address" },
  openingHours: { icon: Clock, editor: "contact", label: "Opening hours" },
  social: { icon: AtSign, editor: "contact", label: "A social profile" },
};

function runStep(key) {
  if (key === "logo") {
    document.getElementById("profile-logo-input")?.click();
    return;
  }
  const editor = STEPS[key]?.editor;
  if (!editor) return;
  openEditor(editor);
  // Land on the field that was missing, not the dialog's first input. Social
  // goes to the first social box. Waits for the dialog to mount.
  const field = key === "social" ? SOCIAL_INPUTS[0][0] : key;
  setTimeout(() => {
    const el = document.querySelector(`[role="dialog"] [data-field="${field}"]`);
    if (el) {
      el.scrollIntoView({ block: "center" });
      el.focus();
    }
  }, 80);
}

// How complete the profile is, and what's still missing. A percentage and a
// list, never the weights behind it: the server keeps those (backend
// lib/profileCompleteness.js). Complete profiles also sort higher in the
// directory, which is the one hint given about why.
function ProfileCompletenessCard({ completeness }) {
  if (!completeness) return null;
  const { percent, missing } = completeness;
  const done = missing.length === 0;
  // Gone once there's nothing left to add; a full bar is not news.
  if (done) return null;

  return (
    <div className="rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">Your profile is {percent}% complete</div>
        </div>
        <p className="max-w-sm text-sm text-muted-foreground">
          {done
            ? "Everything's filled in. Nice work."
            : "Complete profiles appear higher in the directory and get more attention."}
        </p>
      </div>
      <div
        className="mt-4 h-2 overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label="Profile completeness"
      >
        <div
          className={`h-full rounded-full transition-all ${done ? "bg-emerald-500" : "bg-foreground"}`}
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* A checklist the way Google's setup lists work: every item shows;
          done ones get a filled green tick, to-dos an empty circle and an
          Add button. Seeing what's already done makes the gap feel small. */}
      <ul className="mt-5 divide-y divide-border overflow-hidden rounded-xl border border-border">
        {[
          ...missing.map((item) => ({ ...item, isDone: false })),
          ...(completeness.done ?? []).map((item) => ({ ...item, isDone: true })),
        ].map((item, i) => {
          const step = STEPS[item.key] ?? { editor: null };
          const label = step.label ?? item.label;
          if (item.isDone) {
            return (
              <li key={item.key} className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white dark:bg-emerald-500">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">Done</span>
              </li>
            );
          }
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => runStep(item.key)}
                className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary"
              >
                <span className="h-6 w-6 shrink-0 rounded-full border-2 border-muted-foreground/50 group-hover:border-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{label}</span>
                <span
                  className={cn(
                    "shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium",
                    i === 0 ? "bg-foreground text-background" : "border border-border text-foreground group-hover:bg-background",
                  )}
                >
                  Add
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// The member's own business, as a section: the business header on top, then
// tabs for what visitors see (Profile), the work other businesses have
// confirmed (Past work), who looked (Who viewed you) and the NFC card.
function ProfileHero() {
  const { account, business, refreshAccount } = useAuth();
  const { pathname } = useLocation();
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <LogoEditor business={business} onChanged={refreshAccount} />
          <div className="min-w-0">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">{business.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4" /> {business.category}
              </span>
              {business.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" /> {business.location}
                </span>
              )}
              {account?.createdAt && <span>Member since {formatMemberSince(account.createdAt)}</span>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/app/settings/verification" aria-label="What the verification level means">
                <AppVerificationBadge verificationLevel={business.verificationLevel} />
              </Link>
              <Link to="/app/network/endorsements" aria-label="What the endorsement level means">
                <EndorsementBadge endorsementLevel={business.endorsementLevel} />
              </Link>
            </div>
          </div>
        </div>
        <Button
          variant="outline"
          render={
            <Link
              to={`/app/business/${encodeURIComponent(business.id)}`}
              state={{ from: pathname, label: "Back to your profile" }}
            />
          }
          nativeButton={false}
        >
          See it as visitors do
        </Button>
      </div>
    </>
  );
}

function Profile() {
  const { business } = useAuth();
  const pastWork = business.entries?.length ?? 0;
  return (
    <SectionLayout
      hero={<ProfileHero />}
      tabs={[
        { to: "/app/profile", end: true, label: "Business" },
        { to: "/app/profile/you", label: "You & your card" },
        { to: "/app/profile/past-work", label: pastWork ? `Past work (${pastWork})` : "Past work" },
        { to: "/app/profile/viewers", label: "Who viewed you" },
      ]}
    />
  );
}

function ProfileOverview() {
  const { business, refreshAccount } = useAuth();
  const locked = business.verificationLevel === CLAIMED;
  // The owner always sees their own testimonials (/auth/me is ungated);
  // this is only about what VISITORS get on the public profile.
  const testimonialsHidden =
    !locked && business.endorsementCount > 0 && !membershipTierAllows(business.membershipTier, "testimonials");

  return (
    <PageFrame title="Business" description="Your business page: what other businesses see when they find you on ABRI.">
      <div className="space-y-6">
        <ProfileCompletenessCard completeness={business.profileCompleteness} />
        {testimonialsHidden && (
          <LockedFeature
            requiredMembershipTier="plus"
            title="Visitors can't read your endorsements"
            description={`They can see you have ${business.endorsementCount} ${
              business.endorsementCount === 1 ? "endorsement" : "endorsements"
            }, but not what they say.`}
          />
        )}
      <SectionCard
        title="About your business"
        subtitle="What your business does, on your profile and your card."
        action={<AboutEditor business={business} onSaved={refreshAccount} />}
      >
        {business.description ? (
          <p className="text-sm leading-relaxed text-foreground">{business.description}</p>
        ) : (
          <NotAdded>Not added. Tell members what your business does.</NotAdded>
        )}
      </SectionCard>


      {/* The same panel a visitor reads, and the owner's copy of it. It
          has been on the public profile since the timeline shipped; this
          is the first surface that shows it to the business whose record
          it is. Renders nothing for an unclaimed or event-less business,
          so a new member sees no empty box. */}
      <VerificationTimeline entries={business.verificationTimeline} />

      {/* contactLocked false: this is the owner's own view, which is
          never gated. The upsell below is what tells them the public
          profile looks different. */}
      <OwnContactCard business={business} onSaved={refreshAccount} />

      <SectionCard
        title="Services you offer"
        subtitle="Members find you in the directory by these."
        action={<ServicesEditor business={business} onSaved={refreshAccount} />}
      >
        {business.services.length ? (
          <div className="flex flex-wrap gap-2">
            {business.services.map((s) => (
              <span
                key={s}
                className="rounded-full border border-border bg-secondary px-3 py-1 text-sm text-secondary-foreground"
              >
                {s}
              </span>
            ))}
          </div>
        ) : (
          <NotAdded>Not added. Add what you offer so members can find you.</NotAdded>
        )}
      </SectionCard>
      </div>
    </PageFrame>
  );
}

// The person, kept apart from the business: your name card (photo, name,
// role) and the NFC card it's printed on. Login details live in Settings.
function ProfileYou() {
  const { account, refreshAccount } = useAuth();
  return (
    <PageFrame title="You & your card" description="You, the person behind the business. People see this first when they tap your card.">
      <div className="space-y-10">
        <YouSection account={account} onSaved={refreshAccount} />
        <section>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Your NFC card</h2>
          <div className="mt-1">
            <Card />
          </div>
        </section>
        <p className="text-sm text-muted-foreground">
          Email, password and sign-in are in{" "}
          <Link to="/app/settings" className="font-medium text-foreground underline underline-offset-4">
            Settings
          </Link>
          .
        </p>
      </div>
    </PageFrame>
  );
}

function ProfilePastWork() {
  const { business, refreshAccount } = useAuth();
  return (
    <PageFrame
      title="Past work"
      description="Jobs you did with other businesses, and what clients said about them. Both show on your profile."
    >
      <ReviewsSection business={business} first />
      <OwnPortfolio business={business} onChanged={refreshAccount} />
    </PageFrame>
  );
}

export { ProfileYou, Profile, ProfileOverview, ProfilePastWork };
