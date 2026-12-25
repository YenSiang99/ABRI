import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { decideAdminReview, fetchAdminReviews } from "@/lib/api/admin";
import { Stars } from "@/components/app/Stars";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { useAuth } from "@/context/AuthContext";

const REPORT_LABEL = {
  unfair: "Unfair or untrue",
  abusive: "Rude, sarcastic or personal",
  not_our_work: "Not their work",
  other: "Something else",
};

// Clients' reviews that need a person (backend/src/routes/admin.js):
//   held     — the tone check flagged it and the writer posted anyway. Not
//              public until published here.
//   reported — the reviewed business reported it. Public while it waits.
// Remove a review for how it's said (sarcasm, digs, insults, personal
// remarks, stars that contradict the words) or for not being about the job,
// never just for being critical.
function AdminReviews() {
  const { isAdmin } = useAuth();
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    fetchAdminReviews()
      .then((r) => !cancelled && setRows(r))
      .catch((err) => {
        if (!cancelled) {
          toast.error(err.message);
          setRows([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  if (!isAdmin) return <Navigate to="/app" replace />;
  if (!rows) return <div className="mx-auto max-w-4xl px-6 py-12 text-sm text-muted-foreground">Loading…</div>;

  async function decide(review, decision) {
    setBusy(review.id);
    try {
      await decideAdminReview(review.id, decision);
      setRows((rs) => rs.filter((r) => r.id !== review.id));
      toast.success(decision === "publish" ? "Published" : "Removed");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-foreground">Client reviews</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Held reviews aren't public until you publish them. Reported ones are public while they wait. Remove a review
        for how it's said or for not being about the job, not for being critical.
      </p>

      {rows.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">Nothing waiting.</p>
      ) : (
        <ul className="mt-8 space-y-4">
          {rows.map((r) => (
            <li key={r.id} className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {r.status === "held" ? (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-medium text-foreground">
                    Held: posted despite the tone check
                  </span>
                ) : (
                  <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-medium text-foreground">
                    Reported: {REPORT_LABEL[r.reportReason] ?? r.reportReason}
                  </span>
                )}
                <span className="text-muted-foreground">{new Date(r.createdAt).toLocaleDateString()}</span>
              </div>
              <div className="mt-3 text-sm text-muted-foreground">
                <Link to={`/app/business/${r.fromBusiness.id}`} className="font-medium text-foreground hover:underline">
                  {r.fromBusiness.name}
                </Link>{" "}
                reviewed{" "}
                <Link to={`/app/business/${r.toBusiness.id}`} className="font-medium text-foreground hover:underline">
                  {r.toBusiness.name}
                </Link>{" "}
                for{" "}
                <Link to={`/app/opportunities/${r.opportunity.id}`} className="underline">
                  {r.opportunity.title}
                </Link>
              </div>
              <div className="mt-3">
                <Stars value={r.rating} />
              </div>
              <p className="mt-2 whitespace-pre-line text-sm text-foreground">{r.comment}</p>
              {r.toneNote && <p className="mt-2 text-xs text-muted-foreground">Tone check: {r.toneNote}</p>}
              <div className="mt-4 flex gap-2">
                <Button size="sm" disabled={busy === r.id} onClick={() => decide(r, "publish")}>
                  {r.status === "held" ? "Publish" : "Keep it up"}
                </Button>
                <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => decide(r, "remove")}>
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export { AdminReviews };
