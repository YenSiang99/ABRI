import { createContext, useContext, useEffect, useState } from "react";

import { login as apiLogin, logout as apiLogout, getMe, googleSignIn } from "@/lib/api/auth";
import { submitBusinessClaim, submitClaimAsMember } from "@/lib/api/businesses";
import { markSignedIn } from "@/lib/returningVisitor";

const AuthContext = createContext(null);

function AuthProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [business, setBusiness] = useState(null);
  // Where an account with no approved business stands — /auth/me's `claim`:
  // { status: "pending" | "rejected" | "none", business } or null for an
  // owner or an admin. A pending claimant logs in to a limited app
  // (AppLayout) and this is what that app reads.
  const [claim, setClaim] = useState(null);
  // True until the initial /auth/me check resolves — the real session lives
  // in an httpOnly cookie, so (unlike the old localStorage-backed mock) we
  // can't know synchronously on first render whether one exists.
  const [loading, setLoading] = useState(true);

  // A NETWORK FAILURE IS NOT A LOGOUT, and conflating the two is what made
  // this app sign people out whenever the backend blinked — a dev-server
  // restart, a laptop waking up, a dropped wifi frame. lib/api/client.js
  // already draws the distinction: `status: 0` means the request never got a
  // response at all, while a real 401 means the server looked at the cookie
  // and said no. Only the second is a logout.
  //
  // Retried once before giving up, because the overwhelmingly common cause is
  // a backend that is a second from being back. On a genuine outage this ends
  // in the same place it used to — signed out — just not on the first stumble.
  useEffect(() => {
    let cancelled = false;

    async function bootstrap(attempt = 1) {
      try {
        const data = await getMe();
        if (cancelled) return;
        setAccount(data.account);
        setBusiness(data.business);
        setClaim(data.claim ?? null);
      } catch (err) {
        if (cancelled) return;
        if (err?.status === 0 && attempt === 1) {
          await new Promise((r) => setTimeout(r, 1500));
          if (cancelled) return;
          return bootstrap(2);
        }
        setAccount(null);
        setBusiness(null);
        setClaim(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Any session at all (an existing one found on load, a login, or one a
  // signup started) marks this device as a returning visitor's, which the
  // homepage reads to skip its first-visit entrance. Kept after logout.
  useEffect(() => {
    if (account) markSignedIn();
  }, [account]);

  // Re-fetches /auth/me without touching `loading` — for refreshing
  // `business` (endorsements/endorsementCount/endorsementLevel) after an action elsewhere in
  // the app changes it, e.g. accepting an endorsement changes *this* business's
  // own received-endorsement state, which nothing else would otherwise refresh
  // since AuthContext only fetches once on mount.
  async function refreshAccount() {
    try {
      const data = await getMe();
      setAccount(data.account);
      setBusiness(data.business);
      setClaim(data.claim ?? null);
    } catch (err) {
      // Same rule as the bootstrap above, and it matters more here: this runs
      // after an action the member just took, so clearing a live session
      // because one refresh could not reach the server would throw them out
      // mid-task. An unreachable server leaves the state exactly as it was —
      // possibly a moment stale, which is strictly better than wrong.
      if (err?.status === 0) return;
      setAccount(null);
      setBusiness(null);
      setClaim(null);
    }
  }

  async function login(email, password) {
    try {
      const data = await apiLogin(email, password);
      setAccount(data.account);
      setBusiness(data.business);
      setClaim(data.claim ?? null);
      return { ok: true, isAdmin: Boolean(data.account?.isAdmin) };
    } catch (err) {
      return { ok: false, error: err.message, requiresEmailVerification: Boolean(err.requiresEmailVerification) };
    }
  }

  // A session some other call started — the signup screen's listing-email
  // code (Register's SubmittedStep) answers with the getMe() shape and the
  // cookie set, so there's nothing to fetch.
  // "Continue with Google". { ok, needsSignup, email, name } when there is no
  // ABRI account for it yet: the caller sends them to sign-up.
  async function loginWithGoogle(credential) {
    try {
      const data = await googleSignIn(credential);
      if (data.needsSignup) return { ok: false, needsSignup: true, email: data.email, name: data.name };
      applySession(data);
      return { ok: true, isAdmin: Boolean(data.account?.isAdmin) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  function applySession(data) {
    setAccount(data.account);
    setBusiness(data.business);
    setClaim(data.claim ?? null);
  }

  async function logout() {
    await apiLogout().catch(() => {});
    setAccount(null);
    setBusiness(null);
    setClaim(null);
  }

  // Submits a claim (either against an existing T0 listing or a brand new
  // business) to the real backend — see routes/businesses.js POST /claim.
  // Deliberately does NOT log the user in: the backend response tells the
  // caller which of the two verification paths this claim landed on
  // (domain-match, needs the emailed link opened; manual review, needs an
  // admin to approve it first).
  async function claimOrRegister({
    businessId,
    businessName,
    category,
    location,
    regNumber,
    repName,
    repEmail,
    repPhone,
    repRole,
    password,
    // Signed up with Google instead of a password: Google's ID token. The
    // claim is then approved and they are signed in at once.
    googleCredential,
    // The tapped card's token, when the claim started from a card tap while
    // logged out (/register?card=<token>). The backend parks it and connects
    // the two once this account's first session begins, which may be days
    // later.
    connectCard,
  }) {
    try {
      const result = await submitBusinessClaim({
        businessId,
        businessName,
        category,
        location,
        ssm: regNumber,
        repName,
        repEmail,
        repPhone,
        repRole,
        password: googleCredential ? undefined : password,
        googleCredential: googleCredential || undefined,
        connectCardToken: connectCard,
      });
      if (result.signedIn) {
        applySession(result);
        return { ok: true, signedIn: true };
      }
      // Every claim now waits only on the confirm link, which approves it.
      // `token` is only present in local dev, with no mail provider.
      return {
        ok: true,
        requiresEmailVerification: true,
        verificationMethod: result.verificationMethod ?? "email-confirmed",
        token: result.token ?? null,
      };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  // Claiming from inside the app, as a logged-in account with no approved
  // business. Applies the returned account view directly.
  async function claimAsMember(payload) {
    try {
      const data = await submitClaimAsMember(payload);
      setAccount(data.account);
      setBusiness(data.business);
      setClaim(data.claim ?? null);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  const value = {
    account,
    business,
    claim,
    isAuthenticated: Boolean(account),
    isAdmin: Boolean(account?.isAdmin),
    loading,
    login,
    loginWithGoogle,
    logout,
    claimOrRegister,
    claimAsMember,
    applySession,
    refreshAccount,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}

export { AuthProvider, useAuth };
