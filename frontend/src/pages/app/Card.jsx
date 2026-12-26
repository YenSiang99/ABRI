import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Radio, ArrowUpRight, Copy, Check } from "lucide-react";
import { fetchMyCard, reissueMyCard } from "@/lib/api/cards";
import { toast } from "@/lib/toast";
import { useBlocked } from "@/components/app/Blocked";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { membershipTierAllows } from "@/lib/membershipTiers";
import { CLAIMED } from "@/lib/verificationLevels";
import { verificationLevelLabel } from "@/lib/trustLabels";
import { AbriMark } from "@/components/layout/AbriMark";
import { PageFrame } from "@/components/app/SectionLayout";

// Uses whatever host the app is actually running on (Vercel preview/prod
// domain today, abri.my once that's live) rather than a hardcoded domain,
// so the displayed landing URL always matches a link that really works.
function landingHost() {
  return typeof window !== "undefined" ? window.location.host : "abri.my";
}

// The card's link, /c/<secret token>. Whoever holds it can make an instant
// "card tap" connection, so it is fetched from the server rather than built
// from the business id, and it can be replaced if it ends up somewhere it
// shouldn't (a screenshot, a shared chat).
function CardLink() {
  const [card, setCard] = useState(null);
  const [failed, setFailed] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchMyCard()
      .then((c) => !cancelled && setCard(c))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  async function replace() {
    // window.confirm is fine here: a deliberate, rare, destructive action.
    if (!window.confirm("Replace your card link? Your current card and any QR code with the old link stop working straight away.")) return;
    setReplacing(true);
    try {
      setCard(await reissueMyCard());
      toast("Card link replaced. The old one no longer works.");
    } catch (err) {
      toast(err.message ?? "Couldn't replace the link. Try again.");
    } finally {
      setReplacing(false);
    }
  }

  async function copy(url) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Couldn't copy the link. Select it and copy it by hand.");
    }
  }

  if (failed) return <p className="text-sm text-muted-foreground">Couldn't load your card link.</p>;
  if (!card) return <p className="text-sm text-muted-foreground">Loading your card link…</p>;

  const path = `/c/${card.token}`;
  const fullUrl = `${window.location.origin}${path}`;
  return (
    <>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">Opens</span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-mono text-xs text-foreground">{`${landingHost()}${path}`}</span>
          <button
            type="button"
            onClick={() => copy(fullUrl)}
            aria-label={copied ? "Link copied" : "Copy card link"}
            title={copied ? "Copied" : "Copy link"}
            className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </span>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Anyone with this link can connect with you instantly, as if they'd tapped your card. Keep it on
        the card, not in posts or chats.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Link
          to={path}
          state={{ from: "/app/profile/you", label: "Back to your profile" }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground underline underline-offset-4"
        >
          See what a tap shows <ArrowUpRight className="h-4 w-4" />
        </Link>
        <button
          type="button"
          onClick={replace}
          disabled={replacing}
          className="text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50"
        >
          {replacing ? "Replacing…" : "Replace card link"}
        </button>
      </div>
    </>
  );
}

