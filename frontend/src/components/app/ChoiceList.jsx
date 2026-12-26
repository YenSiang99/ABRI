import { cn } from "@/lib/utils";

// Pick one of a few reasons. options: [[value, label]]
function ChoiceList({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "w-full rounded-lg border px-3 py-2 text-left text-sm text-foreground",
            value === v ? "border-foreground bg-secondary font-medium" : "border-border hover:bg-secondary",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export { ChoiceList };
