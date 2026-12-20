import { WatchButton } from "@/components/business/WatchButton";
import { fetchWatches } from "@/lib/api/watches";
import { useCallback, useEffect, useState } from "react";
import {
  Link,
  useLocation,
  useParams,
} from "react-router-dom";
import { ArrowLeft, Clock } from "lucide-react";

import { isEndorsable, ENDORSABLE_VERIFICATION_LEVELS } from "@/lib/endorsementRules";
import { fetchBusiness } from "@/lib/api/businesses";
import { useConnections } from "@/context/ConnectionsContext";
import { SOURCE_DIRECTORY } from "@/lib/connectionSources";
import { Button } from "@/components/ui/button";
import { ProfileCardHeader } from "@/components/business/ProfileCardHeader";
import {
  AboutSection,
  CardSection,
  ClaimStrip,
  ContactSection,
  PortfolioSection,
  VerificationSection,
  EndorsementsSection,
} from "@/components/business/ProfileSections";
import { EndorseDialog } from "@/components/app/EndorseDialog";
import { UpgradePrompt, useUpgradeGate } from "@/components/app/UpgradePrompt";
import { useAuth } from "@/context/AuthContext";
import { toast } from "@/lib/toast";
import { UNCLAIMED } from "@/lib/verificationLevels";
import { Seo } from "@/components/Seo";
import { SITE_ORIGIN } from "@/lib/site";

