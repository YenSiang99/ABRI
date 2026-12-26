import { useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceList } from "@/components/app/ChoiceList";
import { reportProblem } from "@/lib/api/feedback";
import { PROBLEM_REASONS } from "@/lib/feedback";
import { toast } from "@/lib/toast";

// A job that went wrong, told to ABRI and nobody else. initialNote: what they
// had already typed as feedback, so they don't write it twice.
function ProblemDialog({ open, onOpenChange, opportunityId, partner, initialNote = "", onSaved }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setNote((n) => n || initialNote);
  }

  async function send() {
    if (!reason) return toast.error("Pick what went wrong.");
    if (!note.trim()) return toast.error("Tell us what happened.");
    setSaving(true);
    try {
      const next = await reportProblem(opportunityId, { reason, note: note.trim() });
      toast.success("Sent to ABRI. Only our team can see it.");
      onOpenChange(false);
      onSaved?.(next);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>What went wrong?</DialogTitle>
          <DialogDescription>
            Only the ABRI team sees this. {partner.name} isn&rsquo;t told, and nothing shows on their profile.
          </DialogDescription>
        </DialogHeader>
        <ChoiceList label="What went wrong" options={PROBLEM_REASONS} value={reason} onChange={setReason} />
        <Textarea
          aria-label="What happened"
          rows={4}
          maxLength={1000}
          placeholder="What happened?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={send} disabled={saving}>
            {saving ? "Sending…" : "Send to ABRI"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { ProblemDialog };
