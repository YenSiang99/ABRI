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
import { membershipTierLabel } from "@/lib/membershipTiers";

// SHOW FIRST, EXPLAIN ON ACTION. Screens look the same whatever a member's
// verification or plan: no locked panels, no greyed-out buttons. They press
// the real button, the server refuses, and this says why and what to do.
// The words and numbers come from the server (backend lib/limits.js and
// lib/verificationGate.js), so they can't disagree with the rule.
//
//   const blocked = useBlocked();
//   catch (err) { if (!blocked.explain(err)) toast.error(err.message); }
//   … {blocked.dialog}
//
// Inside a form that is itself a dialog, render it within that dialog's
// content, or a click on this one counts as a click outside the form and
// closes it.
function useBlocked() {
  const { business } = useAuth();
  const [shown, setShown] = useState(null);
  const [open, setOpen] = useState(false);

  // True when the error was a rule rather than a fault, so there is nothing
  // left to toast. `kept`: what they wrote was saved for later.
  function explain(err, { kept = false, files = false } = {}) {
    if (!err?.requiresVerification && !err?.requiredMembershipTier) return false;
    setShown({ verify: Boolean(err.requiresVerification), tier: err.requiredMembershipTier, message: err.message, kept, files });
    setOpen(true);
    return true;
  }

  const close = () => setOpen(false);
  const tier = membershipTierLabel[shown?.tier];
  const sent = Boolean(business?.ssm);
  // Founding members pay nothing and are never sent to buy.
  const founding = business?.membershipTierGrant === "founding";
  const next = shown?.verify
    ? { to: "/app/settings/verification", label: sent ? "See my verification" : "Get verified" }
    : founding
      ? null
      : { to: "/app/settings/plan", label: tier ? `See ${tier}` : "See plans" };

  const dialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {shown?.verify ? (sent ? "Almost there" : "Get verified first") : tier && !founding ? `Do more with ${tier}` : "You've reached your limit"}
          </DialogTitle>
          <DialogDescription>{shown?.message}</DialogDescription>
        </DialogHeader>
        {shown?.kept && (
          <p className="text-sm text-muted-foreground">What you wrote is saved on this device, ready to send later.{shown.files && " Attached files need adding again."}</p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {next ? "Not now" : "OK"}
          </Button>
          {next && (
            <Button render={<Link to={next.to} />} nativeButton={false} onClick={close}>
              {next.label}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { explain, dialog };
}

export { useBlocked };
