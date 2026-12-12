import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Menu, X } from "lucide-react";

import logoWhite from "@/assets/home/logo-white.png";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";

// The black bar from "ABRI Website – Light BG" (Dec 2026): white links, the
// current one underlined in gold, Sign in as text and Join ABRI as a gold
// pill. The design draws a chevron after each link, but there are no menus
// to open yet, so they are plain links until there are.
const NAV_LINKS = [
  { to: "/directory", label: "Discover" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#opportunities", label: "Opportunities" },
  { href: "/#pricing", label: "Pricing" },
  { to: "/ask", label: "Ask ABRI" },
];

const LINK =
  "relative py-1 text-[15px] font-medium text-white/85 transition-colors hover:text-white after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-yellow after:opacity-0 after:transition-opacity";
const LINK_ON = "text-white after:opacity-100";

const JOIN =
  "inline-flex h-10 items-center gap-2 rounded-full bg-yellow px-5 text-[15px] leading-none font-semibold text-ink transition-all duration-200 hover:-translate-y-px hover:bg-yellow-hi";

const TOGGLE = "border-white/25 text-white hover:bg-white/10 dark:border-white/25 dark:text-white dark:hover:bg-white/10";

function NavItem({ link, className, onClick }) {
  const { hash, pathname } = useLocation();
  if (link.to) {
    return (
      <NavLink to={link.to} onClick={onClick} className={({ isActive }) => cn(className, isActive && LINK_ON)}>
        {link.label}
      </NavLink>
    );
  }
  const on = pathname === "/" && hash === link.href.slice(1);
  return (
    <a href={link.href} onClick={onClick} className={cn(className, on && LINK_ON)}>
      {link.label}
    </a>
  );
}

function NavBar() {
  const [open, setOpen] = useState(false);
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const close = () => setOpen(false);

  function handleSignOut() {
    logout();
    close();
    navigate("/");
  }

  return (
    <nav
      className="sticky top-0 z-50 bg-black px-[17px] min-[480px]:px-[calc(var(--hr)*2)] min-[992px]:px-[calc(var(--hr)*8)]"
      style={{ "--hr": "clamp(11.2px, calc(7.2px + 0.46vw), 14.4px)" }}
      aria-label="Main"
    >
      {/* Same edges as the hero: Blinq's spacing unit (see HomeHero.jsx). */}
      <div className="mx-auto flex h-16 w-full max-w-[calc(var(--hr)*104)] items-center justify-between gap-6 min-[480px]:h-[82px]">
        <Link to="/" aria-label="ABRI home" className="flex items-center">
          <img src={logoWhite} alt="ABRI" className="h-11 w-auto min-[480px]:h-[54px]" />
        </Link>

        <div className="hidden items-center gap-9 lg:flex">
          {NAV_LINKS.map((link) => (
            <NavItem key={link.label} link={link} className={LINK} />
          ))}
        </div>

        <div className="flex items-center gap-4">
          <ThemeToggle className={cn("hidden lg:inline-flex", TOGGLE)} />
          {isAuthenticated ? (
            <>
              <Link to="/app" className={cn(LINK, "hidden lg:inline")}>
                Dashboard
              </Link>
              <button type="button" onClick={handleSignOut} className={JOIN}>
                Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className={cn(LINK, "hidden lg:inline")}>
                Sign in
              </Link>
              <Link to="/register" className={JOIN}>
                Join ABRI
              </Link>
            </>
          )}
          <ThemeToggle className={cn("lg:hidden", TOGGLE)} />
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex size-10 items-center justify-center rounded-full text-white hover:bg-white/10 lg:hidden"
          >
            {open ? <X className="size-[18px]" /> : <Menu className="size-[18px]" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-white/10 bg-black px-5 pt-3 pb-6 sm:px-6 lg:hidden">
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <NavItem
                key={link.label}
                link={link}
                onClick={close}
                className="rounded-lg px-2 py-2.5 text-[16px] font-medium text-white/85 hover:bg-white/10 hover:text-white"
              />
            ))}
            {isAuthenticated ? (
              <>
                <Link
                  to="/app"
                  onClick={close}
                  className="mt-3 inline-flex h-11 items-center justify-center rounded-full border border-white/25 px-4 text-[15px] font-semibold text-white hover:border-white"
                >
                  Dashboard
                </Link>
                <button type="button" onClick={handleSignOut} className={cn(JOIN, "mt-2 h-11 justify-center")}>
                  Log out
                </button>
              </>
            ) : (
              <Link
                to="/login"
                onClick={close}
                className="mt-3 inline-flex h-11 items-center justify-center rounded-full border border-white/25 px-4 text-[15px] font-semibold text-white hover:border-white"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}

export { NavBar };
