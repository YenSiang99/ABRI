import { Link } from "react-router-dom";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

// "Profile 45%", filling left to right, linking to the Profile page. Only a
// percentage, never the scoring behind it: the point is that an unfinished
// profile looks unfinished.
function CompletenessPill({ percent, className }) {
  if (percent == null) return null;
  const done = percent >= 100;

  return (
    <Link
      to="/app/profile"
      aria-label={done ? "Your profile is complete" : `Your profile is ${percent}% complete. Finish it`}
      title={done ? "Your profile is complete" : "Finish your profile"}
      className={cn(
        "relative inline-flex h-8 items-center overflow-hidden rounded-full border border-border bg-secondary px-3 text-xs font-semibold text-foreground transition-colors hover:border-foreground/30",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("absolute inset-y-0 left-0 transition-all", done ? "bg-emerald-500/25" : "bg-yellow/40 dark:bg-yellow/25")}
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
      <span className="relative inline-flex items-center gap-1.5">
        {done && <Check className="h-3.5 w-3.5" />}
        Profile {percent}%
      </span>
    </Link>
  );
}

export { CompletenessPill };
