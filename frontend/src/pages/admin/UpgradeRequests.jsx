import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { ReasonDialog } from "@/components/app/Reason";
import { dismissUpgradeRequest, fetchUpgradeRequests, setBusinessMembershipTier } from "@/lib/api/admin";
import { membershipTierLabel, membershipTierPrice } from "@/lib/membershipTiers";
import { toast } from "@/lib/toast";

// Members who asked to pay. There is no checkout: contact them, take the
// payment, then record it here, which starts their year and closes the
// request. Renders nothing while nobody is waiting.
function UpgradeRequests({ onRecorded }) {
  const [requests, setRequests] = useState([]);
  const [paying, setPaying] = useState(null);
  const [dismissing, setDismissing] = useState(null);

  const load = () =>
    fetchUpgradeRequests()
      .then(setRequests)
      .catch((err) => toast.error(err.message));
  useEffect(() => {
    load();
  }, []);

  async function act(fn, done) {
    try {
      await fn();
    } catch (err) {
      toast.error(err.message);
      return false;
    }
    toast.success(done);
    await load();
    return true;
  }

  if (!requests.length) return null;
  return (
    <section className="mt-8 rounded-2xl border border-border bg-card">
      <h2 className="px-5 pt-4 text-sm font-semibold text-foreground">Wants to upgrade ({requests.length})</h2>
      <ul className="mt-2 divide-y divide-border">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm text-foreground">
                <span className="font-medium">{r.business.name}</span> ·{" "}
                {r.business.membershipTier === r.tier
                  ? `renew ${membershipTierLabel[r.tier]}`
                  : `${membershipTierLabel[r.business.membershipTier]} to ${membershipTierLabel[r.tier]}`}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {r.account.name} ·{" "}
                <a className="underline underline-offset-2" href={`mailto:${r.account.email}`}>
                  {r.account.email}
                </a>{" "}
                · {r.account.phone} · asked {new Date(r.createdAt).toLocaleDateString("en-MY", { day: "numeric", month: "short" })}
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDismissing(r)}
            >
              Dismiss
            </Button>
            <Button size="sm" onClick={() => setPaying(r)}>
              Record payment
            </Button>
          </li>
        ))}
      </ul>
      <ReasonDialog
        open={Boolean(dismissing)}
        title={`Dismiss ${dismissing?.business.name}'s request?`}
        description="They aren't told, and can ask again."
        placeholder="e.g. Called them, staying on Free for now"
        confirmLabel="Dismiss"
        onClose={() => setDismissing(null)}
        onConfirm={(reason) => act(() => dismissUpgradeRequest(dismissing.id, reason), "Request dismissed")}
      />
      <ReasonDialog
        open={Boolean(paying)}
        title={`Record ${paying?.business.name}'s payment?`}
        description={
          paying &&
          `${membershipTierLabel[paying.tier]}, ${membershipTierPrice[paying.tier]} for one year. ${
            ["L0", "L1"].includes(paying.business.verificationLevel)
              ? "It starts the day they're ABRI Verified."
              : "It starts now."
          }`
        }
        placeholder="e.g. Bank transfer 12 Dec, ref 88121"
        confirmLabel="Record payment"
        confirmVariant="default"
        onClose={() => setPaying(null)}
        onConfirm={async (reason) => {
          const worked = await act(
            () => setBusinessMembershipTier(paying.business.id, { membershipTier: paying.tier, paid: true, reason }),
            "Payment recorded",
          );
          if (worked) onRecorded();
          return worked;
        }}
      />
    </section>
  );
}

export { UpgradeRequests };
