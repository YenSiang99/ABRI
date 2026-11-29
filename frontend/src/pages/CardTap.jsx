import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft, Check, Radio, Users } from "lucide-react";

import { fetchBusiness } from "@/lib/api/businesses";
import { resolveCard } from "@/lib/api/cards";
import { useConnections } from "@/context/ConnectionsContext";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { BusinessProfile } from "@/pages/BusinessProfile";
import { ProfileCardHeader } from "@/components/business/ProfileCardHeader";
import { UNCLAIMED } from "@/lib/verificationLevels";

function BackLink() {
  return (
    <Link
      to="/directory"
      className="inline-flex items-center gap-1.5 text-sm font-bold text-grey-600 hover:text-ink dark:text-muted-foreground dark:hover:text-foreground"
    >
      <ArrowLeft className="size-4" />
      Back to directory
    </Link>
  );
}

// Green is the tap page's one signal that something just HAPPENED: the tap
// registered, and later that you're connected. Everything else on the page
// is the business's ordinary profile.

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
  const { isAuthenticated, business: myBusiness, loading: authLoading } = useAuth();
  const { isConnected, connect } = useConnections();
  // Holds the token this page has already fired a POST for, so a re-render
  // doesn't fire a second one but navigating to a different card does.
  const attemptedRef = useRef(null);
  const [business, setBusiness] = useState(null);
  const [error, setError] = useState(null);
  const [loadedId, setLoadedId] = useState(null);
  // The connect attempt: idle → connecting → connected | already | error.
  // Carries the card it belongs to, so moving to another card drops the
  // previous result without an effect to reset it.
  const [connectState, setConnectState] = useState({ id: null, phase: "idle", error: null });

  useEffect(() => {
    let cancelled = false;
    resolveCard(token)
      .then((businessId) => fetchBusiness(businessId))
      .then((result) => {
        if (cancelled) return;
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
        <BackLink />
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

  // The page IS the business's profile (pages/BusinessProfile.jsx), the same
  // sections /business/:id shows. Its header card is the same one too, with a
  // green "Card tapped" pill the yellow wash ripples out from as it opens.
  // The action bar is pinned at the bottom.
  return (
    <BusinessProfile
      business={business}
      header={<ProfileCardHeader business={business} tapped />}
      footer={renderBar()}
    />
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
