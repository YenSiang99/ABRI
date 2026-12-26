import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EyeOff, Flag } from "lucide-react";

import { Section } from "@/components/business/ProfileSections";
import { ChoiceList } from "@/components/app/ChoiceList";
import { FeedbackTags } from "@/components/app/FeedbackTags";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { disputeFeedback, fetchFeedback, hideFeedback, showFeedback } from "@/lib/api/feedback";
import { DISPUTE_REASONS, TAG_LABEL, relationshipLine } from "@/lib/feedback";
import { formatDate } from "@/lib/profileStage";
import { toast } from "@/lib/toast";

// Feedback from jobs completed on ABRI: one per job from the business on the
// other side. The business it's about also sees what it has hidden or
// disputed here, and can hide or dispute each one.
function FeedbackSection({ business, first = false }) {
  const [data, setData] = useState(null);
  const [disputing, setDisputing] = useState(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchFeedback(business.id)
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setData({ count: 0, topTags: [], feedback: [] }));
    return () => {
      cancelled = true;
    };
  }, [business.id]);

  if (!data) return null;

  async function act(fn, done) {
    setBusy(true);
    try {
      setData(await fn());
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const quiet =
    "inline-flex items-center gap-1 text-xs text-grey-500 hover:text-ink dark:text-muted-foreground dark:hover:text-foreground";

  return (
    <Section
      first={first}
      title={data.count ? `Feedback (${data.count})` : "Feedback"}
      subtitle="From the other business on each job completed through ABRI."
    >
      {data.feedback.length === 0 ? (
        <p className="text-sm text-grey-500 dark:text-muted-foreground">No feedback yet.</p>
      ) : (
        <>
          {data.topTags.length > 0 && (
            <p className="text-sm text-grey-500 dark:text-muted-foreground">
              Most praised for:{" "}
              <span className="font-semibold text-ink dark:text-foreground">
                {data.topTags.map((t) => TAG_LABEL[t.tag] ?? t.tag).join(", ")}
              </span>
            </p>
          )}
          <ul className="mt-4 divide-y divide-grey-200 border-t border-grey-200 dark:divide-border dark:border-border">
            {data.feedback.map((f) => (
              <li key={f.id} className="py-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link
                    to={`/app/business/${f.fromBusiness.id}`}
                    className="text-sm font-semibold text-ink hover:underline dark:text-foreground"
                  >
                    {f.fromBusiness.name}
                  </Link>
                  <span className="text-xs text-grey-500 dark:text-muted-foreground">{relationshipLine(f)}</span>
                  {(f.hidden || f.disputed) && (
                    <span className="rounded-full border border-grey-200 px-2 py-0.5 text-xs text-grey-500 dark:border-border dark:text-muted-foreground">
                      {f.disputed ? "Off your profile while ABRI checks it" : "Hidden from your profile"}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm text-ink dark:text-foreground">{f.comment}</p>
                <FeedbackTags tags={f.tags} className="mt-2" />
                <div className="mt-2 text-xs text-grey-500 dark:text-muted-foreground">
                  {f.job} · {formatDate(f.createdAt)}
                </div>
                {f.mine && !f.disputed && (
                  <div className="mt-2 flex gap-4">
                    <button
                      type="button"
                      disabled={busy}
                      className={quiet}
                      onClick={() =>
                        f.hidden
                          ? act(() => showFeedback(f.id), "Back on your profile")
                          : act(() => hideFeedback(f.id), "Hidden from your profile")
                      }
                    >
                      <EyeOff className="h-3 w-3" /> {f.hidden ? "Show on profile" : "Hide"}
                    </button>
                    {f.canDispute && (
                      <button
                        type="button"
                        disabled={busy}
                        className={quiet}
                        onClick={() => {
                          setReason("");
                          setNote("");
                          setDisputing(f);
                        }}
                      >
                        <Flag className="h-3 w-3" /> Dispute
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <Dialog open={!!disputing} onOpenChange={(v) => !v && setDisputing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dispute this feedback?</DialogTitle>
            <DialogDescription>It comes off your profile while ABRI looks at it, then we tell you what we decided.</DialogDescription>
          </DialogHeader>
          <ChoiceList label="Reason" options={DISPUTE_REASONS} value={reason} onChange={setReason} />
          <Textarea
            aria-label="Anything ABRI should know"
            rows={2}
            maxLength={500}
            placeholder="Anything ABRI should know? (optional, only we see it)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDisputing(null)}>
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={async () => {
                if (!reason) return toast.error("Pick a reason.");
                if (await act(() => disputeFeedback(disputing.id, { reason, note }), "Sent to ABRI")) setDisputing(null);
              }}
            >
              {busy ? "Sending…" : "Dispute"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

export { FeedbackSection };
