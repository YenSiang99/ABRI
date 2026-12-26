import { useState } from "react";
import { AlertTriangle, Check } from "lucide-react";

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
import { leaveFeedback, leaveWorkFeedback } from "@/lib/api/feedback";
import { COMMENT_MAX, TAGS_FOR, TAGS_MAX, TAGS_MIN, TAG_LABEL } from "@/lib/feedback";
import { ProblemDialog } from "./ProblemDialog";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

// How a completed job went, from either side of it: tap two or three, add a
// line. `role` is the writer's: the customer and the vendor pick from
// different lists. The server's tone check may send it back to reword; they
// can also send it anyway, and ABRI checks it before it shows.
// `entryId` when it's opened from past work, where `opportunityId` is only
// set for a job done on ABRI: those can go wrong privately, the rest can't.
function FeedbackDialog({ open, onOpenChange, entryId, opportunityId, role, partner, onSaved }) {
  const [tags, setTags] = useState([]);
  const [comment, setComment] = useState("");
  const [toneIssue, setToneIssue] = useState(null);
  const [saving, setSaving] = useState(false);
  const [reporting, setReporting] = useState(false);

  const toggle = (t) =>
    setTags((now) => (now.includes(t) ? now.filter((x) => x !== t) : now.length < TAGS_MAX ? [...now, t] : now));

  async function send(postAnyway) {
    if (tags.length < TAGS_MIN) return toast.error("Pick two or three things they did well.");
    if (!comment.trim()) return toast.error("Add a short comment.");
    setSaving(true);
    try {
      const body = { tags, comment: comment.trim(), postAnyway };
      const res = entryId ? await leaveWorkFeedback(entryId, body) : await leaveFeedback(opportunityId, body);
      if (res.toneIssue) return setToneIssue(res.toneIssue);
      const held = (res.feedback ?? res.opportunity.myFeedback)?.status === "held";
      toast.success(held ? "Sent. ABRI will check it before it shows." : "Feedback sent. It's on their profile.");
      onOpenChange(false);
      onSaved?.(res.opportunity);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>What did {partner.name} do well?</DialogTitle>
            <DialogDescription>Pick two or three. It shows on their profile with this job.</DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div role="group" aria-label="What they did well" className="flex flex-wrap gap-2">
              {TAGS_FOR[role].map((t) => {
                const on = tags.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(t)}
                    className={cn(
                      "inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors",
                      on
                        ? "border-foreground bg-foreground text-background"
                        : "border-border text-foreground hover:bg-secondary",
                    )}
                  >
                    {on && <Check className="h-4 w-4" />}
                    {TAG_LABEL[t]}
                  </button>
                );
              })}
            </div>
            <div>
              <Textarea
                aria-label="Short comment"
                rows={3}
                maxLength={COMMENT_MAX}
                placeholder="A line about how it went"
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  setToneIssue(null);
                }}
              />
              <div className="mt-1 text-right text-xs text-muted-foreground">
                {comment.length}/{COMMENT_MAX}
              </div>
            </div>
            {toneIssue && (
              <div role="alert" className="flex gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  {toneIssue}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    {opportunityId && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          onOpenChange(false);
                          setReporting(true);
                        }}
                        className="font-medium underline"
                      >
                        Tell ABRI privately
                      </button>
                    )}
                    <button type="button" disabled={saving} onClick={() => send(true)} className="underline">
                      Send it anyway, for ABRI to check first
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
              Later
            </Button>
            <Button onClick={() => send(false)} disabled={saving}>
              {saving ? "Sending…" : "Send feedback"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ProblemDialog
        open={reporting}
        onOpenChange={setReporting}
        opportunityId={opportunityId}
        partner={partner}
        initialNote={comment}
        onSaved={onSaved}
      />
    </>
  );
}

export { FeedbackDialog };
