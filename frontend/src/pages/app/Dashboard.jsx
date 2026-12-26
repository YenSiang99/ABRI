import { useConnections } from "@/context/ConnectionsContext";
import { SOURCE_DIRECTORY } from "@/lib/connectionSources";
import { toast } from "@/lib/toast";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MessageSquare } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AppVerificationBadge } from "@/components/badge/AppVerificationBadge";
import { BusinessLogo } from "@/components/business/BusinessLogo";
import { useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/context/NotificationsContext";
import { fetchBusinesses } from "@/lib/api/businesses";
import { fetchMatches } from "@/lib/api/answers";
import { fetchEndorsementRequests } from "@/lib/api/endorsements";
import { fetchMyActivity } from "@/lib/api/activity";
import { fetchProfileViewers } from "@/lib/api/watches";
import { fetchOpportunities } from "@/lib/api/opportunities";
import { activityLink } from "@/lib/activityLinks";
import { cn } from "@/lib/utils";
import { CLAIMED, UNCLAIMED } from "@/lib/verificationLevels";
import { timeAgo } from "@/pages/app/opportunities/format";
import { NetworkNews } from "@/pages/app/feed/Feed";

// Home. Rebuilt 21 Dec 2026 around what a business owner opens the app for
// (is anyone finding me, is there work, what do I do next) instead of a grid
// of counters. Every number here is real; where there is nothing yet, the
// panel says what to do about it rather than showing a zero.

const CARD = "rounded-2xl border border-border bg-card";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

// A ring that fills with the profile score. The one piece of graphics on the
// page, and it carries real information.
function ProgressRing({ percent, size = 112, stroke = 10 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.min(100, Math.max(0, percent));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-secondary" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p / 100)}
          className={cn("transition-[stroke-dashoffset] duration-700", p >= 100 ? "stroke-emerald-500" : "stroke-yellow")}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tracking-tight text-foreground">{p}%</span>
      </div>
    </div>
  );
}

// The server's labels are written for the Profile page; these fit a button.
const SHORT_LABELS = { description: "Describe your business", phone: "Add a phone number", social: "Link a social profile" };

function ProfileSetup({ account, business }) {
  const completeness = business.profileCompleteness ?? { percent: 0, missing: [] };
  const todo = [
    ...(account.photoUrl ? [] : [{ key: "photo", label: "Add your photo" }]),
    ...completeness.missing.map((m) => ({ ...m, label: SHORT_LABELS[m.key] ?? m.label })),
  ];
  const done = completeness.percent >= 100 && todo.length === 0;

  return (
    <div className={cn(CARD, "flex flex-col gap-6 p-6 sm:flex-row sm:items-center md:p-7")}>
      {/* The big ring only where there's room beside the list; on a phone
          the title carries the number instead. */}
      <div className="hidden sm:block">
        <ProgressRing percent={completeness.percent} />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="flex items-center justify-between gap-3 text-lg font-semibold text-foreground">
          {done ? "Your profile is complete" : "Finish your profile"}
          <span className="rounded-full bg-yellow px-2.5 py-0.5 text-sm font-semibold text-yellow-ink sm:hidden">
            {completeness.percent}%
          </span>
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {done
            ? "Complete profiles are listed higher in the directory. Keep it up to date."
            : "Complete profiles are listed higher in the directory, and buyers trust them more."}
        </p>
        {!done && (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {todo.slice(0, 4).map((item) => (
              <li key={item.key}>
                <Link
                  to="/app/profile"
                  className="group flex items-center justify-between gap-2 rounded-xl border border-border px-3.5 py-2.5 text-sm text-foreground transition-colors hover:border-foreground/30 hover:bg-secondary"
                >
                  <span className="truncate">{item.label}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Reach({ views, endorsements }) {
  const count = views?.viewerCount;
  return (
    <div className={cn(CARD, "flex flex-col p-6 md:p-7")}>
      <h2 className="text-sm font-medium text-muted-foreground">Who&rsquo;s looking</h2>
      <div className="mt-3 text-5xl font-semibold tracking-tight text-foreground">{count ?? "–"}</div>
      <p className="mt-1 whitespace-nowrap text-sm text-muted-foreground">
        {count === 1 ? "business" : "businesses"} viewed you · {views?.windowDays ?? 30} days
      </p>
      <div className="mt-auto flex items-center justify-between border-t border-border pt-4 text-sm">
        <span className="text-muted-foreground">
          <span className="font-semibold text-foreground">{endorsements}</span>{" "}
          {endorsements === 1 ? "endorsement" : "endorsements"}
        </span>
        <Link to="/app/profile/viewers" className="font-medium text-foreground underline-offset-4 hover:underline">
          See who
        </Link>
      </div>
    </div>
  );
}

// Something the member has to act on. Only rendered when there is one.
function Prompt({ to, title, children }) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between gap-4 rounded-2xl border border-yellow/50 bg-yellow/10 px-5 py-4 transition-colors hover:bg-yellow/20"
    >
      <div>
        <div className="text-sm font-semibold text-foreground">{title}</div>
        {children && <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>}
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-foreground" />
    </Link>
  );
}

function SectionTitle({ title, to, linkLabel }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {to && (
        <Link to={to} className="shrink-0 whitespace-nowrap text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

function OpportunityList({ items }) {
  if (items === null) return <div className={cn(CARD, "mt-4 h-40 animate-pulse")} />;
  if (items.length === 0) {
    return (
      <div className={cn(CARD, "mt-4 p-6")}>
        <div className="text-sm font-semibold text-foreground">No one has posted yet</div>
        <p className="mt-1 text-sm text-muted-foreground">
          Need a supplier, a lawyer or a partner? Post it, and verified businesses can reply.
        </p>
        <Button className="mt-4" size="sm" render={<Link to="/app/opportunities?post=1" />} nativeButton={false}>
          Post what you need
        </Button>
      </div>
    );
  }
  return (
    <ul className={cn(CARD, "mt-4 divide-y divide-border")}>
      {items.map((o) => (
        <li key={o.id}>
          <Link to={`/app/opportunities/${o.id}`} className="block px-5 py-4 transition-colors hover:bg-secondary">
            <div className="line-clamp-1 text-sm font-semibold text-foreground">{o.title}</div>
            <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="truncate">{o.postedBy?.name}</span>
              <span>·</span>
              <span className="shrink-0">{timeAgo(o.lastActivityAt)}</span>
              <span className="ml-auto inline-flex shrink-0 items-center gap-1">
                <MessageSquare className="h-3.5 w-3.5" /> {o.replyCount}
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ActivityList({ items, onOpen }) {
  if (items.length === 0) {
    return (
      <div className={cn(CARD, "mt-4 p-6")}>
        <div className="text-sm font-semibold text-foreground">Nothing new</div>
        <p className="mt-1 text-sm text-muted-foreground">
          Endorsements, connection requests and replies to your posts will show up here.
        </p>
      </div>
    );
  }
  return (
    <ul className={cn(CARD, "mt-4 divide-y divide-border")}>
      {items.slice(0, 6).map((event) => {
        const to = activityLink(event);
        const inner = (
          <>
            <span
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                event.read ? "bg-secondary text-foreground" : "bg-yellow text-yellow-ink",
              )}
            >
              {event.actorName ? event.actorName.charAt(0) : "A"}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block text-sm text-foreground", !event.read && "font-medium")}>{event.message}</span>
              <span className="block text-xs text-muted-foreground">{timeAgo(event.date)}</span>
            </span>
          </>
        );
        return (
          <li key={event.id}>
            {to ? (
              <Link
                to={to}
                onClick={() => !event.read && onOpen(event.id)}
                className="flex items-start gap-3 px-5 py-4 transition-colors hover:bg-secondary"
              >
                {inner}
              </Link>
            ) : (
              <div className="flex items-start gap-3 px-5 py-4">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function BusinessTile({ business }) {
  return (
    <Link
      to={`/app/business/${business.id}`}
      className={cn(CARD, "flex items-center gap-3 p-4 transition-colors hover:border-foreground/25 hover:bg-secondary")}
    >
      <BusinessLogo
        business={business}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-base font-semibold text-foreground"
      >
        {business.name.charAt(0)}
      </BusinessLogo>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-foreground">{business.name}</div>
        <div className="truncate text-xs text-muted-foreground">{business.category || business.location}</div>
        {/* Only a badge worth showing: on a list of neighbours, "Unclaimed"
            on every tile reads as a warning about them. */}
        {business.verificationLevel !== UNCLAIMED && business.verificationLevel !== CLAIMED && (
          <div className="mt-1.5">
            <AppVerificationBadge verificationLevel={business.verificationLevel} />
          </div>
        )}
      </div>
    </Link>
  );
}

// A member you could connect with: the tile opens their profile, the button
// sends the request without leaving Home.
function SuggestTile({ business, state, busy, onConnect, className }) {
  return (
    <div className={cn(CARD, "flex items-center gap-3 p-4", className)}>
      <Link to={`/app/business/${business.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <BusinessLogo
          business={business}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-base font-semibold text-foreground"
        >
          {business.name.charAt(0)}
        </BusinessLogo>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground hover:underline">{business.name}</div>
          <div className="truncate text-xs text-muted-foreground">
            {[business.category, business.location].filter(Boolean).join(" · ")}
          </div>
        </div>
      </Link>
      {state === "requested" ? (
        <span className="shrink-0 text-xs text-muted-foreground">Requested</span>
      ) : state === "connected" ? (
        <span className="shrink-0 text-xs text-muted-foreground">Connected</span>
      ) : (
        <Button size="sm" variant="outline" className="shrink-0" disabled={busy} onClick={() => onConnect(business)}>
          {state === "incoming" ? "Accept" : "Connect"}
        </Button>
      )}
    </div>
  );
}

function Dashboard() {
  const { account, business } = useAuth();
  const { markOneRead, markAllRead } = useNotifications();
  const pending = business.verificationLevel === CLAIMED;
  const firstName = account?.name?.trim().split(/\s+/)[0];

  const [views, setViews] = useState(null);
  const [needsYou, setNeedsYou] = useState(0);
  const [activity, setActivity] = useState([]);
  const [opportunities, setOpportunities] = useState(null);
  const [nearby, setNearby] = useState([]);
  const [members, setMembers] = useState(null);
  const [connectingId, setConnectingId] = useState(null);
  const { connectionStateWith, connect } = useConnections();

  useEffect(() => {
    fetchProfileViewers().then(setViews).catch(() => {});
    // Seeing the list on Home counts as reading it, so the Home badge clears.
    // Rows keep their unread look for this visit (they were fetched first).
    // Before, an update with nowhere to link (e.g. "you're now verified")
    // could never be clicked, and its badge stayed forever.
    fetchMyActivity()
      .then((rows) => {
        setActivity(rows);
        if (rows.some((r) => !r.read)) markAllRead();
      })
      .catch(() => {});
    fetchOpportunities({ view: "open" })
      .then((rows) => {
        // Work for their kind of business first, then the newest.
        const forThem = (o) => o.category === business.category || (o.category && o.category === business.answers?.category);
        const others = rows.filter((o) => !o.isPoster);
        setOpportunities([...others.filter(forThem), ...others.filter((o) => !forThem(o))].slice(0, 4));
      })
      .catch(() => setOpportunities([]));
  }, [business.id, business.category, business.answers?.category, markAllRead]);

  useEffect(() => {
    if (pending) return;
    fetchEndorsementRequests()
      .then((rows) => setNeedsYou(rows.filter((r) => r.waitingOn === "you").length))
      .catch(() => {});
  }, [pending, business.id]);

  // Businesses like theirs: same category and area first, then the same
  // area, so a rare category still gets a full row.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const others = (rows) => rows.filter((b) => b.id !== business.id);
      try {
        let rows = others(await fetchBusinesses({ category: business.category, location: business.location }));
        if (rows.length < 6 && business.location) {
          const more = others(await fetchBusinesses({ location: business.location }));
          rows = [...rows, ...more.filter((b) => !rows.some((r) => r.id === b.id))];
        }
        if (!cancelled) setNearby(rows.slice(0, 6));
      } catch {
        // The section just stays hidden.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [business.id, business.category, business.location]);

  // Members to connect with: claimed businesses (an owner who can accept).
  // First the ones that fit what they told us (Welcome.jsx), then the same
  // category and area first, then the same area, then anywhere.
  // Shown in place of the plain "Businesses in X" list whenever there are any.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const seen = new Set([business.id]);
      const picked = [];
      const add = (rows) => {
        for (const b of rows) if (!seen.has(b.id)) { seen.add(b.id); picked.push(b); }
      };
      try {
        add(await fetchMatches().catch(() => []));
        if (picked.length < 12) add(await fetchBusinesses({ membersOnly: true, category: business.category, location: business.location, limit: 24 }));
        if (picked.length < 12 && business.location) add(await fetchBusinesses({ membersOnly: true, location: business.location, limit: 24 }));
        if (picked.length < 12) add(await fetchBusinesses({ membersOnly: true, limit: 24 }));
      } catch {
        // Falls back to the nearby listings below.
      }
      if (!cancelled) setMembers(picked);
    })();
    return () => {
      cancelled = true;
    };
  }, [business.id, business.category, business.location]);

  async function handleConnect(target) {
    setConnectingId(target.id);
    const wasIncoming = connectionStateWith(target.id).state === "incoming";
    const result = await connect(target.id, SOURCE_DIRECTORY);
    setConnectingId(null);
    if (result.limited) return;
    if (!result.ok) return toast.error(result.error);
    toast.success(
      wasIncoming || result.connection?.status === "accepted"
        ? `You're connected with ${target.name}. Their news now shows on your Home.`
        : `Request sent. You'll be connected once ${target.name} accepts.`,
    );
  }

  // Not already connected, so the list is always something to do. Kept on
  // screen after you press Connect (as "Requested") so the click visibly worked.
  const suggestions = (members ?? [])
    .filter((b) => {
      const st = connectionStateWith(b.id).state;
      return st !== "connected" || b.id === connectingId;
    })
    .slice(0, 6);

  function handleOpen(id) {
    markOneRead(id);
    setActivity((rows) => rows.map((a) => (a.id === id ? { ...a, read: true } : a)));
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[15px] text-muted-foreground">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}
          </p>
          <h1 className="mt-1 truncate text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
            {business.name}
          </h1>
          <div className="mt-3">
            <Link to="/app/settings/verification" aria-label="Your verification status">
              <AppVerificationBadge verificationLevel={business.verificationLevel} />
            </Link>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" render={<Link to={`/app/business/${business.id}`} />} nativeButton={false}>
            View my profile
          </Button>
          <Button render={<Link to="/app/opportunities?post=1" />} nativeButton={false}>
            Post what you need
          </Button>
        </div>
      </div>

      {(pending || needsYou > 0) && (
        <div className="mt-6 space-y-3">
          {pending && business.ssm && (
            <Prompt to="/app/settings/verification" title="We're checking your business">
              Usually done within a couple of working days. Look around meanwhile: you can send replies, posts and requests once it&rsquo;s done.
            </Prompt>
          )}
          {pending && !business.ssm && (
            <Prompt to="/app/settings/verification" title="Add your SSM number to get verified">
              We can&rsquo;t verify your business without it.
            </Prompt>
          )}
          {needsYou > 0 && (
            <Prompt
              to="/app/network/endorsements"
              title={`${needsYou} ${needsYou === 1 ? "endorsement is" : "endorsements are"} waiting for your reply`}
            />
          )}
        </div>
      )}

      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ProfileSetup account={account} business={business} />
        </div>
        <Reach views={views} endorsements={business.endorsements?.length ?? 0} />
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section>
          <SectionTitle title="Open opportunities" to="/app/opportunities" linkLabel="See all" />
          <OpportunityList items={opportunities} />
        </section>
        <section>
          <SectionTitle title="Your activity" to="/app/inbox" linkLabel="Inbox" />
          <ActivityList items={activity} onOpen={handleOpen} />
        </section>
      </div>

      {suggestions.length > 0 ? (
        <section className="mt-10">
          <SectionTitle title="Connect with businesses" to="/app/directory" linkLabel="Find more" />
          <p className="mt-1 text-sm text-muted-foreground">
            {business.answers?.lookingFor.length
              ? "Starting with the kinds you want to meet."
              : `Businesses on ABRI${business.location ? ` in ${business.location} and beyond` : ""}.`}{" "}
            Once connected, their news shows below.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.map((b, i) => (
              <SuggestTile
                className={i >= 3 ? "hidden sm:flex" : undefined}
                key={b.id}
                business={b}
                state={connectionStateWith(b.id).state}
                busy={connectingId === b.id}
                onConnect={handleConnect}
              />
            ))}
          </div>
        </section>
      ) : (
        members !== null &&
        nearby.length > 0 && (
          <section className="mt-10">
            <SectionTitle
              title={business.location ? "Businesses near you" : "Businesses like yours"}
              to="/app/directory"
              linkLabel="Open directory"
            />
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {nearby.map((b, i) => (
                <div key={b.id} className={i >= 3 ? "hidden sm:block" : undefined}>
                  <BusinessTile business={b} />
                </div>
              ))}
            </div>
          </section>
        )
      )}

      <NetworkNews className="mt-10" />
    </div>
  );
}

export { Dashboard };
