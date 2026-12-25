import { useState } from "react";
import { Star } from "lucide-react";

import { cn } from "@/lib/utils";

const LABELS = ["", "Poor", "Below expectations", "Okay", "Good", "Excellent"];

// A rating shown: five stars, each filled by how much of it the value covers,
// so 4.7 reads as four and most of a fifth, not five.
function Stars({ value, className, size = "h-4 w-4" }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const part = Math.min(Math.max(value - (n - 1), 0), 1);
        return (
          <span key={n} className="relative inline-flex">
            <Star className={cn(size, "fill-transparent text-border")} />
            {part > 0 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${part * 100}%` }}>
                <Star className={cn(size, "max-w-none shrink-0 fill-amber-400 text-amber-400")} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

// A rating picked: five star buttons, with what the choice means beside them.
function StarInput({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex items-center gap-3">
      <div role="radiogroup" aria-label="Rating" className="flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} ${n === 1 ? "star" : "stars"}: ${LABELS[n]}`}
            onClick={() => onChange(n)}
            onMouseEnter={() => setHover(n)}
            className="p-1"
          >
            <Star
              className={cn(
                "h-8 w-8 transition-colors",
                n <= shown ? "fill-amber-400 text-amber-400" : "fill-transparent text-border",
              )}
            />
          </button>
        ))}
      </div>
      <span className="text-sm text-muted-foreground">{LABELS[shown]}</span>
    </div>
  );
}

export { Stars, StarInput };
