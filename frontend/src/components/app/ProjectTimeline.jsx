import { Check, Flag, MessageSquare, UserPlus, X } from "lucide-react";

// A project's progress, oldest first. "update" rows are what members wrote;
// the rest are written by the server as the project moves. Adapted from the
// shelved Projects branch.
const KINDS = {
  started: { icon: Flag, message: (who) => `${who} started the project` },
  joined: { icon: UserPlus, message: (who) => `${who} joined`, tone: "accent" },
  update: { icon: MessageSquare, message: (who) => who },
  completed: { icon: Check, message: (who) => `${who} marked the project complete`, tone: "accent" },
  cancelled: { icon: X, message: (who) => `${who} cancelled the project`, tone: "danger" },
};

const TONES = {
  accent: "text-foreground",
  danger: "text-destructive",
};

function formatWhen(date) {
  return new Date(date).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function ProjectTimeline({ updates }) {
  if (!updates || updates.length === 0) return null;

  return (
    <ol className="space-y-3 border-l border-border pl-6">
      {updates.map((entry) => {
        const kind = KINDS[entry.type];
        if (!kind) return null;
        const Icon = kind.icon;
        const who = entry.authorIsYou ? "You" : (entry.author?.name ?? "Someone");

        return (
          <li key={entry.id} className="relative">
            <span className="absolute -left-[33px] top-3 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-background">
              <Icon className={`h-3 w-3 ${TONES[kind.tone] ?? "text-muted-foreground"}`} />
            </span>
            <div className="rounded-xl border border-border bg-card px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span
                  className={`text-sm ${
                    entry.type === "update"
                      ? "font-semibold text-foreground"
                      : (TONES[kind.tone] ?? "text-muted-foreground")
                  }`}
                >
                  {kind.message(who)}
                </span>
                <span className="text-xs text-muted-foreground">{formatWhen(entry.createdAt)}</span>
              </div>
              {entry.body && (
                <p className="mt-1.5 whitespace-pre-line text-sm text-muted-foreground">{entry.body}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export { ProjectTimeline };
