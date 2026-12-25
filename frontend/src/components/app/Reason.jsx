import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { hasReason } from "@/lib/auditText";
import { cn } from "@/lib/utils";

// Why an admin made a change that takes something from a member or alters
// what they pay for. The server refuses those without one (backend
// lib/audit.js) and keeps it in the activity log.
function ReasonField({ value, onChange, placeholder, className }) {
  return (
    <label className={cn("block text-sm", className)}>
      <span className="font-medium text-foreground">Reason</span>
      <Input
        className="mt-1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={300}
        placeholder={placeholder ?? "Kept in the activity log"}
      />
    </label>
  );
}

// "Are you sure, and why?" for an action that is a single button. onConfirm
// gets the reason and resolves to true when it worked.
function ReasonDialog({ open, title, description, confirmLabel, confirmVariant = "destructive", placeholder, onConfirm, onClose }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  function close() {
    setReason("");
    onClose();
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const worked = await onConfirm(reason);
    setBusy(false);
    if (worked) close();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <ReasonField value={reason} onChange={setReason} placeholder={placeholder} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant={confirmVariant} disabled={busy || !hasReason(reason)}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { ReasonField, ReasonDialog };
