import { UserPlus, Sparkle, TrendingUp, ShieldCheck, Crown, Check } from "lucide-react";

import { ENDORSEMENT_LEVELS, nextEndorsementLevel } from "@/lib/endorsementLevelData";
import { endorsementLevelLabel } from "@/lib/trustLabels";
import { cn } from "@/lib/utils";

// Where this business stands on the endorsement levels, drawn rather than
// written: the five levels as steps on a line, the ones reached filled in,
// the line into the next one filled as far as the member has got. Under it,
// the two counts that move it and ONE sentence saying what's next.
//
// It replaced a row of text ("0 received · 0 given · 1 more received to First
// Endorsement · How levels work"), which made a member read three clauses and
// open a dialog to learn what this picture shows at a glance.

const ICONS = { none: UserPlus, first: Sparkle, top20: TrendingUp, trusted: ShieldCheck, leader: Crown };

function requirement(level) {
  if (level.received === 0) return "Start";
  return level.given ? `${level.received} + ${level.given} given` : `${level.received} received`;
}

// How far from `from` to `to` the member has got, 0–1. Both counts must be
// met where a level asks for both, so the slower of the two sets the pace.
function progressBetween(from, to, { received, given }) {
  const part = (have, a, b) => (b <= a ? 1 : Math.min(1, Math.max(0, (have - a) / (b - a))));
  const r = part(received, from.received, to.received);
  return to.given > from.given ? Math.min(r, part(given, from.given, to.given)) : r;
}

function Stat({ value, label }) {
  return (
    <div className="text-right">
      <div className="text-3xl font-semibold tabular-nums tracking-tight text-foreground">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function EndorsementLadder({ levelKey, received, given, loading }) {
  const currentIndex = Math.max(0, ENDORSEMENT_LEVELS.findIndex((l) => l.key === levelKey));
  const current = ENDORSEMENT_LEVELS.at(currentIndex);
  const nextLevel = loading ? null : nextEndorsementLevel({ received, given });
  const CurrentIcon = ICONS[current.key] ?? UserPlus;

  let nextLine = null;
  if (!loading && !nextLevel) nextLine = "You've reached the top level.";
  if (nextLevel) {
    const needR = Math.max(0, nextLevel.received - received);
    const needG = Math.max(0, nextLevel.given - given);
    const parts = [
      needR && `${needR} more ${needR === 1 ? "endorsement" : "endorsements"}`,
      needG && `${needG} more given`,
    ].filter(Boolean);
    nextLine = (
      <>
        <span className="font-semibold text-foreground">{parts.join(" and ")}</span> to reach{" "}
        <span className="font-semibold text-foreground">{endorsementLevelLabel[nextLevel.key]}</span>
      </>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-yellow text-yellow-ink">
            <CurrentIcon className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Your level</div>
            <div className="text-xl font-semibold tracking-tight text-foreground">
              {endorsementLevelLabel[current.key]}
            </div>
          </div>
        </div>
        <div className="flex gap-8">
          <Stat value={loading ? "–" : received} label="received" />
          <Stat value={loading ? "–" : given} label="given" />
        </div>
      </div>

      {/* Phones: one row per level, so every name fits on one line. */}
      <ol className="mt-6 space-y-2 sm:hidden" aria-label="Endorsement levels">
        {ENDORSEMENT_LEVELS.map((level, i) => {
          const reached = i <= currentIndex;
          const isCurrent = i === currentIndex;
          const Icon = ICONS[level.key];
          return (
            <li
              key={level.key}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2",
                isCurrent ? "bg-yellow/10" : "",
              )}
            >
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2",
                  reached ? "border-yellow bg-yellow text-yellow-ink" : "border-border bg-card text-muted-foreground",
                )}
              >
                {reached && !isCurrent ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </span>
              <span className={cn("min-w-0 flex-1 truncate text-sm font-medium", reached ? "text-foreground" : "text-muted-foreground")}>
                {endorsementLevelLabel[level.key]}
              </span>
              <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                {isCurrent ? "You're here" : requirement(level)}
              </span>
            </li>
          );
        })}
      </ol>

      <ol className="mt-8 hidden sm:flex" aria-label="Endorsement levels">
        {ENDORSEMENT_LEVELS.map((level, i) => {
          const reached = i <= currentIndex;
          const isCurrent = i === currentIndex;
          const Icon = ICONS[level.key];
          const prev = i > 0 ? ENDORSEMENT_LEVELS.at(i - 1) : null;
          // Fill of the line coming INTO this step.
          const fill = !prev ? 0 : reached ? 1 : i === currentIndex + 1 && !loading ? progressBetween(prev, level, { received, given }) : 0;
          return (
            <li key={level.key} className="relative flex flex-1 flex-col items-center text-center">
              {prev && (
                <div className="absolute top-4 right-1/2 left-[-50%] h-1 -translate-y-1/2 rounded-full bg-border">
                  <div className="h-full rounded-full bg-yellow" style={{ width: `${fill * 100}%` }} />
                </div>
              )}
              <div
                className={cn(
                  "relative z-10 flex h-8 w-8 items-center justify-center rounded-full border-2",
                  reached ? "border-yellow bg-yellow text-yellow-ink" : "border-border bg-card text-muted-foreground",
                  isCurrent && "ring-4 ring-yellow/25",
                )}
              >
                {reached && !isCurrent ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </div>
              <div
                className={cn(
                  "mt-2 px-1 text-[12px] leading-tight font-medium",
                  reached ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {endorsementLevelLabel[level.key]}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">{requirement(level)}</div>
            </li>
          );
        })}
      </ol>

      {nextLine && <p className="mt-6 border-t border-border pt-4 text-sm text-muted-foreground">{nextLine}</p>}
    </div>
  );
}

export { EndorsementLadder };
