import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/context/AuthContext";
import { fetchAdminEmails, setAdminEmail } from "@/lib/api/admin";
import { MAIL_GROUPS } from "@/lib/mailGroups";
import { toast } from "@/lib/toast";

// The email itself, as the server makes it. Sandboxed with no scripts, and
// its example links do nothing.
function Preview({ subject, html }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="border-b border-border bg-secondary px-4 py-2.5 text-sm font-medium text-foreground">{subject}</div>
      <iframe
        title={subject}
        sandbox=""
        srcDoc={html.replace("</head>", "<style>a{pointer-events:none}</style></head>")}
        className="block h-[560px] w-full bg-white"
      />
    </div>
  );
}

function AdminEmails() {
  const { isAdmin } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    fetchAdminEmails()
      .then((d) => live && setData(d))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [isAdmin]);

  if (!isAdmin) return <Navigate to="/app" replace />;

  async function change(kind, title, on) {
    setBusy(true);
    try {
      setData(await setAdminEmail(kind, on));
      toast.success(`${title}: ${on ? "on" : "off"}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-foreground">Emails</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Follow-up emails to members. Sign-in, claim and plan emails are always sent.
      </p>
      {!data ? (
        <p className="mt-8 text-sm text-muted-foreground">{error || "Loading…"}</p>
      ) : (
        <>
          <div className="mt-6 flex items-center justify-between gap-4 rounded-2xl border border-border bg-card px-5 py-4">
            <div>
              <div className="font-semibold text-foreground">All follow-up emails</div>
              <div className="mt-0.5 text-sm text-muted-foreground">
                {!data.on
                  ? "Off. Nothing below is sent."
                  : data.sending
                    ? "On. Each one can be turned off below."
                    : "On, but this server isn't set up to send email."}
              </div>
            </div>
            <Switch
              label="All follow-up emails"
              checked={data.on}
              disabled={busy}
              onChange={(on) => change("all", "All follow-up emails", on)}
            />
          </div>

          {MAIL_GROUPS.map((g) => (
            <section key={g.key} className="mt-8">
              <h2 className="text-base font-semibold text-foreground">{g.label}</h2>
              <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {data.emails
                  .filter((e) => e.group === g.key)
                  .map((e) => (
                    <li key={e.kind} className="flex items-center gap-4 px-5 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] text-foreground">{e.title}</div>
                        <div className="mt-0.5 text-sm text-muted-foreground">
                          {e.when}
                          {e.sent > 0 && ` · ${e.sent} sent in 30 days`}
                        </div>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => setShown(e)}>
                        Preview
                      </Button>
                      <div className={data.on ? "flex" : "flex opacity-40"}>
                        <Switch label={e.title} checked={e.on} disabled={busy} onChange={(on) => change(e.kind, e.title, on)} />
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <Dialog open={Boolean(shown)} onOpenChange={(open) => !open && setShown(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{shown?.title}</DialogTitle>
            <DialogDescription>{shown?.when}. Names and numbers are examples.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto">
            {shown?.previews.map((p) => (
              <Preview key={p.subject} {...p} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export { AdminEmails };
