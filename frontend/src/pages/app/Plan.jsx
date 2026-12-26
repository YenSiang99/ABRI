import { useEffect, useState } from "react";
import { PageFrame } from "@/components/app/SectionLayout";
import { Check, Minus } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import {
  MEMBERSHIP_TIER_ORDER,
  canUpgradeFromMembershipTier,
  membershipTierLabel,
  membershipTierPitch,
  membershipTierPrice,
  membershipTierPriceNote,
  membershipTierUpgrades,
} from "@/lib/membershipTiers";
import { noteUnfinished } from "@/lib/api/mail";
import { requestUpgrade } from "@/lib/api/businesses";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

// The in-app membership screen. CARDS, where the public
// components/sections/MembershipTierComparison.jsx is a MATRIX — the same
// four tiers and the same lib/membershipTiers.js data, presented for two
// different readers on purpose.
//
// A visitor at /#pricing hasn't chosen anything yet and is comparing four
// unknowns against each other, which is what a matrix is for. A member
// arriving here has already chosen: they are on a tier, they hit a wall, and
// the only live question is "what does the next one give me". Cards answer
// that; a 16-row grid makes them find their own column first.
//
// This also fixes where those members used to land. Every upgrade CTA in the
// app pointed at /#pricing, which threw a logged-in member out of the app
// shell and onto the marketing site to read about a product they'd bought.
//
// Semantic slot classes only (bg-card, text-muted-foreground, border-border),
// never the raw marketing palette with dark: overrides — the convention split
// flagged in MembershipTierComparison.jsx's own header.

// The lower tiers get no button. A Free member does not need an affordance
// for "downgrade to nothing", and offering one on a Pro member's screen
// invites a support ticket the product can't service.
//
// There is no checkout. The button asks ABRI for the plan, which puts it on
// the admin's list (pages/admin/UpgradeRequests.jsx); someone gets in touch
// and records the payment. A paid plan can be renewed the same way in its
// last RENEW_DAYS.
//
// A Founding member gets no buttons at all: they pay nothing during the
// founding period, so there is nothing to buy.
const RENEW_DAYS = 45;

function ctaFor(tier, business) {
  const i = MEMBERSHIP_TIER_ORDER.indexOf(tier);
  const current = MEMBERSHIP_TIER_ORDER.indexOf(business.membershipTier);
  const founding = business.membershipTierGrant === "founding";
  if (i === current) {
    const daysLeft = (new Date(business.membershipTierExpiresAt) - Date.now()) / 86_400_000;
    const ending = tier !== "free" && !founding && business.membershipTierExpiresAt && daysLeft <= RENEW_DAYS;
    if (!ending) return { label: "Current plan", done: true };
    if (business.upgradeRequest?.tier === tier) return { label: "Renewal requested", done: true };
    return { label: `Renew ${membershipTierLabel[tier]}`, request: true };
  }
  if (i < current || founding) return null;
  // Already paid for, waiting on verification (see PlanTerm).
  if (i <= MEMBERSHIP_TIER_ORDER.indexOf(business.pendingMembershipTier)) return null;
  if (business.upgradeRequest?.tier === tier) return { label: "Requested", done: true };
  if (tier === "enterprise") return { label: "Talk to us", request: true };
  return { label: `Request ${membershipTierLabel[tier]}`, request: true };
}

