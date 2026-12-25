import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { setupMfa, submitMfa } from "@/lib/api/auth";

// The second step of an admin's sign-in (backend/src/lib/mfa.js). The first
// time it shows a QR code to scan; after that, only the box for the code.
// ProtectedRoute renders it in place of whatever admin page they were headed
// for, which then opens by itself once the code is accepted.
function AdminCode() {
  const { account, mfa, applySession, logout } = useAuth();
  const navigate = useNavigate();
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The accepted answer, held back while there is something to read first:
  // new recovery codes, or how many are left.
  const [passed, setPassed] = useState(null);

  const enrolling = !mfa.enrolled;
  useEffect(() => {
    if (!enrolling) return undefined;
    let live = true;
    setupMfa()
      .then((s) => live && setSetup(s))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [enrolling]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await submitMfa(code);
      if (data.recoveryCodes || data.recoveryCodesLeft !== undefined) setPassed(data);
      else applySession(data);
    } catch (err) {
      setError(err.message);
      setCode("");
      setBusy(false);
    }
  }

  function signOut() {
    navigate("/login", { replace: true });
    logout();
  }

  if (passed) return <Passed result={passed} onContinue={() => applySession(passed)} />;

  return (
    <Frame title={enrolling ? "Set up your authenticator app" : "Enter your code"}>
      {enrolling ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            Admin accounts need a code from an app as well as a password. Scan this with Google Authenticator,
            Microsoft Authenticator or 1Password.
          </p>
          {setup && (
            <>
              <div className="mx-auto mt-5 w-fit rounded-xl bg-white p-4">
                <QRCodeSVG value={setup.uri} size={176} title="QR code for your authenticator app" />
              </div>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Can&rsquo;t scan? Type this in:
                <span className="mt-1 block font-mono text-[13px] break-all text-foreground select-all">
                  {setup.secret.match(/.{1,4}/g).join(" ")}
                </span>
              </p>
            </>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          {useRecovery
            ? "One of the recovery codes you saved. Each works once."
            : `The 6 digits your authenticator app shows for ${account?.email}.`}
        </p>
      )}

      <form onSubmit={submit} className="mt-5 space-y-3">
        <Input
          key={useRecovery ? "recovery" : "code"}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-label={useRecovery ? "Recovery code" : "6-digit code"}
          inputMode={useRecovery ? "text" : "numeric"}
          autoComplete="one-time-code"
          placeholder={useRecovery ? "ABCDE-FGHJK" : "123456"}
          maxLength={useRecovery ? 20 : 7}
          className="h-12 text-center font-mono text-lg tracking-[0.2em]"
          autoFocus
        />
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={busy || !code.trim() || (enrolling && !setup)}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {enrolling ? "Turn it on" : "Continue"}
        </Button>
      </form>

      <div className="mt-4 flex justify-between text-sm">
        {enrolling ? (
          <span />
        ) : (
          <button
            type="button"
            className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              setUseRecovery((v) => !v);
              setCode("");
              setError("");
            }}
          >
            {useRecovery ? "Use the app instead" : "Lost your phone?"}
          </button>
        )}
        <button type="button" className="text-muted-foreground hover:text-foreground" onClick={signOut}>
          Sign out
        </button>
      </div>
    </Frame>
  );
}

function Passed({ result, onContinue }) {
  const [copied, setCopied] = useState(false);
  const codes = result.recoveryCodes;

  if (!codes) {
    return (
      <Frame title={`${result.recoveryCodesLeft} recovery codes left`}>
        <p className="mt-2 text-sm text-muted-foreground">
          You used one to get in. If your phone is gone for good, have your authenticator reset on the server and set it
          up again on the new one.
        </p>
        <Button size="lg" className="mt-5 w-full" onClick={onContinue}>
          Continue
        </Button>
      </Frame>
    );
  }

  return (
    <Frame title="Save your recovery codes">
      <p className="mt-2 text-sm text-muted-foreground">
        If you lose your phone, one of these gets you in. Each works once, and this is the only time they&rsquo;re shown.
      </p>
      <ul className="mt-5 grid grid-cols-2 gap-2 rounded-xl border border-border bg-secondary p-4 text-center font-mono text-sm text-foreground">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-5 flex gap-2">
        <Button
          variant="outline"
          size="lg"
          className="flex-1"
          onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied(true), () => {})}
        >
          <Copy className="size-4" /> {copied ? "Copied" : "Copy"}
        </Button>
        <Button size="lg" className="flex-1" onClick={onContinue}>
          I&rsquo;ve saved them
        </Button>
      </div>
    </Frame>
  );
}

function Frame({ title, children }) {
  return (
    <div className="app-theme flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-[400px] rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export { AdminCode };
