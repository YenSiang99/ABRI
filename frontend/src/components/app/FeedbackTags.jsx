import { TAG_LABEL } from "@/lib/feedback";
import { cn } from "@/lib/utils";

// Spans, so it can sit inside a button (a past work row).
function FeedbackTags({ tags, className }) {
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((t) => (
        <span key={t} className="rounded-full bg-grey-200 px-2.5 py-0.5 text-xs font-medium text-ink dark:bg-white/10 dark:text-foreground">
          {TAG_LABEL[t] ?? t}
        </span>
      ))}
    </span>
  );
}

export { FeedbackTags };
