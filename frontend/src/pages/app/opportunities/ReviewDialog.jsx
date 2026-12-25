import { useState } from "react";
import { AlertTriangle } from "lucide-react";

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
import { StarInput } from "@/components/app/Stars";
import { reviewOpportunity } from "@/lib/api/opportunities";
import { toast } from "@/lib/toast";

const MIN = 10;
const MAX = 500;

// The poster's review of the business they chose, after the work is done:
// stars and a comment. The server's tone check may send it back with a note
// (sarcasm, a dig, stars that don't match the words); the writer rewords it,
// or posts anyway and ABRI checks it before it shows.
function ReviewDialog({ open, onOpenChange, opportunity, onSaved }) {
  const name = opportunity.chosen?.business.name ?? "them";
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [toneIssue, setToneIssue] = useState(null);
  const [saving, setSaving] = useState(false);

  async function send(postAnyway) {
    setSaving(true);
    try {
      const res = await reviewOpportunity(opportunity.id, { rating, comment: comment.trim(), postAnyway });
      if (res.toneIssue) {
        setToneIssue(res.toneIssue);
        return;
      }
      toast.success(postAnyway ? "Sent. ABRI will check it before it shows." : "Review posted");
      onOpenChange(false);
      onSaved(res.opportunity);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  const ready = rating > 0 && comment.trim().length >= MIN;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>How did {name} do?</DialogTitle>
          <DialogDescription>
            Your review goes on their profile, with this job. Keep it to the work: what they delivered, timing,
            how they were to work with. Criticism is fine; say it plainly.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <StarInput value={rating} onChange={setRating} />
          <div>
            <Textarea
              value={comment}
              onChange={(e) => {
                setComment(e.target.value);
                setToneIssue(null);
              }}
              maxLength={MAX}
              rows={4}
              placeholder="e.g. Photos were sharp and on brand. Delivered in 10 days; one revision round, handled quickly."
            />
            <div className="mt-1 text-right text-xs text-muted-foreground">
              {comment.length}/{MAX}
            </div>
          </div>

          {toneIssue && (
            <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" /> Before you post
              </div>
              <p className="mt-1 text-foreground">{toneIssue}</p>
              <button
                type="button"
                disabled={saving}
                onClick={() => send(true)}
                className="mt-2 text-xs text-muted-foreground underline hover:text-foreground"
              >
                Post it as it is. ABRI will check it before it shows.
              </button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Later
          </Button>
          <Button onClick={() => send(false)} disabled={!ready || saving}>
            {saving ? "Checking…" : toneIssue ? "Post the edited review" : "Post review"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { ReviewDialog };