function EndorsementCard({ endorsement }) {
  return (
    <div className="rounded-2xl border border-grey-200 bg-white p-5 dark:border-border dark:bg-card">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink text-sm font-semibold text-yellow dark:bg-foreground dark:text-background">
          {endorsement.fromBusiness.name.charAt(0)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-ink dark:text-foreground">
            {endorsement.fromBusiness.name}
          </div>
          <div className="text-xs text-grey-500 dark:text-muted-foreground">
            {endorsement.fromBusiness.category} ·{" "}
            {new Date(endorsement.createdAt).toLocaleDateString()}
          </div>
        </div>
      </div>
      {/* Guarded because the field is nullable in principle — an unguarded
          interpolation renders a bordered blockquote containing two bare
          quote marks, which reads as a bug rather than as absence. */}
      {endorsement.testimonial && (
        <blockquote className="mt-4 border-l-2 border-yellow pl-4 text-sm italic text-grey-700 dark:text-foreground">
          "{endorsement.testimonial}"
        </blockquote>
      )}
    </div>
  );
}

// Arriving via a Link that set state={{ from, label }} (the NFC tap page,
// the Network tab) returns you there instead of always dropping back to
// the directory — a bookmark or direct visit has no such state, so it
// falls back to the directory in that case.
function useBackLink(inApp, isOwn) {
  const location = useLocation();
  if (location.state?.from) {
    return { to: location.state.from, label: location.state.label ?? "Back" };
  }
  // Your own profile, reached without a "from" (a shared link, a refresh):
  // back means your Profile page, not the directory.
  if (inApp && isOwn) return { to: "/app/profile", label: "Back to your profile" };
  return { to: inApp ? "/app/directory" : "/directory", label: "Back to directory" };
}

// `business` is for the card tap page (pages/CardTap.jsx), which shows this
// same profile under its own header.
// It has already loaded the business to resolve the card, so it hands it
// over: fetching again would also record the visit twice in the business's
// viewer count.
// `footer` is the card tap page's action bar, pinned to the bottom of the
// screen; the page leaves room under the last section so it never covers it.
function BusinessProfile({ inApp = false, business: preloaded = null, footer = null }) {
  const params = useParams();
  const id = preloaded?.id ?? params.id;
  const { business: actingBusiness } = useAuth();
  const backLink = useBackLink(inApp, Boolean(actingBusiness && actingBusiness.id === id));
  const { connectionStateWith, connect, disconnect } = useConnections();
  const [endorsementOpen, setEndorsementOpen] = useState(false);
  const [business, setBusiness] = useState(preloaded);
  const [error, setError] = useState(null);
  const [loadedId, setLoadedId] = useState(preloaded ? preloaded.id : null);
  const [connecting, setConnecting] = useState(false);
  // Whether the bell is on for this business. Below Pro the list 402s, which
  // correctly reads as "off": they can't have turned any on.
  const [watching, setWatching] = useState(false);
  const refreshWatching = useCallback(
    () =>
      fetchWatches()
        .then((rows) => setWatching(rows.some((w) => w.business.id === id)))
        .catch(() => setWatching(false)),
    [id],
  );
  useEffect(() => {
    if (!inApp || !id) return undefined;
    let live = true;
    fetchWatches()
      .then((rows) => live && setWatching(rows.some((w) => w.business.id === id)))
      .catch(() => live && setWatching(false));
    return () => {
      live = false;
    };
  }, [inApp, id]);

  useEffect(() => {
    if (preloaded) return undefined;
    let cancelled = false;
    fetchBusiness(id)
      .then((result) => {
        if (cancelled) return;
        setBusiness(result);
        setError(null);
        setLoadedId(id);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.status === 404 ? "notfound" : "error");
        setLoadedId(id);
      });
    return () => {
      cancelled = true;
    };
  }, [id, preloaded]);

  const status = loadedId !== id ? "loading" : (error ?? "ready");
  const profilePath = `/business/${encodeURIComponent(id)}`;
  const profileDescription = business
    ? [business.description, `${business.name} is a ${business.category} business${business.location ? ` in ${business.location}` : ""} on ABRI.`]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .slice(0, 157)
    : "View verified public business information on ABRI.";
  const profileSchema = business
    ? {
        "@context": "https://schema.org",
        "@type": "Organization",
        "@id": `${SITE_ORIGIN}${profilePath}#organization`,
        name: business.name,
        url: `${SITE_ORIGIN}${profilePath}`,
        description: business.description || profileDescription,
        ...(business.website ? { sameAs: [business.website] } : {}),
        ...(business.address ? { address: { "@type": "PostalAddress", streetAddress: business.address, addressCountry: "MY" } } : {}),
        ...(Number.isFinite(business.lat) && Number.isFinite(business.lng)
          ? { geo: { "@type": "GeoCoordinates", latitude: business.lat, longitude: business.lng } }
          : {}),
        ...(business.services?.length ? { knowsAbout: business.services } : {}),
        ...(business.ssm ? { identifier: business.ssm } : {}),
      }
    : undefined;
  const profileSeo = (
    <Seo
      title={business ? `${business.name} — ${business.category} in ${business.location || "Malaysia"}` : "Business Profile"}
      description={profileDescription}
      path={profilePath}
      type={business ? "profile" : "website"}
      noindex={inApp || !business}
      jsonLd={profileSchema}
    />
  );

  // Submitting an endorsement no longer changes anything visible immediately —
  // it's pending until the receiver accepts (see the Endorsement review state
  // machine) — but refetching keeps this page consistent with the
  // backend rather than silently going stale.
  function refetchBusiness() {
    fetchBusiness(id)
      .then(setBusiness)
      .catch(() => {});
  }

  // Deliberately NOT part of `canEndorse` below. The plan gate decides what
  // the button DOES, not whether it renders — a Free member browsing the
  // directory is exactly who this feature is being sold to, and hiding the
  // button from them would hide the pitch too. Every other clause in
  // `canEndorse` is a fact about the pair (wrong tier, own business, already
  // endorsed) that no amount of money changes, which is why those still hide
  // it. See components/app/UpgradePrompt.jsx.
  const endorsementGate = useUpgradeGate("giveEndorsement");
  const canEndorse =
    inApp &&
    ENDORSABLE_VERIFICATION_LEVELS.has(actingBusiness?.verificationLevel) &&
    isEndorsable(business, actingBusiness);
  // Governs both buttons below: you have to be in the app, looking at
  // somebody else, and that somebody has to be claimed. An unclaimed listing
  // has no owner to agree to a connection or to generate anything worth
  // following.
  const canRelate =
    inApp &&
    actingBusiness &&
    business &&
    actingBusiness.id !== business.id &&
    business.verificationLevel !== UNCLAIMED;

  // Four states, not two, since connections became mutual — see
  // connectionStateWith in ConnectionsContext. Resolved here rather than in
  // the JSX so the button below reads as one switch on one value.
  const { state: connectState, connection } = canRelate
    ? connectionStateWith(business.id)
    : { state: "none", connection: null };

  // Sends a request, or accepts theirs. The server handles the second case
  // inside POST /connections — pressing Connect on someone who already asked
  // you IS accepting, and bouncing them to the Requests tab to press a second
  // button would be asking the same question twice.
  async function handleConnect() {
    setConnecting(true);
    const wasIncoming = connectState === "incoming";
    const result = await connect(business.id, SOURCE_DIRECTORY);
    setConnecting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    // Worded from what actually happened, not from what was pressed. A
    // directory connect normally lands "pending", and telling someone
    // "Connected" when the other side hasn't answered is the exact lie the
    // approval step was added to stop.
    if (wasIncoming || result.connection?.status === "accepted") {
      toast.success(`You're connected with ${business.name}. Their news now shows on your Home.`);
    } else {
      toast.success(`Request sent. You'll be connected once ${business.name} accepts.`);
    }
  }

  async function handleWithdraw() {
    if (!connection) return;
    setConnecting(true);
    const result = await disconnect(connection.id);
    setConnecting(false);
    if (result.ok) toast(`Withdrew your request to ${business.name}`);
    else toast.error(result.error);
  }

  if (status === "loading") {
    return (
      <>
        {profileSeo}
        <div className="mx-auto max-w-[1200px] px-6 py-24 text-center">
          <p className="text-grey-600 dark:text-muted-foreground">Loading…</p>
        </div>
      </>
    );
  }

  if (status !== "ready") {
    return (
      <>
        {profileSeo}
        <div className="mx-auto max-w-[1200px] px-6 py-24 text-center">
          <p className="text-grey-600 dark:text-muted-foreground">
            {status === "notfound"
              ? "We couldn't find that business."
              : "Something went wrong loading this business. Please try again."}
          </p>
          <Link
            to={backLink.to}
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline dark:text-foreground"
          >
            <ArrowLeft className="size-4" />
            {backLink.label}
          </Link>
        </div>
      </>
    );
  }

  const isUnclaimed = business.verificationLevel === UNCLAIMED;

  // Connect / Endorse, shown in the header card beside the
  // verification badge.
  const actions = (
    <>
      {canRelate &&
        (connectState === "connected" ? (
          <Button size="sm" variant="secondary" disabled>
            Connected
          </Button>
        ) : connectState === "requested" ? (
          // Live, not disabled: "Requested" with no way out strands
          // the member on a request they can't take back. This is
          // the withdraw affordance, and the only place one exists
          // outside the Requests tab.
          <Button
            size="sm"
            variant="secondary"
            onClick={handleWithdraw}
            disabled={connecting}
          >
            <Clock className="h-3.5 w-3.5" />
            {connecting ? "Withdrawing…" : "Requested · Withdraw"}
          </Button>
        ) : connectState === "incoming" ? (
          <Button
            size="sm"
            onClick={handleConnect}
            disabled={connecting}
          >
            {connecting ? "Accepting…" : "Accept request"}
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={handleConnect}
            disabled={connecting}
            title="They get a request to accept. Once connected, their news shows on your Home."
          >
            {connecting ? "Sending…" : "Connect"}
          </Button>
        ))}
      {canEndorse && (
        <Button
          size="sm"
          variant="outline"
          onClick={endorsementGate.guard(() => setEndorsementOpen(true))}
        >
          Endorse
        </Button>
      )}
      {/* The bell. Works on unclaimed listings too: "tell me when the
          owner claims this" is half the reason it exists. */}
      {inApp && actingBusiness && business && actingBusiness.id !== business.id && (
        <WatchButton business={business} watching={watching} onChanged={refreshWatching} iconOnly />
      )}
    </>
  );

  // The standard sections, in order — see components/business/ProfileSections.jsx.
  const sections = (
    <>
      {/* Contact first: finding or reaching the business is why most
          visitors land here, and on a seeded listing it's most of what
          there is. */}
      <ContactSection business={business} first hideClaim={Boolean(inApp && actingBusiness)} />
      <AboutSection business={business} />
      <VerificationSection business={business} />
      <EndorsementsSection business={business} EndorsementCard={EndorsementCard} />
      <PortfolioSection business={business} />
      <CardSection business={business} />
    </>
  );

  return (
    <>
      {profileSeo}
      <div className={`mx-auto max-w-5xl px-6 py-10 ${footer ? "pb-44 sm:pb-36" : ""}`}>
      <Link
        to={backLink.to}
        className="inline-flex items-center gap-1.5 text-sm font-bold text-grey-600 hover:text-ink dark:text-muted-foreground dark:hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        {backLink.label}
      </Link>

      <ProfileCardHeader business={business} actions={actions}>
        {/* A member who already runs a business isn't going to claim this
            one; tell them what they CAN do instead. */}
        {isUnclaimed &&
          (inApp && actingBusiness ? (
            <p className="mt-6 rounded-xl border border-border bg-secondary/50 p-4 text-sm text-muted-foreground">
              This business hasn&rsquo;t joined ABRI yet, so you can&rsquo;t connect or endorse. Tap the bell to hear
              when its owner claims it.
            </p>
          ) : (
            <ClaimStrip business={business} />
          ))}
        {sections}
      </ProfileCardHeader>

      {canEndorse && (
        <>
          <EndorseDialog
            open={endorsementOpen}
            onOpenChange={setEndorsementOpen}
            targetBusiness={business}
            onSuccess={refetchBusiness}
          />
          <UpgradePrompt gate={endorsementGate} />
        </>
      )}

        {footer}
      </div>
    </>
  );
}

export { BusinessProfile };
