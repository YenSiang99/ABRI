import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SectionLayout, PageFrame } from "@/components/app/SectionLayout";
import { PrivateBrowsingToggle } from "@/pages/app/CheckHistory";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { endOtherSessions, endSession, fetchSessions, forgotPassword } from "@/lib/api/auth";
import { fetchProfileViewers, setPrivateBrowsing } from "@/lib/api/watches";
import { fetchMailPreferences, setMailPreference } from "@/lib/api/mail";
import { MAIL_GROUPS } from "@/lib/mailGroups";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

// Everything a member sets once and rarely visits: their sign-in, their plan,
// their verification and their privacy. Kept out of the daily menu so the
// menu is only the pages people use every week.

function Settings() {
  return (
    <SectionLayout
      title="Settings"
      description="Your sign-in, plan, verification, emails and privacy."
      tabs={[
        { to: "/app/settings", end: true, label: "Account" },
        { to: "/app/settings/plan", label: "Plan" },
        { to: "/app/settings/verification", label: "Verification" },
        { to: "/app/settings/emails", label: "Emails" },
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

const METHOD_LABEL = {
  password: "Password",
  google: "Google",
  facebook: "Facebook",
  "email-link": "Email link",
};

const when = (iso) =>
  new Date(iso).toLocaleString("en-MY", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Every browser this account is signed in on, with a way to end each.
function SignedInDevices() {
  const [sessions, setSessions] = useState(null);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    let live = true;
    fetchSessions()
      .then((s) => live && setSessions(s))
      .catch(() => live && setSessions([]));
    return () => {
      live = false;
    };
  }, []);

  async function end(key, request, keep, message) {
    setBusy(key);
    try {
      await request();
      setSessions((list) => list.filter(keep));
      toast.success(message);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  }

  if (!sessions?.length) return null;
  const others = sessions.filter((s) => !s.current);
  // This browser first, whatever was used last.
  const ordered = [...sessions.filter((s) => s.current), ...others];

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-foreground">Where you&rsquo;re signed in</h2>
        {others.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => end("others", endOtherSessions, (s) => s.current, "Signed out everywhere else")}
          >
            Sign out everywhere else
          </Button>
        )}
      </div>
      <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {ordered.map((s) => (
          <Row
            key={s.id}
            label={`${METHOD_LABEL[s.method] ?? s.method} · since ${when(s.createdAt)}`}
            action={
              s.current ? (
                <span className="text-xs text-emerald-600 dark:text-emerald-400">This device</span>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => end(s.id, () => endSession(s.id), (x) => x.id !== s.id, `Signed out ${s.device}`)}
                >
                  Sign out
                </Button>
              )
            }
          >
            {s.device}
            {!s.current && <span className="text-sm text-muted-foreground"> · last used {when(s.lastSeenAt)}</span>}
          </Row>
        ))}
      </div>
    </section>
  );
}

const THEMES = [
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
];

// Light or dark, kept in this browser.
function ThemeChoice() {
  const { theme, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label="Appearance" className="flex gap-1 rounded-lg bg-secondary p-1">
      {THEMES.map(([key, label, Icon]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={theme === key}
          onClick={() => setTheme(key)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium",
            theme === key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="h-4 w-4" /> {label}
        </button>
      ))}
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
    <PageFrame title="Account" description="How you sign in, and how ABRI looks.">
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
        {/* Only once connected: the button may not be on yet. */}
        {account?.facebook && <Row label="Facebook sign-in">Connected</Row>}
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
        <Row label="Appearance" action={<ThemeChoice />}>
          Light or dark, on this device.
        </Row>
        <Row
          label="About your business"
          action={
            <Button size="sm" variant="outline" render={<Link to="/app/welcome" />} nativeButton={false}>
              Change
            </Button>
          }
        >
          What you told us, so we can suggest the right businesses.
        </Row>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Your name, photo and contact details on your profile are edited on{" "}
        <Link to="/app/profile" className="font-medium text-foreground underline underline-offset-4">
          Profile
        </Link>
        .
      </p>
      <SignedInDevices />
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

// Which follow-up emails they get. At most two a week whatever is on.
function EmailSettings() {
  const { account } = useAuth();
  const [on, setOn] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetchMailPreferences()
      .then((p) => live && setOn(p))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, []);

  async function change(group, next) {
    setBusy(true);
    try {
      setOn(await setMailPreference(group, next));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageFrame title="Emails" description={`What we send to ${account?.email}.`}>
      {!on ? (
        <p className="text-sm text-muted-foreground">{error || "Loading…"}</p>
      ) : (
        <>
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {MAIL_GROUPS.map((g) => (
              <div key={g.key} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <div className="text-[15px] text-foreground">{g.label}</div>
                  <div className="mt-0.5 text-sm text-muted-foreground">{g.hint}</div>
                </div>
                <Switch label={g.label} checked={on[g.key]} disabled={busy} onChange={(v) => change(g.key, v)} />
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            Emails about your sign-in, claim and plan are always sent.
          </p>
        </>
      )}
    </PageFrame>
  );
}

export { Settings, AccountSettings, EmailSettings, PrivacySettings };
