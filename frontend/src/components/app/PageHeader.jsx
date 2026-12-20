import { cn } from "@/lib/utils";

// The header every logged-in page opens with: a title, one plain sentence
// under it, and the page's main action on the right. No uppercase label above
// the title and no paragraph explaining how the feature works; the page
// itself should make that obvious (21 Dec 2026: the old labels and blurbs
// made the app read as generated rather than written).
function PageHeader({ title, children, action, className }) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl">{title}</h1>
        {children && <p className="mt-2 max-w-2xl text-[15px] text-muted-foreground">{children}</p>}
      </div>
      {action}
    </div>
  );
}

// What a page shows when it has nothing to list: what will appear here, and
// the one thing to do about it. Left-aligned and solid, so an empty page
// reads as a starting point rather than an error.
function EmptyState({ title, children, action, className }) {
  return (
    <div className={cn("mt-6 rounded-2xl border border-border bg-card p-6 md:p-8", className)}>
      <div className="text-base font-semibold text-foreground">{title}</div>
      {children && <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-5 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export { PageHeader, EmptyState };
