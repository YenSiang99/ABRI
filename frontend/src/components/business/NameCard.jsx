import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Building2, Globe, Mail, MapPin, Pencil, Phone, Plus, UserPlus } from "lucide-react";

import { CardFrame } from "@/components/business/ProfileCardHeader";
import { API_URL } from "@/lib/api/client";
import { PersonPhoto } from "@/components/app/PersonPhoto";
import { initialsOf } from "@/lib/initials";
import { VerificationBadge } from "@/components/badge/VerificationBadge";
import { ExplainBadge } from "@/components/badge/BadgeExplainer";
import { LinkedinIcon, WhatsappIcon } from "@/components/icons/BrandIcons";
import { cn } from "@/lib/utils";

// What a card tap opens: the card as a NAME card. The person is the headline
// and the business is their company line, the way a printed card reads; the
// business profile (/business/:id) is the opposite, the company first.
//
// TWO HALVES (19 Dec 2026). The top is the person's banner: their photo,
// name and role over either a banner they uploaded or the default ABRI one
// (a soft yellow, nothing drawn on it). It ends in a hard edge, so its
// colour stays up there; the company line, the ways to reach them and Save
// contact sit below on the plain card. No pill, glow or ABRI mark: the card
// must not look too fancy.
//
// `person` is null when nobody owns the business on ABRI: the business then
// takes the headline, like a company's card.
//
// The ways to reach them sit on the card's face as one row of five icons,
// always in the same order: call, WhatsApp, email, website, LinkedIn. Five,
// the owner's call (30 Nov 2026): what you do with someone you just met.
// Directions, Facebook, Instagram and TikTok were tried and dropped as
// irrelevant to a B2B card; the socials still show on the full profile, and
// the address and socials still go into Save contact. What the business hasn't added is greyed out, not
// hidden, so every card has the same layout and an empty one is plainly
// "not added" rather than forgotten. Tapping a greyed icon says so; on the
// owner's own card (`ownCard`) it opens the profile editor to add it.

function websiteHref(website) {
  return /^https?:\/\//i.test(website) ? website : `https://${website}`;
}

// Every way to reach them, in the order people reach for them, each with its
// href or null when the business hasn't added it. Phone, WhatsApp and email
// come from the card (contact); the rest are public on the business.
function reachActions(business, contact) {
  const { phone, whatsapp, email } = contact ?? {};
  return [
    { key: "call", icon: Phone, label: "Call", href: phone && `tel:${phone.replace(/[^\d+]/g, "")}` },
    {
      key: "whatsapp",
      icon: WhatsappIcon,
      label: "WhatsApp",
      href: whatsapp && `https://wa.me/${whatsapp.replace(/\D/g, "")}`,
      external: true,
    },
    { key: "email", icon: Mail, label: "Email", href: email && `mailto:${email}` },
    { key: "web", icon: Globe, label: "Website", href: business.website && websiteHref(business.website), external: true },
    { key: "linkedin", icon: LinkedinIcon, label: "LinkedIn", href: business.linkedin, external: true },
  ].map((action) => ({ ...action, href: action.href || null }));
}

const ACTION_CLASS =
  "group flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-0.5 py-2 text-[11px] font-medium transition-colors";
const CIRCLE_CLASS = "relative grid size-11 place-items-center rounded-full transition-transform group-active:scale-95";

