import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowRight, Check, Radio, Users } from "lucide-react";

import { fetchBusiness } from "@/lib/api/businesses";
import { cardContactUrl, resolveCard } from "@/lib/api/cards";
import { useConnections } from "@/context/ConnectionsContext";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { NameCard } from "@/components/business/NameCard";
import { BackLink } from "@/components/routing/BackLink";
import { UNCLAIMED } from "@/lib/verificationLevels";


// A tap opens a NAME card: the person whose card it is as the headline, their
// business as the company line, Save contact and quick actions, then a short
// word about the business and the way to its full profile. Since 30 Nov 2026;
// before that a tap opened the whole business profile, which read as the
// company's page rather than the person who handed you the card.
//
// Green is the page's one signal that something just HAPPENED: the tap
// registered, and later that you're connected.

// Bottom: what the tap does, pinned where a thumb is, since a card is tapped
// with a phone. Green once the connection has been made.
function TapBar({ tone = "default", icon: Icon = Radio, title, body, children }) {
  const done = tone === "success";
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-grey-200 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6 sm:py-4 dark:border-border dark:bg-background/90">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            className={
              "grid size-10 flex-none place-items-center rounded-2xl " +
              (done ? "bg-emerald-500 text-white" : "bg-ink text-yellow dark:bg-foreground dark:text-background")
            }
          >
            <Icon className="size-5" strokeWidth={done ? 3 : 2} aria-hidden />
          </span>
          <div className="min-w-0">
            <p
              className={
                "font-display text-[15px] leading-snug font-bold " +
                (done ? "text-emerald-700 dark:text-emerald-300" : "text-ink dark:text-foreground")
              }
            >
              {title}
            </p>
            {body && <p className="text-[13px] leading-snug text-grey-600 dark:text-muted-foreground">{body}</p>}
          </div>
        </div>
        {children && <div className="flex flex-none gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">{children}</div>}
      </div>
    </div>
  );
}

