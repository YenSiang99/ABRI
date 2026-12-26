import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { decideAdminFeedback, fetchAdminFeedback } from "@/lib/api/admin";
import { FeedbackTags } from "@/components/app/FeedbackTags";
import { ReasonDialog } from "@/components/app/Reason";
import { Button } from "@/components/ui/button";
import { DISPUTE_REASONS, labelIn } from "@/lib/feedback";
import { toast } from "@/lib/toast";
import { useAuth } from "@/context/AuthContext";

// Feedback that needs a person (backend/src/routes/admin.js). Neither kind is
// public while it waits:
//   held     — the tone check flagged it and the writer sent it anyway, or
//              couldn't read it (toneNote says which)
//   disputed — the business it's about says it isn't right
function AdminFeedback() {
  const { isAdmin } = useAuth();
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null);
  const [removing, setRemoving] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    fetchAdminFeedback()
      .then((r) => !cancelled && setRows(r))
      .catch((err) => {
        if (cancelled) return;
        toast.error(err.message);
        setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  if (!isAdmin) return <Navigate to="/app" replace />;
  if (!rows) return <div className="mx-auto max-w-4xl px-6 py-12 text-sm text-muted-foreground">Loading…</div>;

  async function decide(f, decision, reason) {
    setBusy(f.id);
    try {
      await decideAdminFeedback(f.id, decision, reason);
      setRows((rs) => rs.filter((r) => r.id !== f.id));
      toast.success(decision === "publish" ? "On their profile" : "Removed");
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-foreground">Feedback</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Off the profile until you decide. Removed feedback is kept on record.
      </p>

      {rows.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">Nothing waiting.</p>
      ) : (
        <ul className="mt-8 space-y-4">
          {rows.map((f) => (
            <li key={f.id} className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-medium text-foreground">
                  {f.status === "held"
                    ? "Held for you to read"
                    : `Disputed: ${labelIn(DISPUTE_REASONS, f.disputeReason)}`}
                </span>
                <span className="text-muted-foreground">{new Date(f.createdAt).toLocaleDateString()}</span>
              </div>
              <div className="mt-3 text-sm text-muted-foreground">
                <Link to={`/app/business/${f.fromBusiness.id}`} className="font-medium text-foreground hover:underline">
                  {f.fromBusiness.name}
                </Link>{" "}
                about{" "}
                <Link to={`/app/business/${f.toBusiness.id}`} className="font-medium text-foreground hover:underline">
                  {f.toBusiness.name}
                </Link>
                , for{" "}
                {f.opportunityId ? (
                  <Link to={`/app/opportunities/${f.opportunityId}`} className="underline">
                    {f.job}
                  </Link>
                ) : (
                  f.job
                )}
              </div>
              <p className="mt-3 text-sm text-foreground">{f.comment}</p>
              <FeedbackTags tags={f.tags} className="mt-2" />
              {f.toneNote && <p className="mt-2 text-xs text-muted-foreground">Tone check: {f.toneNote}</p>}
              {f.disputeNote && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {f.toBusiness.name} says: {f.disputeNote}
                </p>
              )}
              <div className="mt-4 flex gap-2">
                <Button size="sm" disabled={busy === f.id} onClick={() => decide(f, "publish")}>
                  {f.status === "held" ? "Publish" : "Put it back"}
                </Button>
                <Button size="sm" variant="outline" disabled={busy === f.id} onClick={() => setRemoving(f)}>
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ReasonDialog
        open={Boolean(removing)}
        title="Remove this feedback?"
        description={removing && `From ${removing.fromBusiness.name}, about ${removing.toBusiness.name}. It can't be put back.`}
        placeholder="e.g. Not about this job"
        confirmLabel="Remove"
        onClose={() => setRemoving(null)}
        onConfirm={(reason) => decide(removing, "remove", reason)}
      />
    </div>
  );
}

export { AdminFeedback };
