import { useState } from "react";
import { Bell, BellRing } from "lucide-react";

import { Button } from "@/components/ui/button";
import { UpgradePrompt, useUpgradeGate } from "@/components/app/UpgradePrompt";
import { watchBusiness, unwatchBusiness } from "@/lib/api/watches";
import { toast } from "@/lib/toast";

// "Tell me when this business gets claimed, or verified, or loses it."
//
// The Pro tool that turns a one-off check into a reason to come back — and
// the feature routes/follows.js named and declined to build: "'Tell me when
// this gets claimed' is a better feature and the reason to revisit that line."
//
// NOT A FOLLOW, and the difference is visible right here: this button is
// offered on UNCLAIMED listings, where Follow is refused. A follow watches
// what somebody does and an unclaimed listing does nothing; a watch watches a
// FACT, and "nobody has claimed this yet" is exactly the fact worth being
// told about.
//
// Fully styled below Pro, never hidden. The click is what the gate
// intercepts — the UpgradePrompt doctrine, and the only honest way to sell
// something: reach for it and be told the price, rather than never learning
// it existed.
// `iconOnly` is for the directory grid, where this button is positioned OVER
// the card rather than under it. A labelled button there would either cover
// the business name or push the card's own layout around; the bell alone is
// the whole control, and the state it can be in is two.
//
// The label does not disappear, it moves — title and aria-label carry it, so
// the control is still named for a screen reader and on hover. An icon button
// with no accessible name is a button nobody can describe.
function WatchButton({
  business,
  watching,
  onChanged,
  size = "sm",
  iconOnly = false,
}) {
  const gate = useUpgradeGate("watchBusinesses");
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      if (watching) {
        await unwatchBusiness(business.id);
        toast(`Notifications off for ${business.name}`);
      } else {
        await watchBusiness(business.id);
        // Says what it will actually do, and that nobody is told — the same
        // honesty the follow toast carries. A member who thinks watching
        // notifies the business has been misled by the button.
        toast.success(`Notifications on for ${business.name}`, {
          description: "You'll hear when they're endorsed, post something, or their verification changes. They aren't told.",
        });
      }
      await onChanged?.();
    } catch (err) {
      // A 402 that slipped past the client-side gate — a tier that lapsed
      // mid-session, say. Open the prompt rather than toasting what reads
      // like a fault.
      if (err.requiredMembershipTier) gate.setOpen(true);
      else toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  // A bell, like YouTube's: outlined when off, filled when on. The label
  // only appears where there's room (iconOnly=false).
  const label = watching
    ? `Notifications on for ${business.name}. Click to turn off.`
    : `Get notified about ${business.name}: new endorsements, posts and verification changes`;
  const Icon = watching ? BellRing : Bell;

  return (
    <>
      <Button
        size={iconOnly ? "icon" : size}
        variant={watching ? "secondary" : "outline"}
        disabled={busy}
        onClick={gate.guard(toggle)}
        title={label}
        aria-label={iconOnly ? label : undefined}
        aria-pressed={watching}
      >
        <Icon className={`${iconOnly ? "" : "mr-1.5 "}h-3.5 w-3.5 ${watching ? "fill-current text-yellow-ink dark:text-yellow" : ""}`} />
        {!iconOnly && (watching ? "Notifications on" : "Notify me")}
      </Button>
      <UpgradePrompt gate={gate} />
    </>
  );
}

export { WatchButton };
