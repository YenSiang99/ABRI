import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { fetchMailStop, stopMail } from "@/lib/api/mail";
import { MAIL_GROUPS } from "@/lib/mailGroups";

// The "Stop these emails" link in every follow-up email. Works signed out,
// and nothing changes until they press a button: mail filters open links too.
function EmailStop() {
  const { token } = useParams();
  const [group, setGroup] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetchMailStop(token)
      .then((d) => live && setGroup(MAIL_GROUPS.find((g) => g.key === d.group)))
      .catch((err) => live && setMessage(err.message));
    return () => {
      live = false;
    };
  }, [token]);

  async function stop(all) {
    setBusy(true);
    try {
      await stopMail(token, { all });
      setMessage("Done. You won't get these emails any more.");
    } catch (err) {
      setMessage(err.message);
    }
    setBusy(false);
  }

  if (!group && !message) return <section className="min-h-[50vh]" />;

  return (
    <section className="py-[60px] md:py-[88px]">
      <div className="mx-auto min-h-[30vh] max-w-[520px] px-6">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{message ? "Your emails" : "Stop these emails?"}</h1>
        {message ? (
          <p className="mt-4 text-base text-foreground">{message}</p>
        ) : (
          <>
            <div className="mt-6 rounded-2xl border border-border bg-card p-5">
              <div className="font-semibold text-foreground">{group.label}</div>
              <div className="text-sm text-muted-foreground">{group.hint}</div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button size="lg" disabled={busy} onClick={() => stop(false)}>
                Stop these
              </Button>
              <Button size="lg" variant="outline" disabled={busy} onClick={() => stop(true)}>
                Stop all reminders and news
              </Button>
            </div>
          </>
        )}
        <p className="mt-6 text-sm text-muted-foreground">
          Change this any time in{" "}
          <Link to="/app/settings/emails" className="font-medium text-foreground underline underline-offset-4">
            Settings
          </Link>
          .
        </p>
      </div>
    </section>
  );
}

export { EmailStop };
