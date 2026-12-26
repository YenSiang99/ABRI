import { useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { FEATURE_MIN_MEMBERSHIP_TIER, membershipTierAllows, membershipTierLabel } from "@/lib/membershipTiers";

// What a Plus or Pro extra is, shown when somebody presses it: the bell, a
// hidden viewer, the example check. Anything that SENDS something uses
// components/app/Blocked.jsx, which shows the server's own answer.
//
// The button always stays visible and live; only the server enforces.

// Per-feature copy, in one place so the same gate reads identically wherever
// it's hit.
//
// Each entry sells the OUTCOME rather than restating the lock. "X is part of
// Pro" is the title's job; the description's job is why anyone
// wants it.
const UPGRADE_COPY = {
  // The viewer-side gates. Every other entry here sells something that makes
  // OTHER people trust you; these sell tools for judging other people.
  // Worded from what the member gets, not from what is withheld — because
  // nothing is: each one adds something that does not exist for a stranger.
  // See the "viewer-side gates" block in backend/src/lib/entitlements.js.
  networkOverlap: {
    title: "Seeing who you both know is part of Plus",
    description:
      "When you look at a business, Plus shows which of the members endorsing them are already in your network. A badge says a document was checked; this says somebody you trust has worked with them.",
  },
  watchBusinesses: {
    title: "Watching a business is part of Pro",
    description:
      "We'll tell you the moment their verification changes — including when an unclaimed listing finally gets claimed. They're never told you're watching.",
  },
  checkHistory: {
    title: "Check history is part of Pro",
    description:
      "Keep a record of every business you've checked and what their standing was at the time, so you can show what you knew when you decided.",
  },

  profileViewers: {
    title: "Seeing who viewed you is part of Pro",
    description:
      "Pro shows the name, category and standing of each business that opened your profile, and which came back. Businesses browsing privately stay unnamed.",
  },
  // Endorsing, accepting, replying, posting, connecting and the card aren't
  // here: the server refuses those and components/app/Blocked.jsx shows why.
};

// `feature` is a key of FEATURE_MIN_MEMBERSHIP_TIER. Returns everything a call site
// needs to run the pattern:
//
//   allowed  — plain boolean, for the cases that want to render something
//              different rather than intercept a click (a hint line, a
//              disabled-looking variant).
//   guard    — wraps a click handler. Runs it when allowed; opens the
//              prompt when not. This is the usual call site:
//                  onClick={gate.guard(() => setEndorsementOpen(true))}
//   open/setOpen — the dialog's state, passed straight back via <UpgradePrompt
//              gate={gate} /> somewhere in the same subtree.
//
// Read through useAuth rather than taking a business prop, because every
// call site is asking about the LOGGED-IN member's own plan. A gate keyed on
// someone else's plan is a different question (see BusinessProfile's endorsements
// tab) and shouldn't be able to reuse this by accident.
function useUpgradeGate(feature) {
  const { business } = useAuth();
  const [open, setOpen] = useState(false);
  const allowed = membershipTierAllows(business?.membershipTier, feature);

  function guard(action) {
    return (...args) => {
      if (allowed) return action?.(...args);
      setOpen(true);
      return undefined;
    };
  }

  return { feature, allowed, open, setOpen, guard };
}

// Renders nothing until the gate opens it, so it's safe to drop next to the
// button it guards rather than hoisting it to the page root.
function UpgradePrompt({ gate }) {
  const copy = UPGRADE_COPY[gate.feature];
  const plan = membershipTierLabel[FEATURE_MIN_MEMBERSHIP_TIER[gate.feature]];

  // A missing entry means someone added a feature to FEATURE_MIN_MEMBERSHIP_TIER and
  // wired a gate to it without writing the pitch. Rendering an empty dialog
  // would look like a bug in the button; rendering nothing at all makes the
  // button look broken. Neither is worth guessing over, so say it plainly —
  // this only ever fires in development, where the copy is still being
  // written.
  if (!copy) {
    console.warn(`[UpgradePrompt] No copy for feature ${JSON.stringify(gate.feature)}.`);
    return null;
  }

  return (
    <Dialog open={gate.open} onOpenChange={gate.setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          {/* Same squared mono chip as the sidebar's plan label and
              LockedFeature's, for the same reason: it has to read as
              billing, not as a third trust signal beside the verification
              level and the endorsement level. See schema.prisma's membershipTier
              comment. */}
          <span className="w-fit rounded-sm border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
            {plan}
          </span>
          <DialogTitle className="mt-2">{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        <DialogFooter>
          {/* "Not now" rather than "Cancel": this dialog interrupted
              something the member was trying to do, and the dismiss should
              read as postponing the pitch, not as abandoning their action. */}
          <Button variant="ghost" onClick={() => gate.setOpen(false)}>
            Not now
          </Button>
          <Button
            render={<Link to="/app/settings/plan" />}
            nativeButton={false}
            onClick={() => gate.setOpen(false)}
          >
            See tiers
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Hook and component ship together, which trips react-refresh/only-export-
// components — the same error the five files in src/context/ already carry
// for the same provider-plus-hook shape. Kept deliberately: the two are one
// pattern (`const gate = useUpgradeGate(...)` then `<UpgradePrompt gate={gate} />`)
// and splitting them would put two import lines at every call site of
// something meant to be reached for often. The cost is dev-time HMR
// granularity in this one file.
export { UpgradePrompt, useUpgradeGate };
