import { createContext, useContext } from "react";
import { NavLink, Outlet } from "react-router-dom";

import { PageHeader } from "@/components/app/PageHeader";
import { cn } from "@/lib/utils";

// A page made of a few tabs, each its own URL (/app/network/connections,
// /app/settings/plan, ...). The header says what the whole section is for, the
// tab row says what's inside, and each tab's page renders below through
// <Outlet/>.
//
// The tab pages are ordinary pages that wrap themselves in <PageFrame>. On
// their own they get the full page header; inside a section, PageFrame drops
// that header (the section already has one) and shows the tab's one-line
// description and main button instead. So a page can live in a section or on
// its own without knowing which.

const SectionContext = createContext(false);

function SectionTabs({ tabs, className }) {
  return (
    <nav aria-label="Sections" className={cn("flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]", className)}>
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            cn(
              "flex shrink-0 items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors",
              isActive
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )
          }
        >
          {t.label}
          {t.count > 0 && (
            <span className="min-w-5 rounded-full bg-accent px-1.5 text-center text-[11px] font-semibold leading-5 text-accent-foreground">
              {t.count > 99 ? "99+" : t.count}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function SectionLayout({ title, description, action, tabs, width = "max-w-5xl", hero }) {
  return (
    <div className={cn("mx-auto px-6 py-10", width)}>
      {hero ?? (
        <PageHeader title={title} action={action}>
          {description}
        </PageHeader>
      )}
      <SectionTabs tabs={tabs} className="mt-8" />
      <SectionContext.Provider value={true}>
        <div className="pt-6">
          <Outlet />
        </div>
      </SectionContext.Provider>
    </div>
  );
}

function PageFrame({ title, description, action, width = "max-w-5xl", children }) {
  const inSection = useContext(SectionContext);
  if (inSection) {
    return (
      <div>
        {(description || action) && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            {description ? <p className="max-w-2xl text-sm text-muted-foreground">{description}</p> : <span />}
            {action}
          </div>
        )}
        {children}
      </div>
    );
  }
  return (
    <div className={cn("mx-auto px-6 py-10", width)}>
      <PageHeader title={title} action={action}>
        {description}
      </PageHeader>
      <div className="mt-8">{children}</div>
    </div>
  );
}

export { SectionLayout, SectionTabs, PageFrame };