// The card artwork, shared by the Plus page and the Free preview so the two
// can't drift into showing different objects — the preview's whole job is to
// be the thing that arrives in the post.
//
// Every field on it is REAL, read from the logged-in business. That is what
// makes the preview worth showing at all; a mocked-up card with someone
// else's name on it would sell nothing.
//
// `preview` changes exactly one thing: the bottom-right legend. "TAP TO
// VERIFY" describes a card that exists and is in someone's hand, which is
// false until it is printed — and the card face is the part most likely to be
// screenshotted away from the caption explaining it. The label has to travel
// with the image.
function CardFace({ business, preview = false }) {
  return (
    <div className="relative aspect-[1.586/1] overflow-hidden rounded-3xl border border-foreground/10 bg-foreground p-8 text-background shadow-2xl">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[10px] font-medium uppercase tracking-[0.2em] opacity-60">
            ABRI · Verified Business Network
          </div>
          <div className="mt-8 text-2xl font-semibold tracking-tight">{business.name}</div>
          <div className="mt-0.5 text-sm opacity-70">{business.category}</div>
          <div className="mt-1 text-xs opacity-50">{business.location}</div>
          {/* The verification level, in sans, on the card FRONT. It used to be
              printed in the footer's mono as "Tier L2" — the typeface reserved
              for billing, a hundred pixels above a mono "Included in Plus"
              chip, which made an earned signal look like a bought one. This
              also makes BusinessProfile.jsx's promise true: verification
              status renders before contact details on every tap. */}
          <div className="mt-2 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-80">
            {verificationLevelLabel[business.verificationLevel]}
          </div>
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white">
          <AbriMark onLight className="h-6" />
        </div>
      </div>
      <div className="absolute right-8 bottom-6 left-8 flex items-end justify-between font-mono text-[10px] opacity-70">
        <span>
          {business.verificationLevel !== CLAIMED
            ? `SSM ${business.ssm}`
            : business.ssm
              ? "SSM BEING CHECKED"
              : "SSM NOT ADDED YET"}
        </span>
        {preview ? (
          <span>PREVIEW · NOT YET PRINTED</span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <Radio className="h-3 w-3" /> TAP TO VERIFY
          </span>
        )}
      </div>
    </div>
  );
}

function GetCard() {
  const { refreshAccount } = useAuth();
  const blocked = useBlocked();
  const [busy, setBusy] = useState(false);

  async function get() {
    setBusy(true);
    try {
      await fetchMyCard();
      // It went through: they were verified or upgraded since this loaded.
      await refreshAccount();
    } catch (err) {
      if (!blocked.explain(err)) toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button className="mt-5" onClick={get} disabled={busy}>
        Get my card
      </Button>
      {blocked.dialog}
    </>
  );
}

// Shared by the preview and the real thing.
function CardFrame({ children }) {
  return (
    <PageFrame title="NFC card" description="Tap it on a phone to share your details and show you're a verified business.">
      {children}
    </PageFrame>
  );
}

function Card() {
  const { business } = useAuth();

  // Not verified yet, or on Free: the card is SHOWN, with their own details on
  // it, and "Get my card" says what's missing. The server decides which reason
  // applies (backend routes/cards.js) and mints no link until neither does.
  if (business.verificationLevel === CLAIMED || !membershipTierAllows(business.membershipTier, "nfcCard")) {
    return (
      <CardFrame>
        <div className="max-w-xl">
          <CardFace business={business} preview />
          <p className="mt-6 text-sm text-muted-foreground">
            Your card, with your real details. One tap opens your profile, badge and endorsements on their phone.
          </p>
          <GetCard />
        </div>
      </CardFrame>
    );
  }

  // A member whose plan includes the card. Until 12 Oct 2026 this branch
  // showed a status panel ("Active · Founding batch · shipped Jan 2026", Card
  // ID ABRI-0187, the same for everyone), six invented taps with an 83%
  // conversion rate, and two buttons that only fired a toast. Every founding
  // member is on Pro, so every one of them would have read that as their
  // card's record. Nothing is printed or posted yet and nothing records a
  // tap, so this says exactly that. When ordering and a taps table exist,
  // their real figures go here.
  return (
    <CardFrame>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <CardFace business={business} preview />
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 lg:col-span-2">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Status</div>
          <div className="mt-2 flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-muted-foreground/50" />
            <span className="text-lg font-semibold text-foreground">Not printed yet</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Your plan includes the card. We'll get in touch to confirm the details before it's
            printed and posted.
          </p>

          <div className="mt-6 border-t border-border pt-6">
            <CardLink />
          </div>
        </div>
      </div>

      <p className="mt-8 text-sm text-muted-foreground">
        Taps are counted from the day your card is in use, and show up here.
      </p>
    </CardFrame>
  );
}

export { Card };
