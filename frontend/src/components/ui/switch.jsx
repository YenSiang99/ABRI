import { cn } from "@/lib/utils";

// An on/off setting. Positioned with `left`, not a transform: an absolutely
// positioned knob with no inset starts wherever the layout puts it.
function Switch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50",
        checked ? "bg-foreground" : "bg-secondary",
      )}
    >
      <span className={cn("absolute top-1 h-4 w-4 rounded-full bg-background transition-all", checked ? "left-6" : "left-1")} />
    </button>
  );
}

export { Switch };
