import { useEffect, useState } from "react";

import { facebookStartUrl, getFacebookConfig } from "@/lib/api/auth";

// "Continue with Facebook": a plain link out, since Facebook sends the person
// back to the server (backend/src/lib/facebookAuth.js). `from` is the page to
// come back to: /register… for someone signing up, or where they were headed.
// Draws nothing while the server has no Facebook app.

let configPromise = null;
function loadConfig() {
  configPromise ??= getFacebookConfig()
    .then((c) => Boolean(c?.enabled))
    .catch(() => false);
  return configPromise;
}

function FacebookButton({ from, onReady, onClick }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let live = true;
    loadConfig().then((on) => {
      if (!live) return;
      setShown(on);
      onReady?.(on);
    });
    return () => {
      live = false;
    };
  }, [onReady]);

  if (!shown) return null;
  return (
    // Same shape and size as the button Google draws above it.
    <a
      href={facebookStartUrl(from)}
      onClick={onClick}
      className="mx-auto flex h-10 w-full max-w-[400px] items-center justify-center gap-2.5 rounded-full border border-[#dadce0] bg-white text-sm font-medium text-[#3c4043] transition-colors hover:bg-[#f8faff] dark:border-[#8e918f] dark:bg-[#131314] dark:text-[#e3e3e3] dark:hover:bg-[#1f1f20]"
    >
      <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden="true">
        <path
          fill="#1877F2"
          d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z"
        />
      </svg>
      Continue with Facebook
    </a>
  );
}

export { FacebookButton };
