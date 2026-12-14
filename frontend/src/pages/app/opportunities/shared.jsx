import { cn } from "@/lib/utils";

const STATUS = {
  open: { label: "Open", className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  in_progress: { label: "In progress", className: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  completed: { label: "Completed", className: "border-border bg-secondary text-foreground" },
  closed: { label: "Closed", className: "border-border bg-secondary text-muted-foreground" },
};

function StatusPill({ status }) {
  const s = STATUS[status] ?? STATUS.closed;
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium", s.className)}>
      {s.label}
    </span>
  );
}

export { StatusPill };
