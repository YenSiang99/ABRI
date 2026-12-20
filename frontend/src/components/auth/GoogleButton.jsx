import { useEffect, useRef, useState } from "react";

import { getGoogleConfig } from "@/lib/api/auth";

// Google's own "Continue with Google" button (Google Identity Services).
// Picking an account calls `onCredential(idToken)`; the server checks the
// token (backend/src/lib/googleAuth.js). Draws nothing while the server has
// no Google client ID, or if Google's script can't load, so the pages work
// the same without it.
//
// The client ID and the script are fetched once per page load and shared.

let configPromise = null;
function loadConfig() {
  configPromise ??= getGoogleConfig()
    .then((c) => c?.clientId ?? null)
    .catch(() => null);
  return configPromise;
}

let scriptPromise = null;
function loadScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error("Google sign-in couldn't load."));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

// `text`: "continue_with" (default), "signin_with" or "signup_with".
// `onReady(shown)` says whether a button was drawn, for a divider next to it.
function GoogleButton({ onCredential, text = "continue_with", onReady }) {
  const box = useRef(null);
  const callback = useRef(onCredential);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    callback.current = onCredential;
  }, [onCredential]);

  // Google draws a fixed-width button; this fits it to the space it has.
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.min(400, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!width) return undefined;
    let live = true;
    (async () => {
      const clientId = await loadConfig();
      if (!clientId) return live && onReady?.(false);
      try {
        await loadScript();
      } catch {
        return live && onReady?.(false);
      }
      if (!live || !box.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => callback.current(response.credential),
        ux_mode: "popup",
        use_fedcm_for_prompt: true,
      });
      box.current.replaceChildren();
      window.google.accounts.id.renderButton(box.current, {
        type: "standard",
        theme: document.documentElement.classList.contains("dark") ? "filled_black" : "outline",
        size: "large",
        shape: "pill",
        text,
        logo_alignment: "center",
        width,
      });
      onReady?.(true);
    })();
    return () => {
      live = false;
    };
  }, [width, text, onReady]);

  return <div ref={box} className="flex min-h-0 w-full justify-center [&:not(:empty)]:min-h-[44px]" />;
}

export { GoogleButton };
