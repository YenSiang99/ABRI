import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { closeProblemReport, fetchProblemReports, openProblemReport } from "@/lib/api/admin";
import { Segmented } from "@/components/app/ActionList";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PROBLEM_REASONS, labelIn } from "@/lib/feedback";
import { toast } from "@/lib/toast";
import { useAuth } from "@/context/AuthContext";

function ReportCard({ report: r, onClosed }) {
  // What the member wrote, once this admin has opened it.
  const [wrote, setWrote] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function open() {
    setBusy(true);
    try {
      setWrote(await openProblemReport(r.id));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function close() {
    if (!note.trim()) return toast.error("Add a note of what you did.");
    setBusy(true);
    try {
      await closeProblemReport(r.id, note.trim());
      toast.success("Closed");
      onClosed(r.id);
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  }

  return (
    <li className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-medium text-foreground">
          {labelIn(PROBLEM_REASONS, r.reason)}
        </span>
        {r.againstTotal > 1 && (
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-medium text-foreground">
            {r.againstTotal} reports about {r.againstBusiness.name}
          </span>
        )}
        <span className="text-muted-foreground">{new Date(r.createdAt).toLocaleDateString()}</span>
      </div>
      <div className="mt-3 text-sm text-muted-foreground">
        <Link to={`/app/business/${r.fromBusiness.id}`} className="font-medium text-foreground hover:underline">
          {r.fromBusiness.name}
        </Link>{" "}
        about{" "}
        <Link to={`/app/business/${r.againstBusiness.id}`} className="font-medium text-foreground hover:underline">
          {r.againstBusiness.name}
        </Link>
        , on{" "}
        <Link to={`/app/opportunities/${r.opportunity.id}`} className="underline">
          {r.opportunity.title}
        </Link>
      </div>
      {wrote === null ? (
        <Button size="sm" variant="outline" className="mt-3" disabled={busy} onClick={open}>
          Read what happened
        </Button>
      ) : (
        <p className="mt-3 whitespace-pre-line text-sm text-foreground">{wrote}</p>
      )}
      {r.status === "closed" ? (
        <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground">
          Closed {new Date(r.closedAt).toLocaleDateString()}: {r.adminNote}
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <Textarea
            aria-label="What you did"
            rows={1}
            maxLength={1000}
            placeholder="What you did about it"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button size="sm" variant="outline" disabled={busy} onClick={close}>
            Close report
          </Button>
        </div>
      )}
    </li>
  );
}

// Jobs that went wrong, told to ABRI in private. The other business doesn't
// know a report exists, so nothing here may be repeated to them as one.
function AdminProblemReports() {
  const { isAdmin } = useAuth();
  const [view, setView] = useState("open");
  const [loaded, setLoaded] = useState({ view: null, rows: [] });

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    fetchProblemReports(view)
      .then((rows) => !cancelled && setLoaded({ view, rows }))
      .catch((err) => {
        if (cancelled) return;
        toast.error(err.message);
        setLoaded({ view, rows: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, view]);

  if (!isAdmin) return <Navigate to="/app" replace />;

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-foreground">Problem reports</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Private. The other business isn&rsquo;t told that a report exists. Reading one is kept in the activity log.
      </p>
      <Segmented
        className="mt-6"
        value={view}
        onChange={setView}
        options={[
          { value: "open", label: "Open" },
          { value: "closed", label: "Closed" },
        ]}
      />
      {loaded.view !== view ? (
        <p className="mt-8 text-sm text-muted-foreground">Loading…</p>
      ) : loaded.rows.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">{view === "open" ? "Nothing waiting." : "None closed yet."}</p>
      ) : (
        <ul className="mt-6 space-y-4">
          {loaded.rows.map((r) => (
            <ReportCard
              key={r.id}
              report={r}
              onClosed={(id) => setLoaded((l) => ({ ...l, rows: l.rows.filter((x) => x.id !== id) }))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

export { AdminProblemReports };
