import { TAG_LABEL } from "@/lib/feedback";
import { cn } from "@/lib/utils";

function FeedbackTags({ tags, className }) {
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((t) => (
        <li key={t} className="rounded-full bg-grey-200 px-2.5 py-0.5 text-xs font-medium text-ink dark:bg-white/10 dark:text-foreground">
          {TAG_LABEL[t] ?? t}
        </li>
      ))}
    </ul>
  );
}

export { FeedbackTags };
