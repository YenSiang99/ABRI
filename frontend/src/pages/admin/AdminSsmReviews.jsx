import { useEffect, useState } from "react";
import { ShieldCheck, ExternalLink, FileText } from "lucide-react";

import { ReasonDialog } from "@/components/app/Reason";
import { Button } from "@/components/ui/button";
import { fetchSsmReviews, verifySsm, rejectSsm, ssmDocumentUrl } from "@/lib/api/admin";
import { toast } from "@/lib/toast";

// The SSM review queue — the admin half of the flow
// ABRI-feature-checklist.md §2 records as missing ("there's no way to submit
// and no admin queue"). Until this existed, L2 was a badge an admin flipped by
// hand with no number behind it.
//
// WHAT THIS QUEUE IS, precisely: businesses where `ssm` is set and the level
// is still L1. That pair is the pending state — there is no status column, so
// this screen and the member's own Verification page read the same two fields
// and cannot disagree about who is waiting. Approving moves the level;
// rejecting clears the number. Either way the row leaves by the same rule that
// put it here.
//
// Turning a number down asks why, for the activity log. The member isn't shown
// it (ActivityEvent has no detail column), and the dialog says so.

function formatSize(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Row({ business, onDecided }) {
  const [busy, setBusy] = useState(null);
  const [turningDown, setTurningDown] = useState(false);
  const contact = business.accounts?.[0];
  const documents = business.documents ?? [];
  const hasRegistration = documents.some((d) => d.kind === "registration");

  async function decide(action, reason) {
    setBusy(action);
    try {
      if (action === "approve") {
        await verifySsm(business.id);
        toast.success(`${business.name} is now ABRI Verified`);
      } else {
        await rejectSsm(business.id, reason);
        toast(`${business.name}'s number was turned down`, {
          description: "They can submit a corrected one straight away.",
        });
      }
      await onDecided();
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-foreground">{business.name}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {[business.category, business.location].filter(Boolean).join(" · ")}
          </p>

          {/* The number AS SUBMITTED, in mono, unmodified. The admin is
              comparing this character by character against the register, so
              the stored raw value is the one that must be shown — never the
              normalized lookup key, which strips the punctuation that tells
              the two SSM formats apart. */}
          <p className="mt-3 font-mono text-sm font-medium text-foreground">{business.ssm}</p>

          <p className="mt-2 text-xs text-muted-foreground">
            Submitted {new Date(business.updatedAt).toLocaleString()}
            {contact && ` · ${contact.name} (${contact.role}) · ${contact.email}`}
          </p>

          {/* Whatever else we hold that an admin can check the name against.
              Not evidence, just the other things on file. */}
          {(business.domain || business.website) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {business.domain && <>Domain {business.domain}</>}
              {business.domain && business.website && " · "}
              {business.website && (
                <a
                  href={business.website}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 underline underline-offset-2"
                >
                  {business.website} <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </p>
          )}
        </div>

        <div className="flex shrink-0 gap-2">
          <Button size="sm" disabled={Boolean(busy) || !hasRegistration} onClick={() => decide("approve")}>
            {busy === "approve" ? "Verifying…" : "Verify"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={Boolean(busy)}
            onClick={() => setTurningDown(true)}
          >
            Turn down
          </Button>
        </div>
      </div>
      <ReasonDialog
        open={turningDown}
        title={`Turn down ${business.name}'s number?`}
        description="It's cleared and they can send a corrected one. They aren't shown your reason."
        placeholder="e.g. Name on the document doesn't match"
        confirmLabel="Turn down"
        onClose={() => setTurningDown(false)}
        onConfirm={(reason) => decide("reject", reason)}
      />

      {/* The papers, each opening in a new tab through the admin-only route.
          A number submitted before documents existed has none, and can't be
          verified from here: turn it down and they resubmit with papers. */}
      <div className="mt-4 border-t border-border pt-3">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Documents</p>
        {documents.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            None sent. Turn this down so they can resubmit with their SSM document.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {documents.map((doc) => (
              <li key={doc.id}>
                <a
                  href={ssmDocumentUrl(doc.id)}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex max-w-full items-center gap-2 text-sm text-foreground underline-offset-2 hover:underline"
                >
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {doc.kind === "registration" ? "Registration" : "Supporting"}
                  </span>
                  <span className="truncate">{doc.filename}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatSize(doc.size)}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        )}

        {hasRegistration && (
          <>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Before verifying
            </p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
              <li>The business name on the document matches &ldquo;{business.name}&rdquo;.</li>
              <li>The number on the document matches the one above.</li>
              <li>
                {contact ? <>{contact.name}</> : "The claimant"} is named on it as an owner, partner
                or director.
              </li>
              <li>Your own search online backs it up (website, address, news, reviews).</li>
            </ul>
          </>
        )}
      </div>

      <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
        Verifying moves them to ABRI Verified, tells them, and announces it on the network feed.
        Turning it down clears the number so they can submit again with new documents — nobody but
        them is told. Documents are kept either way.
      </p>
    </li>
  );
}

function AdminSsmReviews() {
  const [businesses, setBusinesses] = useState([]);
  const [status, setStatus] = useState("loading");

  async function load() {
    try {
      setBusinesses(await fetchSsmReviews());
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }

  useEffect(() => {
    let live = true;
    fetchSsmReviews()
      .then((list) => {
        if (!live) return;
        setBusinesses(list);
        setStatus("ready");
      })
      .catch(() => live && setStatus("error"));
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-6 py-10">
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Admin
      </div>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">Verification review</h1>
      <p className="mt-2 max-w-xl text-sm text-muted-foreground">
        Claimed businesses that have sent their registration number and SSM documents. Read the
        documents and research the business to confirm it&rsquo;s real before verifying — this badge is the one thing on ABRI
        money cannot buy.
      </p>

      {status === "loading" && <p className="mt-8 text-sm text-muted-foreground">Loading…</p>}
      {status === "error" && (
        <p className="mt-8 text-sm text-muted-foreground">Couldn&rsquo;t load the queue.</p>
      )}

      {status === "ready" && businesses.length === 0 && (
        <div className="mt-8 rounded-2xl border border-dashed border-border p-12 text-center">
          <ShieldCheck className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">
            Nothing waiting. Numbers appear here as members submit them.
          </p>
        </div>
      )}

      {status === "ready" && businesses.length > 0 && (
        <ul className="mt-8 space-y-4">
          {businesses.map((business) => (
            <Row key={business.id} business={business} onDecided={load} />
          ))}
        </ul>
      )}
    </div>
  );
}

export { AdminSsmReviews };