function TierCard({ tier, business, onRequest, busy }) {
  const cta = ctaFor(tier, business);
  const isCurrent = tier === business.membershipTier;
  const below = MEMBERSHIP_TIER_ORDER[MEMBERSHIP_TIER_ORDER.indexOf(tier) - 1];
  const features = membershipTierUpgrades(tier);

  return (
    <div
      className={cn(
        "flex flex-col rounded-2xl border p-5",
        isCurrent ? "border-foreground bg-card shadow-sm" : "border-border bg-card",
      )}
    >
      {/* The squared mono chip, never a badge and never yellow. This page
          sells the one axis that is for sale, which makes it the page most
          at risk of dressing a purchase up as a trust signal — see the chip
          comment in components/app/AppSidebar.jsx. */}
      <span className="w-fit rounded-sm border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
        {membershipTierLabel[tier]}
      </span>

      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="text-3xl font-semibold tracking-tight text-foreground">
          {membershipTierPrice[tier]}
        </span>
        <span className="text-xs text-muted-foreground">{membershipTierPriceNote[tier]}</span>
      </div>

      {/* Two lines reserved whether or not the pitch needs them. Enterprise's
          wraps and the other three don't, and without this the CTA row and
          the feature list start at a different height in that one card,
          which is the thing a four-across comparison must not do. */}
      <p className="mt-3 min-h-[2.5rem] text-sm text-foreground">{membershipTierPitch[tier]}</p>

      <div className="mt-5">
        {cta ? (
          cta.done ? (
            <Button variant="outline" size="lg" className="w-full" disabled>
              {cta.label}
            </Button>
          ) : (
            <Button
              size="lg"
              className="w-full"
              disabled={busy}
              onClick={() => onRequest(tier)}
            >
              {cta.label}
            </Button>
          )
        ) : (
          // A spacer, not a hidden element: without it the feature lists in
          // the four cards start at different heights and stop being
          // comparable across the row, which is the only reason to show
          // them side by side.
          <div className="h-9" aria-hidden />
        )}
      </div>

      <div className="mt-5 border-t border-border pt-4">
        <div className="text-xs font-medium text-foreground">
          {below ? `Everything in ${membershipTierLabel[below]}, plus:` : "Included:"}
        </div>
        <ul className="mt-3 space-y-2">
          {features.map((f) => (
            <li key={f.label} className="flex items-start gap-2 text-xs text-muted-foreground">
              {/* A plain lucide tick. NOT VerificationIcon — its yellow is
                  the ABRI Verified colour, and using it here would make every
                  paid row read as a trust claim. Same rule the public
                  pricing cards follow in MembershipTierComparison.jsx. */}
              <Check className="mt-px h-3.5 w-3.5 flex-none text-foreground" aria-hidden />
              <span>
                <span className="text-foreground">{f.label}</span>
                {/* A colon, not a dash. A label can already contain an em
                    dash ("Trust feed — endorsements and verifications as they happen"),
                    and joining with another one reads as a third clause
                    rather than as the value. */}
                {f.detail && <span className="text-muted-foreground">: {f.detail}</span>}
              </span>
            </li>
          ))}
          {features.length === 0 && (
            <li className="flex items-start gap-2 text-xs text-muted-foreground">
              <Minus className="mt-px h-3.5 w-3.5 flex-none" aria-hidden />
              <span>Nothing this tier adds on its own.</span>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

// One line on how long the current tier lasts. Founding Pro is the case that
// needs saying most: it is free, and it ends on a date ABRI sets (backend
// lib/founding.js), which may not be decided yet.
function PlanTerm({ business }) {
  const until = business.membershipTierExpiresAt
    ? new Date(business.membershipTierExpiresAt).toLocaleDateString("en-MY", { day: "numeric", month: "long", year: "numeric" })
    : null;
  if (business.membershipTierGrant === "founding") {
    return (
      <p className="mt-2 text-sm text-muted-foreground">
        Founding Pro — free {until ? `until ${until}` : "while the founding period lasts"}. After that
        you move to Free, keep the Founding badge, and get a founding discount on any paid tier.
      </p>
    );
  }
  if (business.pendingMembershipTier) {
    return (
      <p className="mt-2 text-sm text-muted-foreground">
        {membershipTierLabel[business.pendingMembershipTier] ?? business.pendingMembershipTier} is
        paid for and starts the day your business is ABRI Verified — your year doesn't tick
        while you wait.
      </p>
    );
  }
  if (until && business.membershipTier !== "free") {
    return <p className="mt-2 text-sm text-muted-foreground">Runs until {until}.</p>;
  }
  return null;
}

const USAGE_ROWS = [
  ["replies", "Replies to opportunities"],
  ["requests", "Connection requests"],
  ["openPosts", "Opportunities open"],
  ["acceptedEndorsements", "Endorsements accepted"],
];

// How much of a limited plan is used. Unlimited rows are left out, so Pro
// shows nothing here at all.
function Usage({ usage }) {
  const rows = USAGE_ROWS.filter(([kind]) => usage?.[kind].max != null);
  if (!rows.length) return null;
  const resets = new Date(usage.resetsAt).toLocaleDateString("en-MY", {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kuala_Lumpur",
  });
  return (
    <section className="mt-6 max-w-2xl rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">What you&rsquo;ve used</h2>
        <span className="text-xs text-muted-foreground">Replies and requests start again on {resets}</span>
      </div>
      <dl className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {rows.map(([kind, label]) => {
          const { used, max } = usage[kind];
          return (
            <div key={kind}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-sm font-medium text-foreground">
                {used} of {max}
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-foreground"
                    style={{ width: `${Math.min(100, (used / max) * 100)}%` }}
                  />
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function Plan() {
  const { account, business, refreshAccount } = useAuth();
  const [busy, setBusy] = useState(false);
  const currentTier = business.membershipTier;
  const asked = business.upgradeRequest;

  // Looked and left: one email two days later. Not for a Founding member,
  // who has nothing to buy.
  const undecided = currentTier === "free" && !business.isFoundingMember && !asked;
  useEffect(() => {
    if (undecided) noteUnfinished("plan");
  }, [undecided]);

  async function request(tier) {
    setBusy(true);
    try {
      await requestUpgrade(tier);
      await refreshAccount();
      toast.success(`Request sent. We'll contact you at ${account.email} about payment.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageFrame
      title="Your plan"
      width="max-w-6xl"
      description="What your membership includes. Your plan never changes your verification or endorsements."
    >
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">You're on</span>
          <span className="inline-flex rounded-sm border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
            {membershipTierLabel[currentTier]}
          </span>
          {business.isFoundingMember && (
            <span className="inline-flex rounded-sm border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
              Founding
            </span>
          )}
          {!canUpgradeFromMembershipTier(currentTier) && (
            <span className="text-sm text-muted-foreground">— the top tier.</span>
          )}
        </div>
        <PlanTerm business={business} />
        {asked && (
          <p className="mt-2 text-sm text-foreground">
            You asked for {membershipTierLabel[asked.tier]} on{" "}
            {new Date(asked.createdAt).toLocaleDateString("en-MY", { day: "numeric", month: "long" })}. We&rsquo;ll
            contact you at {account.email} about payment.
          </p>
        )}
      </div>

      <Usage usage={business.usage} />

      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {MEMBERSHIP_TIER_ORDER.map((tier) => (
          <TierCard key={tier} tier={tier} business={business} onRequest={request} busy={busy} />
        ))}
      </div>

      {/* The sentence that keeps this page honest, carried over from the
          retired /app/levels. It belongs on the page doing the selling more
          than it belonged on a neutral explainer: the moment to say a tier
          buys you nothing in the way of trust is while somebody is deciding
          whether to buy one. */}
      <p className="mt-8 max-w-2xl text-sm text-muted-foreground">
        <span className="font-medium text-foreground">A membership tier is not a trust signal.</span>{" "}
        It says nothing about whether you're real, or whether anyone will stand behind you. That's
        why it's set in grey monospace and never as a badge — your{" "}
        <Link to="/app/settings/verification" className="font-medium text-foreground underline underline-offset-4">
          verification level
        </Link>{" "}
        and your{" "}
        <Link to="/app/network/endorsements" className="font-medium text-foreground underline underline-offset-4">
          endorsement level
        </Link>{" "}
        are earned, and neither is for sale.
      </p>
    </PageFrame>
  );
}

export { Plan };