// One quick action: a round icon with its label under it, like a phone's
// contact card. Three states: available (a link), missing on someone else's
// card (greyed; tapping says it isn't available), missing on your own card
// (greyed with a +; tapping opens the editor).
function QuickAction({ href, icon: Icon, label, external = false, ownCard, onMissing }) {
  if (href) {
    return (
      <a
        href={href}
        {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
        className={cn(ACTION_CLASS, "text-grey-700 hover:bg-black/[0.04] dark:text-muted-foreground dark:hover:bg-white/[0.06]")}
      >
        <span
          className={cn(
            CIRCLE_CLASS,
            "bg-white shadow-sm ring-1 ring-black/5 dark:bg-white/10 dark:shadow-none dark:ring-white/15",
          )}
        >
          <Icon className="size-[18px] text-ink dark:text-foreground" aria-hidden />
        </span>
        <span className="max-w-full truncate">{label}</span>
      </a>
    );
  }

  const face = (
    <>
      <span
        className={cn(
          CIRCLE_CLASS,
          "border border-dashed border-grey-300 dark:border-white/15",
        )}
      >
        <Icon className="size-[18px] text-grey-400 dark:text-white/25" aria-hidden />
        {ownCard && (
          <span className="absolute -top-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-ink text-white ring-2 ring-white dark:bg-foreground dark:text-background dark:ring-card">
            <Plus className="size-2.5" strokeWidth={3} aria-hidden />
          </span>
        )}
      </span>
      <span className="max-w-full truncate">{label}</span>
    </>
  );
  const missingClass = cn(ACTION_CLASS, "text-grey-400 dark:text-white/30");

  if (ownCard) {
    return (
      <Link
        to="/app/profile"
        className={cn(missingClass, "hover:bg-black/[0.04] dark:hover:bg-white/[0.06]")}
        aria-label={`Add ${label} to your card`}
        title={`Add ${label} to your card`}
      >
        {face}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onMissing(label)}
      className={cn(missingClass, "cursor-default")}
      aria-label={`${label}: not available on this card`}
      title="Not available"
    >
      {face}
    </button>
  );
}

const AVATAR_CLASS =
  "size-16 bg-ink font-display text-xl font-bold text-yellow shadow-lg ring-4 ring-white md:size-20 md:text-2xl";

// The default banner: soft yellow with a gold glow. Plain on purpose.
const DEFAULT_BANNER =
  "bg-[#fdf5df] bg-[radial-gradient(120%_120%_at_85%_0%,rgb(251_191_36/0.35),transparent_65%)] dark:bg-[#1f1d18] dark:bg-[radial-gradient(120%_120%_at_85%_0%,rgb(251_191_36/0.20),transparent_65%)]";

// The top half. `bannerUrl` is the person's own banner, or null for the
// default. A banner that fails to load falls back to the default too. With
// a picture behind it the text turns white over a dark fade, so it reads on
// any picture. 2:1, the shape the banner is framed at (Profile.jsx); on a
// narrow phone it is a little taller, so the sides are trimmed slightly.
function CardBanner({ bannerUrl, children }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const picture = bannerUrl && failedUrl !== bannerUrl;
  return (
    <div
      className={cn(
        "relative isolate flex aspect-[2/1] min-h-[200px] flex-col justify-end overflow-hidden border-b border-black/[0.07] dark:border-white/10",
        !picture && DEFAULT_BANNER,
      )}
      data-banner={picture ? "custom" : "default"}
    >
      {picture ? (
        <>
          <img
            src={`${API_URL}${bannerUrl}`}
            alt=""
            decoding="async"
            onError={() => setFailedUrl(bannerUrl)}
            className="absolute inset-0 -z-10 h-full w-full object-cover"
          />
          <div
            className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent via-black/10 to-black/60"
            aria-hidden
          />
        </>
      ) : null}
      <div className={cn("relative px-5 pt-5 pb-5 md:px-8 md:pb-6", picture && "text-white")}>{children(picture)}</div>
    </div>
  );
}

function NameCard({ business, person, contact, saveContactHref, ownCard = false, className }) {
  // The card's own page, so the profile can lead back to it.
  const { pathname } = useLocation();
  const headline = person?.name ?? business.name;
  const actions = reachActions(business, contact);
  const missingCount = actions.filter((a) => !a.href).length;
  // Which greyed icon a visitor last tapped, for the note under the row.
  const [missingNote, setMissingNote] = useState(null);

  return (
    <CardFrame className={className}>
      {/* The top half: who. */}
      <CardBanner bannerUrl={person?.bannerUrl ?? null}>
        {(picture) => (
          <div className="flex items-center gap-4">
            {person ? (
              <PersonPhoto person={person} className={AVATAR_CLASS} />
            ) : (
              <div className={cn("grid flex-none place-items-center rounded-full", AVATAR_CLASS)}>
                {initialsOf(business.name)}
              </div>
            )}
            <div className="min-w-0">
              <h1
                className={cn(
                  "text-[28px] leading-tight font-semibold tracking-tight md:text-4xl",
                  picture ? "text-white [text-shadow:0_1px_12px_rgb(0_0_0/0.35)]" : "text-ink dark:text-foreground",
                )}
              >
                {headline}
              </h1>
              {person?.role && (
                <p
                  className={cn(
                    "mt-0.5 text-[15px] md:text-base",
                    picture ? "text-white/85" : "text-grey-600 dark:text-muted-foreground",
                  )}
                >
                  {person.role}
                </p>
              )}
            </div>
          </div>
        )}
      </CardBanner>

      <div className="px-5 pt-5 pb-6 md:px-8 md:pb-8">
        {/* The company line: where they work, and whether ABRI has checked it,
          the badge beside the name. */}
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {person && (
              <Link
                to={`/business/${business.id}`}
                state={{ from: pathname, label: "Back to card" }}
                className="font-display text-lg leading-snug font-bold text-ink hover:underline hover:underline-offset-4 dark:text-foreground"
              >
                {business.name}
              </Link>
            )}
            <ExplainBadge axis="verification" business={business}>
              <VerificationBadge verificationLevel={business.verificationLevel} size="inline" chip />
            </ExplainBadge>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-grey-600 dark:text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="size-4" aria-hidden /> {business.category}
            </span>
            {business.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4" aria-hidden /> {business.location}
              </span>
            )}
          </div>
        </div>

        {/* How to reach them, on the face of the card: all of them, the
          missing ones greyed. */}
        <div className="mt-5 grid grid-cols-5 gap-x-0.5 gap-y-1">
          {actions.map(({ key, ...action }) => (
            <QuickAction key={key} {...action} ownCard={ownCard} onMissing={setMissingNote} />
          ))}
        </div>
        {!ownCard && (
          <p
            className="mt-1 min-h-[1.25rem] text-center text-[12px] text-grey-500 dark:text-muted-foreground"
            aria-live="polite"
          >
            {missingNote && `${missingNote} isn't available on this card.`}
          </p>
        )}
        {ownCard && missingCount > 0 && (
          <Link
            to="/app/profile"
            className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-grey-600 hover:text-ink hover:underline hover:underline-offset-4 dark:text-muted-foreground dark:hover:text-foreground"
          >
            <Pencil className="size-3.5" aria-hidden />
            Add your WhatsApp, website and LinkedIn to your card
          </Link>
        )}

        <a
          href={saveContactHref}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-[15px] font-semibold text-white shadow-[0_8px_24px_rgb(20_20_19/0.18)] transition-transform active:scale-[0.98] dark:bg-foreground dark:text-background"
        >
          <UserPlus className="size-[18px]" aria-hidden />
          Save contact
        </a>
      </div>
    </CardFrame>
  );
}

export { NameCard };
