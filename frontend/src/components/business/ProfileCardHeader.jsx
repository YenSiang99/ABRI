import { Building2, MapPin } from "lucide-react";

import { AbriMark } from "@/components/layout/AbriMark";
import { VerificationBadge } from "@/components/badge/VerificationBadge";
import { ExplainBadge } from "@/components/badge/BadgeExplainer";
import { KeyFacts } from "@/components/business/ProfileSections";
import { UNCLAIMED } from "@/lib/verificationLevels";
import { cn } from "@/lib/utils";
import { initialsOf } from "@/lib/initials";
import { BusinessLogo } from "@/components/business/BusinessLogo";

// The header card of a business profile, styled as the ABRI card itself
// (from the Nov 2026 landing draft's member profile): a coloured wash with
// gold network lines across the top, the avatar, name and key facts below.
//
// ONE SURFACE, NO SEAM. The wash is a background that fades into the card
// rather than a band with an edge, so nothing cuts the card in two.
//
// The card tap page's name card (NameCard.jsx) shares CardFrame and the
// network lines, but splits into a banner and a plain lower half. The green
// "Card tapped" pill and halo were removed on 19 Dec 2026: the card must not
// look too fancy.

// Light: a warm yellow wash on white. Dark: ink with a gold glow. Both fade
// into the card.
const WASH =
  "bg-[radial-gradient(120%_90%_at_85%_-10%,rgb(251_191_36/0.30),transparent_60%),linear-gradient(180deg,rgb(251_191_36/0.10),transparent_70%)] dark:bg-[radial-gradient(120%_90%_at_85%_-10%,rgb(251_191_36/0.22),transparent_60%),linear-gradient(180deg,rgb(20_20_19/0.9),transparent_75%)]";


// Network lines across the top right, fading out downward with the wash.
function NetworkLines({ color }) {
  const nodes = [
    [620, 30], [700, 95], [780, 40], [860, 120], [930, 55], [1000, 140], [540, 120], [470, 60],
  ];
  const links = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [1, 3], [0, 6], [6, 1], [7, 0], [7, 6], [2, 4]];
  return (
    <svg
      className="absolute inset-x-0 top-0 h-44 w-full [mask-image:linear-gradient(to_bottom,#000_40%,transparent)]"
      viewBox="0 0 1000 160"
      preserveAspectRatio="xMaxYMin slice"
      aria-hidden
    >
      {links.map(([a, b]) => (
        <line
          key={`${a}-${b}`}
          x1={nodes[a][0]}
          y1={nodes[a][1]}
          x2={nodes[b][0]}
          y2={nodes[b][1]}
          stroke={color}
          strokeOpacity="0.35"
          strokeWidth="1"
        />
      ))}
      {nodes.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2.6" fill={color} fillOpacity="0.8" />
      ))}
    </svg>
  );
}

// The card's outline, empty. `className` sizes and places it.
function CardFrame({ className = "", children }) {
  return (
    <div
      className={cn(
        "relative isolate overflow-hidden rounded-3xl border border-grey-200 bg-white dark:border-border dark:bg-card",
        className,
      )}
    >
      {children}
    </div>
  );
}

// The card itself, without what's printed on it: the outline, the wash, the
// network lines and the top row (the ABRI line and the ABRI mark).
function CardSurface({ className = "", children }) {
  return (
    <CardFrame className={className}>
      <div className={cn("absolute inset-0 -z-10", WASH)} aria-hidden />
      <NetworkLines color="var(--yellow)" />

      <div className="relative px-5 pt-5 pb-6 md:px-8 md:pt-6 md:pb-8">
        <div className="flex items-start justify-between gap-3">
          <span className="text-[10px] font-medium tracking-[0.2em] text-grey-600 uppercase dark:text-muted-foreground">
            ABRI · Verified business network
          </span>
          <span className="grid size-10 flex-none place-items-center rounded-xl bg-white shadow-sm ring-1 ring-black/5">
            <AbriMark onLight className="h-5" />
          </span>
        </div>
        {children}
      </div>
    </CardFrame>
  );
}

// `actions`: the business page's Connect / Follow / Endorse buttons, shown
// beside the verification badge. `children`: anything that belongs inside
// the card under the key facts (the claim strip, the profile's sections).
function ProfileCardHeader({ business, actions = null, children = null }) {
  return (
    <CardSurface className="mt-6">
      <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-5 md:mt-14">
        <BusinessLogo
          business={business}
          className="grid size-20 flex-none place-items-center rounded-2xl bg-ink font-display text-2xl font-bold text-yellow shadow-lg ring-4 ring-white md:size-24 md:text-3xl dark:ring-card"
        >
          {initialsOf(business.name)}
        </BusinessLogo>
        <div className="min-w-0 sm:pb-1">
          <p className="text-xs font-semibold tracking-wider text-[#9c6e00] uppercase dark:text-yellow-hi">
            {business.verificationLevel === UNCLAIMED ? "Business profile" : "ABRI member profile"}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink md:text-4xl dark:text-foreground">
            {business.name}
          </h1>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-grey-600 dark:text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Building2 className="size-4" /> {business.category}
        </span>
        {business.location && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-4" /> {business.location}
          </span>
        )}
        {/* Tappable: the explainer for what the level means, marked on
            THIS business's rung. */}
        <ExplainBadge axis="verification" business={business}>
          <VerificationBadge verificationLevel={business.verificationLevel} size="inline" chip />
        </ExplainBadge>
        {actions}
      </div>

      <KeyFacts business={business} />
      {children}
    </CardSurface>
  );
}

export { ProfileCardHeader, CardSurface, CardFrame, NetworkLines };
