import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { BusinessAvatar } from "@/components/business/BusinessAvatar";
import { BusinessLogo } from "@/components/business/BusinessLogo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { attachWorkInvite, confirmPortfolioEntry, declineWorkInvite, fetchWorkInvite, stopWorkInvites } from "@/lib/api/portfolio";
import { monthYear } from "@/lib/feedback";
import { toast } from "@/lib/toast";
import { rememberWorkInvite } from "@/lib/workInvite";

// Where the button in a "did you work together?" email lands. The reader may
// never have heard of ABRI: one job, one question, two answers. Yes needs an
// account and a claimed business, and the job waits in their Inbox meanwhile.
const SETTLED = {
  confirmed: "This job is already confirmed. Thank you.",
  declined: "Someone already said this wasn't you.",
  cancelled: "This invitation has expired.",
};

function WorkInvite() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { business, isAuthenticated } = useAuth();
  const [invite, setInvite] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    let live = true;
    fetchWorkInvite(token)
      .then((d) => live && (setInvite(d), setMessage(SETTLED[d.status] ?? null)))
      .catch((err) => live && setMessage(err.message));
    return () => {
      live = false;
    };
  }, [token]);

  async function act(fn) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const confirm = () =>
    act(async () => {
      const { id } = await attachWorkInvite(token);
      await confirmPortfolioEntry(id);
      toast.success("Confirmed. It's on both profiles now.");
      navigate("/app/inbox");
    });

  function join() {
    rememberWorkInvite(token);
    if (isAuthenticated) return navigate("/app");
    navigate(
      invite.listingId
        ? `/register?business=${encodeURIComponent(invite.listingId)}`
        : `/register?name=${encodeURIComponent(invite.inviteName)}`,
    );
  }

  if (!invite && !message) return <section className="min-h-[50vh]" />;
  const from = invite?.from;

  return (
    <section className="py-[60px] md:py-[88px]">
      <div className="mx-auto max-w-[520px] px-6">
        {invite && (
          <>
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">Did you work with {from.name}?</h1>
            <div className="mt-6 flex items-start gap-4 rounded-2xl border border-border bg-card p-5">
              {from.logoUrl ? (
                <BusinessLogo business={from} className="h-12 w-12 shrink-0 rounded-lg border border-border">
                  <BusinessAvatar name={from.name} />
                </BusinessLogo>
              ) : (
                <BusinessAvatar name={from.name} />
              )}
              <div className="min-w-0">
                <div className="font-semibold text-foreground">{invite.title}</div>
                <div className="text-sm text-foreground">
                  {from.name} with {invite.inviteName}
                </div>
                <div className="text-sm text-muted-foreground">
                  {[monthYear(invite.occurredOn), invite.service].filter(Boolean).join(" · ")}
                </div>
                {invite.note && <p className="mt-2 text-sm whitespace-pre-line text-foreground">{invite.note}</p>}
              </div>
            </div>
          </>
        )}

        {message ? (
          <p className="mt-6 text-base text-foreground">{message}</p>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button size="lg" disabled={busy} onClick={business ? confirm : join}>
                {business ? "Yes, confirm" : "Yes, join and confirm"}
              </Button>
              <Button
                size="lg"
                variant="outline"
                disabled={busy}
                onClick={() => act(async () => (await declineWorkInvite(token), setMessage("Thanks for telling us. It won't show anywhere.")))}
              >
                No, not us
              </Button>
            </div>
            {!business && (
              <p className="mt-4 text-sm text-muted-foreground">
                Joining is free. Once your business is set up, the job is in your Inbox to confirm.
                {!isAuthenticated && (
                  <>
                    {" "}
                    <button
                      type="button"
                      className="font-medium text-foreground underline underline-offset-4"
                      onClick={() => {
                        rememberWorkInvite(token);
                        navigate("/login", { state: { from: { pathname: `/work/${token}` } } });
                      }}
                    >
                      Already on ABRI? Log in
                    </button>
                  </>
                )}
              </p>
            )}
          </>
        )}

        {invite && (
          <p className="mt-10 text-xs text-muted-foreground">
            {stopped ? (
              "Done. We won't email you invitations again."
            ) : (
              <button
                type="button"
                disabled={busy}
                className="underline underline-offset-4 hover:text-foreground"
                onClick={() => act(async () => (await stopWorkInvites(token), setStopped(true)))}
              >
                Don&rsquo;t email me again
              </button>
            )}
          </p>
        )}
      </div>
    </section>
  );
}

export { WorkInvite };
