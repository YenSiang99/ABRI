import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Flag } from "lucide-react";

import { Section } from "@/components/business/ProfileSections";
import { Stars } from "@/components/app/Stars";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchReviews, reportReview } from "@/lib/api/reviews";
import { formatDate } from "@/lib/profileStage";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const REASONS = [
  ["unfair", "It's unfair or untrue"],
  ["abusive", "It's rude, sarcastic or personal"],
  ["not_our_work", "We didn't do this work"],
  ["other", "Something else"],
];

// Clients' reviews of finished jobs (model Review): one per job, so a client
// who hired them twice can say how each went. The business reviewed can't
// edit or hide one, but can report it to ABRI.
function ReviewsSection({ business, first = false }) {
  const [data, setData] = useState(null);
  const [reporting, setReporting] = useState(null);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchReviews(business.id)
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setData({ count: 0, average: null, reviews: [] }));
    return () => {
      cancelled = true;
    };
  }, [business.id]);

  if (!data) return null;

  async function report() {
    setSending(true);
    try {
      await reportReview(reporting.id, reason);
      setData((d) => ({
        ...d,
        reviews: d.reviews.map((r) => (r.id === reporting.id ? { ...r, canReport: false, reported: true } : r)),
      }));
      toast.success("Reported. ABRI will look at it.");
      setReporting(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Section
      first={first}
      title={data.count ? `Reviews (${data.count})` : "Reviews"}
      subtitle="From clients, after a job done through ABRI. One review per job."
    >
      {data.count === 0 ? (
        <p className="text-sm text-grey-500 dark:text-muted-foreground">No reviews yet.</p>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-semibold text-ink dark:text-foreground">{data.average.toFixed(1)}</span>
            <Stars value={data.average} />
            <span className="text-sm text-grey-500 dark:text-muted-foreground">
              from {data.count} {data.count === 1 ? "job" : "jobs"}
            </span>
          </div>
          <ul className="mt-4 divide-y divide-grey-200 border-t border-grey-200 dark:divide-border dark:border-border">
            {data.reviews.map((r) => (
              <li key={r.id} className="py-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Stars value={r.rating} />
                  <Link
                    to={`/app/business/${r.fromBusiness.id}`}
                    className="text-sm font-semibold text-ink hover:underline dark:text-foreground"
                  >
                    {r.fromBusiness.name}
                  </Link>
                  <span className="text-xs text-grey-500 dark:text-muted-foreground">{formatDate(r.createdAt)}</span>
                </div>
                <div className="mt-1 text-xs text-grey-500 dark:text-muted-foreground">For: {r.job}</div>
                <p className="mt-2 whitespace-pre-line text-sm text-ink dark:text-foreground">{r.comment}</p>
                {r.canReport && (
                  <button
                    type="button"
                    onClick={() => {
                      setReason("");
                      setReporting(r);
                    }}
                    className="mt-2 inline-flex items-center gap-1 text-xs text-grey-500 hover:text-ink dark:text-muted-foreground dark:hover:text-foreground"
                  >
                    <Flag className="h-3 w-3" /> Report
                  </button>
                )}
                {r.reported && (
                  <div className="mt-2 text-xs text-grey-500 dark:text-muted-foreground">Reported. ABRI is looking at it.</div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <Dialog open={!!reporting} onOpenChange={(v) => !v && setReporting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Report this review?</DialogTitle>
            <DialogDescription>
              It stays up while ABRI looks at it. Reviews are removed when they break the rules, not because they're
              critical.
            </DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Reason" className="space-y-2">
            {REASONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={reason === value}
                onClick={() => setReason(value)}
                className={cn(
                  "w-full rounded-lg border px-3 py-2 text-left text-sm",
                  reason === value ? "border-foreground bg-secondary font-medium" : "border-border hover:bg-secondary",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReporting(null)}>
              Cancel
            </Button>
            <Button disabled={!reason || sending} onClick={report}>
              {sending ? "Sending…" : "Report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

export { ReviewsSection };