function CardTap() {
  // The card's secret token. The business id is only learned from the
  // server, after the token resolves.
  const { token } = useParams();
  const location = useLocation();
  const hasHistory = (window.history.state?.idx ?? 0) > 0;
  const { isAuthenticated, business: myBusiness, loading: authLoading } = useAuth();
  const { isConnected, connect } = useConnections();
  // Holds the token this page has already fired a POST for, so a re-render
  // doesn't fire a second one but navigating to a different card does.
  const attemptedRef = useRef(null);
  const [business, setBusiness] = useState(null);
  // The card's own answer: { person, contact } (lib/api/cards.js).
  const [card, setCard] = useState(null);
  const [error, setError] = useState(null);
  const [loadedId, setLoadedId] = useState(null);
  // The connect attempt: idle → connecting → connected | already | error.
  // Carries the card it belongs to, so moving to another card drops the
  // previous result without an effect to reset it.
  const [connectState, setConnectState] = useState({ id: null, phase: "idle", error: null });

  useEffect(() => {
    let cancelled = false;
    resolveCard(token)
      .then((resolved) => fetchBusiness(resolved.businessId).then((result) => [resolved, result]))
      .then(([resolved, result]) => {
        if (cancelled) return;
        setCard(resolved);
        setBusiness(result);
        setError(null);
        setLoadedId(token);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.status === 404 ? "notfound" : "error");
        setLoadedId(token);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const status = loadedId !== token || authLoading ? "loading" : (error ?? "ready");
  const isThisCard = connectState.id === token;
  const connectPhase = isThisCard ? connectState.phase : "idle";
  const connectError = isThisCard ? connectState.error : null;

  const isSelf = isAuthenticated && Boolean(business) && myBusiness?.id === business.id;
  const alreadyConnected = Boolean(myBusiness && business && isConnected(business.id));
  // The POST is idempotent and says whether it created the edge, so it is
  // the authority; `alreadyConnected` only skips a pointless request.
  const canConnect =
    isAuthenticated &&
    myBusiness &&
    business &&
    !isSelf &&
    business.verificationLevel !== UNCLAIMED &&
    !alreadyConnected;

  // Sends the token, never the business id: the server only treats it as a
  // tap when it can resolve the card itself.
  async function attemptConnect(target) {
    setConnectState({ id: target, phase: "connecting", error: null });
    const result = await connect({ cardToken: target });
    setConnectState(
      result.ok
        ? { id: target, phase: result.created ? "connected" : "already", error: null }
        : { id: target, phase: "error", error: result.error },
    );
  }

  useEffect(() => {
    if (!canConnect || attemptedRef.current === token) return;
    // Set before the await: past the first suspension point a second
    // invocation has already read the old value.
    attemptedRef.current = token;
    attemptConnect(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canConnect, token]);

  // Before there's a business to show: reading, a bad card, or offline.
  if (status !== "ready" || !business) {
    return (
      <div className="mx-auto max-w-[640px] px-6 py-16">
        <BackLink fallback={{ to: "/directory", label: "Back to directory" }} />
        <div className="mt-6 rounded-lg border border-grey-200 bg-white p-8 text-center dark:border-border dark:bg-card">
          <p className="text-sm text-grey-600 dark:text-muted-foreground">
            {status === "loading"
              ? "Reading this card…"
              : status === "notfound"
                ? "This card isn't active. It may have been replaced with a new one."
                : "Couldn't reach ABRI to read this card. Check your connection and try again."}
          </p>
        </div>
      </div>
    );
  }

  const services = business.services ?? [];
  return (
    <div className="mx-auto max-w-[480px] px-4 pt-6 pb-48 sm:px-6 sm:pt-10">
      {/* Only when there's somewhere to go back to: someone who tapped a
          physical card landed here cold and has no "back". Your own card
          always has one, your profile. */}
      {(hasHistory || isSelf || location.state?.from) && (
        <BackLink
          fallback={{ to: "/app/profile/you", label: "Back to your profile" }}
          className="mb-4"
        />
      )}
      <NameCard
        business={business}
        person={card?.person ?? null}
        contact={card?.contact}
        saveContactHref={cardContactUrl(token)}
        ownCard={isSelf}
      />

      {/* The business behind the card, briefly. The whole profile is one tap
          away; this page is about the person. */}
      <section className="mt-4 rounded-3xl border border-grey-200 bg-white p-5 md:p-6 dark:border-border dark:bg-card">
        <h2 className="text-xs font-semibold tracking-wider text-grey-500 uppercase dark:text-muted-foreground">
          About {business.name}
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-grey-700 dark:text-foreground/80">
          {business.description || `${business.category} in ${business.location}.`}
        </p>
        {services.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {services.slice(0, 6).map((service) => (
              <span
                key={service}
                className="rounded-full border border-grey-200 bg-surface px-3 py-1 text-[13px] text-grey-700 dark:border-border dark:bg-secondary dark:text-secondary-foreground"
              >
                {service}
              </span>
            ))}
          </div>
        )}
        <Link
          to={`/business/${business.id}`}
          state={{ from: location.pathname, label: "Back to card" }}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline hover:underline-offset-4 dark:text-foreground"
        >
          View full business profile
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </section>

      {renderBar()}
    </div>
  );

  // Which bar, from who is looking and what the tap did. Called, not
  // rendered as a component: one defined in here would be a new type on
  // every render and remount each time.
  function renderBar() {
    if (business.verificationLevel === UNCLAIMED) {
      return (
        <TapBar title="This business isn't on ABRI yet" body="There's no owner to connect with. Is it yours?">
          <Button render={<Link to={`/register?business=${business.id}`} />} nativeButton={false}>
            Claim this business
          </Button>
        </TapBar>
      );
    }

    if (isSelf) {
      return <TapBar title="That's your own card" body="This is what people see when they tap it." />;
    }

    // Logged in without a business to connect from: an admin, or a claimant
    // still in review.
    if (isAuthenticated && !myBusiness) {
      return (
        <TapBar
          title="Nothing to connect from yet"
          body="Once your claim is approved, tap this card again to connect."
        />
      );
    }

    if (isAuthenticated && connectPhase === "error") {
      return (
        <TapBar title={`Couldn't connect with ${business.name}`} body={connectError}>
          {/* The tap itself can't be repeated, so the retry lives here. */}
          <Button onClick={() => attemptConnect(token)}>Try again</Button>
        </TapBar>
      );
    }

    if (isAuthenticated && (alreadyConnected || connectPhase === "connected" || connectPhase === "already")) {
      // Only the server's answer can call it new.
      const isNew = connectPhase === "connected";
      return (
        <TapBar
          tone="success"
          icon={Check}
          title={isNew ? "You're now connected" : "You're already connected"}
          body={`${business.name} is in your network, and you're in theirs.`}
        >
          <Button render={<Link to="/app/network/connections" />} nativeButton={false}>
            <Users className="size-4" />
            View your network
          </Button>
        </TapBar>
      );
    }

    if (isAuthenticated) {
      return <TapBar title={`Adding ${business.name} to your network…`} />;
    }

    // Logged out. Login returns here through ProtectedRoute's state.from and
    // connects on arrival; register carries the card in the URL, because a
    // claim under review can finish days later in another tab.
    return (
      <TapBar
        title={`You've just tapped ${business.name}'s card`}
        body="Log in or register to connect. You'll be added to each other's network."
      >
        <Button render={<Link to="/login" state={{ from: location }} />} nativeButton={false}>
          Log in to connect
        </Button>
        <Button
          variant="outline"
          render={<Link to={`/register?card=${encodeURIComponent(token)}`} />}
          nativeButton={false}
        >
          Register to connect
        </Button>
      </TapBar>
    );
  }
}

export { CardTap };
