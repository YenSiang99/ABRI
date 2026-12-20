import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SectionLayout, PageFrame } from "@/components/app/SectionLayout";
import { PrivateBrowsingToggle } from "@/pages/app/CheckHistory";
import { useAuth } from "@/context/AuthContext";
import { forgotPassword } from "@/lib/api/auth";
import { fetchProfileViewers, setPrivateBrowsing } from "@/lib/api/watches";
import { toast } from "@/lib/toast";

// Everything a member sets once and rarely visits: their sign-in, their plan,
// their verification and their privacy. Kept out of the daily menu so the
// menu is only the pages people use every week.

function Settings() {
  return (
    <SectionLayout
      title="Settings"
      description="Your sign-in, plan, verification and privacy."
      tabs={[
        { to: "/app/settings", end: true, label: "Account" },
        { to: "/app/settings/plan", label: "Plan" },
        { to: "/app/settings/verification", label: "Verification" },
        { to: "/app/settings/privacy", label: "Privacy" },
      ]}
    />
  );
}

function Row({ label, children, action }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="mt-0.5 text-[15px] text-foreground">{children}</div>
      </div>
      {action}
    </div>
  );
}

function AccountSettings() {
  const { account, logout } = useAuth();
  const navigate = useNavigate();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function sendReset() {
    setBusy(true);
    try {
      await forgotPassword(account.email);
      setSent(true);
      toast.success(`We sent a link to ${account.email}`);
    } catch (err) {
      toast.error(err.message ?? "Couldn't send the email. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await logout();
    navigate("/login");
  }

  return (
    <PageFrame title="Account" description="How you sign in to ABRI.">
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        <Row label="Name">
          {account?.name}
          {account?.role ? <span className="text-muted-foreground"> · {account.role}</span> : null}
        </Row>
        <Row label="Email">
          <span className="inline-flex items-center gap-2">
            {account?.email}
            {account?.emailVerified && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Confirmed
              </span>
            )}
          </span>
        </Row>
        <Row label="Google sign-in">{account?.google ? "Connected" : "Not connected. Sign in with Google once to connect it."}</Row>
        <Row
          label="Password"
          action={
            <Button size="sm" variant="outline" disabled={busy || sent} onClick={sendReset}>
              {sent ? "Link sent" : "Change password"}
            </Button>
          }
        >
          We&rsquo;ll email you a link to set a new one.
        </Row>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Your name, photo and contact details on your profile are edited on{" "}
        <Link to="/app/profile" className="font-medium text-foreground underline underline-offset-4">
          Profile
        </Link>
        .
      </p>
      <Button variant="ghost" className="mt-6" onClick={signOut}>
        Sign out
      </Button>
    </PageFrame>
  );
}

function PrivacySettings() {
  const [value, setValue] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetchProfileViewers()
      .then((d) => live && setValue(Boolean(d.privateBrowsing)))
      .catch(() => live && setValue(false));
    return () => {
      live = false;
    };
  }, []);

  async function change(next) {
    setBusy(true);
    try {
      await setPrivateBrowsing(next);
      setValue(next);
    } catch (err) {
      toast.error(err.message ?? "Couldn't change that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageFrame title="Privacy" description="Control what other businesses learn when you look at them.">
      {value === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <PrivateBrowsingToggle value={value} onChange={change} busy={busy} />
      )}
    </PageFrame>
  );
}

export { Settings, AccountSettings, PrivacySettings };
