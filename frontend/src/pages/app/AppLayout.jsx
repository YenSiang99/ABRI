import { useEffect, useState } from "react";
import { Link, Outlet, Navigate, useLocation } from "react-router-dom";
import { Menu } from "lucide-react";

import { AppSidebar } from "@/components/app/AppSidebar";
import { Toaster } from "@/components/ui/toaster";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { useAuth } from "@/context/AuthContext";
import { ClaimHome } from "@/pages/app/ClaimHome";
import { PersonPhoto } from "@/components/app/PersonPhoto";

// Where an account with no approved business may go. A trailing slash means
// "and everything under it".
const CLAIMANT_PATHS = ["/app", "/app/directory", "/app/business/"];

// The desktop sidebar can shrink to an icon rail, for pages that want the
// width (the Opportunities board). Remembered per browser.
const COLLAPSED_KEY = "abri.sidebarCollapsed";

function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === "1");
  function toggleCollapsed() {
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSED_KEY, c ? "0" : "1");
      return !c;
    });
  }
  const { isAdmin, business, account } = useAuth();
  const { pathname } = useLocation();

  // Portaled content (dialogs, toasts) mounts to document.body, outside this
  // subtree, so the theme class has to live on body for them to inherit it.
  useEffect(() => {
    document.body.classList.add("app-theme");
    return () => document.body.classList.remove("app-theme");
  }, []);

  // Admin accounts have no business, so every other /app/* page (which
  // assumes one exists — see AppSidebar/Dashboard) would break for them.
  // Keep admins confined to the /app/admin subtree instead of teaching
  // each page about the admin case. A prefix rather than an equality check
  // so admin can have more than one screen (claims review, endorsement review).
  if (isAdmin && !pathname.startsWith("/app/admin")) {
    return <Navigate to="/app/admin" replace />;
  }

  // No approved business: a pending or rejected claimant, or a signup that
  // never claimed. Same move as the admin confinement above — rather than
  // teach every page about a missing business, these accounts get the claim
  // screen at /app, the directory and profiles, and nothing else. The server
  // agrees: it treats them as having no business (middleware/auth.js).
  const claimant = !isAdmin && !business;
  if (claimant && !CLAIMANT_PATHS.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p))) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div className="flex min-h-screen w-full bg-background">
      <AppSidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        collapsed={collapsed}
        onToggleCollapsed={toggleCollapsed}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-foreground hover:bg-muted lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {business && (
              <Link to="/app/profile" aria-label="Your profile" title="Your profile" className="rounded-full">
                <PersonPhoto
                  person={account}
                  className="size-8 bg-accent text-xs font-semibold text-accent-foreground"
                />
              </Link>
            )}
          </div>
        </header>
        {/* Only reachable unconfirmed through the signup screen's listing-email
            code (routes/businesses.js), which logs them in before they've
            opened their own confirm link. Login refuses them until they do. */}
        {account && !account.emailVerified && (
          <div className="border-b border-border bg-muted px-4 py-2 text-sm text-foreground">
            Confirm your email — we sent a link to <strong>{account.email}</strong>. You&rsquo;ll
            need it to log in next time.
          </div>
        )}
        <main className="flex-1">
          {claimant && pathname === "/app" ? <ClaimHome /> : <Outlet />}
        </main>
      </div>
      <Toaster />
    </div>
  );
}

export { AppLayout };
