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
import { membershipTierLabel } from "@/lib/membershipTiers";

// "You've used this month's". The button that opened it stays live: a member
// finds the limit by reaching for something. UpgradePrompt.jsx is the
// same moment for a feature the plan doesn't have at all.
//
// limit: { message, requiredMembershipTier } or null. The words and the
// numbers come from the server (backend lib/limits.js).
function LimitDialog({ title, limit, onClose }) {
  const tier = membershipTierLabel[limit?.requiredMembershipTier];
  return (
    <Dialog open={Boolean(limit)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{limit?.message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button render={<Link to="/app/settings/plan" />} nativeButton={false} onClick={onClose}>
            {tier ? `See ${tier}` : "See plans"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { LimitDialog };
