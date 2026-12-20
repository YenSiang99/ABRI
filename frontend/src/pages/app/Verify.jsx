import { useEffect, useRef, useState } from "react";
import { Check, FileText, Lock, ShieldCheck, Upload, X } from "lucide-react";
import { PageFrame } from "@/components/app/SectionLayout";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteSsmDocument, fetchSsmDocuments, submitSsm, uploadSsmDocument } from "@/lib/api/businesses";
import { toast } from "@/lib/toast";
import { VerificationBadge } from "@/components/badge/VerificationBadge";
import { AppVerificationBadge } from "@/components/badge/AppVerificationBadge";
import { ExplainBadge } from "@/components/badge/BadgeExplainer";
import { useAuth } from "@/context/AuthContext";
import { verificationLevelLabel } from "@/lib/trustLabels";
import { cn } from "@/lib/utils";
import { CLAIMED } from "@/lib/verificationLevels";
import { buildVerificationLevelData } from "@/lib/verificationLevelData";

// The verification page — ONE axis, on purpose.
//
// It briefly tried to be all three ("Levels & tiers", at /app/levels), with
// the endorsement ladder and the membership table bolted underneath. That page
// answered two different questions at once and did neither well: a member who
// only wanted to know why they were stuck at L1 had to scroll past pricing to
// find out. The other two axes now live where you can act on them —
// pages/app/Endorsements.jsx and pages/app/Plan.jsx — and the "what does this mark
// mean" question, which is the one that actually gets asked and gets asked in
// front of somebody else's badge, moved to components/badge/BadgeExplainer.jsx.
//
// What's left is what this page was before that detour, plus the progress
// rail: where you are, and what the next check needs.

// The status of a rung relative to where the member stands. Shared by the
// rail and the cards below it so the two can't disagree about which level is
// current — they render the same three states from one function.
function statusFor(idx, currentIndex) {
  if (idx < currentIndex) return "done";
  if (idx === currentIndex) return "current";
  return "locked";
}

const STATUS_MARK_CLASS = {
  done: "bg-foreground text-background",
  current: "bg-accent text-accent-foreground",
  locked: "bg-secondary text-muted-foreground",
};

const STATUS_ICON = {
  done: Check,
  current: ShieldCheck,
  locked: Lock,
};

// The breadcrumb: L1 → L2 → L3 → L4 with the member's position on it, above
// the detail cards. The cards already say everything this says — the point of
// the rail is that it says it in one glance, before any reading. A member who
// wants only "how far along am I" gets an answer without scrolling.
//
// Scrolls horizontally rather than wrapping. Four rungs stacked into two rows
// on a narrow screen stop reading as a sequence, which is the one thing this
// component is for.
function LevelRail({ levels, currentIndex }) {
  const last = levels.length - 1;

  return (
    <div>
      {/* Phones: one row per level, so names like "Transaction-Trusted"
          stay on one line. */}
      <ol className="space-y-2 sm:hidden">
        {levels.map((t, idx) => {
          const status = statusFor(idx, currentIndex);
          const Icon = STATUS_ICON[status];
          return (
            <li key={t.verificationLevel} className="flex items-center gap-3">
              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", STATUS_MARK_CLASS[status])}>
                <Icon className="h-4 w-4" />
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-sm font-medium",
                  status === "locked" ? "text-muted-foreground" : "text-foreground",
                )}
              >
                {verificationLevelLabel[t.verificationLevel]}
              </span>
              {status === "current" && <span className="shrink-0 text-xs text-muted-foreground">You&rsquo;re here</span>}
            </li>
          );
        })}
      </ol>
      <ol className="hidden items-start sm:flex">
        {levels.map((t, idx) => {
          const status = statusFor(idx, currentIndex);
          const Icon = STATUS_ICON[status];

          return (
            <li key={t.verificationLevel} className="flex min-w-0 flex-1 flex-col items-center">
              <div className="flex w-full items-center">
                {/* The segment entering this node is complete when the node
                    itself is reached; the one leaving it only when the NEXT
                    node is. Keyed off currentIndex rather than off `status`
                    so the line into the current rung fills in — the member
                    has travelled it. */}
                <span
                  className={cn(
                    "h-px flex-1",
                    idx === 0 ? "bg-transparent" : idx <= currentIndex ? "bg-foreground" : "bg-border",
                  )}
                />
                <span
                  className={cn(
                    "mx-1.5 flex h-9 w-9 flex-none items-center justify-center rounded-full",
                    STATUS_MARK_CLASS[status],
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span
                  className={cn(
                    "h-px flex-1",
                    idx === last ? "bg-transparent" : idx < currentIndex ? "bg-foreground" : "bg-border",
                  )}
                />
              </div>
              <div className="mt-2 px-1 text-center">
                {/* Names only, no L1-L4: the numbers meant nothing to members. */}
                <div
                  className={cn(
                    "text-xs font-semibold leading-tight",
                    status === "locked" ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  {verificationLevelLabel[t.verificationLevel]}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_SUPPORTING = 5;
// What the server accepts (it checks the bytes); this only steers the picker,
// and on a phone `image/*` offers the camera.
const ACCEPT = "application/pdf,image/*,.heic";

function formatSize(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// One uploaded file: its name and size, and a remove button while it's a
// draft. Submitted files can't be withdrawn (an admin may be reading them).
function DocumentRow({ doc, onRemove }) {
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2 text-sm">
      <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-foreground">{doc.filename}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{formatSize(doc.size)}</span>
      {onRemove && (
        <button
          type="button"
          onClick={() => onRemove(doc)}
          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label={`Remove ${doc.filename}`}
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </li>
  );
}

// A button that opens the file picker. Uploading starts as soon as files are
// picked, so a wrong or oversized file is caught now, not at submit.
function PickFiles({ label, multiple = false, disabled, onPick }) {
  const input = useRef(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = [...e.target.files];
          e.target.value = "";
          if (files.length) onPick(files);
        }}
      />
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
        <Upload className="size-4" aria-hidden />
        {label}
      </Button>
    </>
  );
}

// The SSM submission: the registration number plus the papers an admin judges
// it by. One required registration document (Borang A for an enterprise or
// partnership, the Section 17 certificate / Form 9 for a Sdn Bhd, or the SSM
// business profile) and up to five supporting ones.
//
// Two states, both derived from the session business plus the documents:
//
//   ssm == null  — nothing submitted; the form
//   ssm != null  — submitted; show it back and say who it is waiting on
//
// (An approved number is not this component's problem — the level has moved
// to L2 by then and the caller stops rendering it.) The admin queue reads the
// exact same pair, so what a member sees here and what an admin sees there
// cannot drift apart.
function SsmSubmission({ business }) {
  const { refreshAccount } = useAuth();
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [documents, setDocuments] = useState(null);
  const [uploading, setUploading] = useState(null); // the filename in flight

  useEffect(() => {
    let live = true;
    fetchSsmDocuments()
      .then((docs) => live && setDocuments(docs))
      .catch(() => live && setDocuments([]));
    return () => {
      live = false;
    };
  }, [business.ssm]);

  const docs = documents ?? [];
  const registration = docs.find((d) => d.kind === "registration");
  const supporting = docs.filter((d) => d.kind === "supporting");

  if (business.ssm) {
    return (
      <div className="mt-6 rounded-xl border border-dashed border-border bg-secondary/40 p-4 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">
          Registration number submitted — waiting on review.
        </span>{" "}
        An admin reads your documents and checks the business by hand, usually within a couple of
        business days. Nothing further needed from you.
        {/* Shown back verbatim so a member who mistyped can SEE that they did.
            The alternative — a bare "submitted" — leaves the commonest failure
            invisible until an admin turns it down days later. */}
        <p className="mt-3 font-mono text-sm text-foreground">{business.ssm}</p>
        {docs.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {docs.map((doc) => (
              <DocumentRow key={doc.id} doc={doc} />
            ))}
          </ul>
        )}
      </div>
    );
  }

  async function upload(kind, files) {
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`${file.name} is over 10 MB`, { description: "Try a smaller scan or a photo instead." });
        continue;
      }
      setUploading(file.name);
      try {
        const doc = await uploadSsmDocument(kind, file);
        setDocuments((prev) => [...(prev ?? []), doc]);
      } catch (err) {
        toast.error(err.message);
        break;
      } finally {
        setUploading(null);
      }
    }
  }

  async function remove(doc) {
    try {
      await deleteSsmDocument(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await submitSsm(value.trim());
      // The submitted number lives on the session business, so the panel only
      // flips to its pending state once the session is re-read.
      await refreshAccount();
      toast.success("Sent for review", {
        description: "An admin will check your documents and let you know.",
      });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  const busy = Boolean(uploading) || saving;
  const ready = value.trim().length >= 4 && Boolean(registration) && !busy;

  return (
    <form onSubmit={handleSubmit} className="mt-6 rounded-xl border border-accent bg-card p-5">
      <p className="text-sm font-medium text-foreground">Get ABRI Verified</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Send your registration number and your SSM document. Our team reviews them and does its own
        research on the business to confirm it&rsquo;s real — which is why no plan can buy this badge.
      </p>

      <ol className="mt-5 space-y-5">
        <li>
          <p className="text-sm font-medium text-foreground">1. SSM registration number</p>
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="202301234567 (1234567-A)"
            aria-label="SSM registration number"
            className="mt-2 max-w-xs font-mono"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Copy it exactly as it appears on your SSM documents — both formats are fine.
          </p>
        </li>

        <li>
          <p className="text-sm font-medium text-foreground">2. Registration document</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Borang A (enterprise or partnership), Section 17 certificate or Form 9 (Sdn Bhd), or
            your SSM business profile. A PDF or a clear photo, up to 10 MB.
          </p>
          <div className="mt-2">
            {registration ? (
              <ul>
                <DocumentRow doc={registration} onRemove={remove} />
              </ul>
            ) : (
              <PickFiles
                label="Upload document"
                disabled={busy || documents === null}
                onPick={(files) => upload("registration", files.slice(0, 1))}
              />
            )}
          </div>
        </li>

        <li>
          <p className="text-sm font-medium text-foreground">
            3. Supporting documents <span className="font-normal text-muted-foreground">(optional)</span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Anything else that helps: a list of directors, your letterhead, a bill in the business
            name, a photo of your premises. Up to {MAX_SUPPORTING}.
          </p>
          {supporting.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {supporting.map((doc) => (
                <DocumentRow key={doc.id} doc={doc} onRemove={remove} />
              ))}
            </ul>
          )}
          {supporting.length < MAX_SUPPORTING && (
            <div className="mt-2">
              <PickFiles
                label="Add files"
                multiple
                disabled={busy || documents === null}
                onPick={(files) => upload("supporting", files.slice(0, MAX_SUPPORTING - supporting.length))}
              />
            </div>
          )}
        </li>
      </ol>

      {uploading && (
        <p className="mt-4 text-xs text-muted-foreground" aria-live="polite">
          Uploading {uploading}…
        </p>
      )}

      <div className="mt-5 border-t border-border pt-4">
        <Button type="submit" disabled={!ready}>
          {saving ? "Sending…" : "Submit for review"}
        </Button>
        {/* Says the quiet part out loud: nothing is published by submitting,
            and the badge is not granted by submitting. */}
        <p className="mt-3 text-xs text-muted-foreground">
          Only ABRI admins see your documents. Submitting does not change your badge; an admin has
          to check it first.
        </p>
      </div>
    </form>
  );
}

function Verify() {
  const { account, business } = useAuth();
  const VERIFICATION_LEVEL_DATA = buildVerificationLevelData(account, business);
  // -1 for an L0 business, which has no owner by definition and so should
  // never reach this page. Handled rather than assumed: findIndex returning
  // -1 makes every rung "locked", which is a truthful rail, not a crash.
  const currentIndex = VERIFICATION_LEVEL_DATA.findIndex(
    (t) => t.verificationLevel === business.verificationLevel,
  );

  return (
    <PageFrame
      title="Verification"
      description="How ABRI has checked your business, and what's next. Verification can't be bought."
    >
      <div className="rounded-3xl border border-border bg-card p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Current level</div>
            <div className="mt-2">
              {/* Tappable, on the page that explains it. Redundant here and
                  deliberately so: this is where a member LEARNS the badge is
                  a thing you can press, which is what makes them try it on a
                  stranger's profile, where the answer isn't on the page. */}
              <ExplainBadge axis="verification" business={business}>
                <VerificationBadge verificationLevel={business.verificationLevel} size="profile" />
              </ExplainBadge>
            </div>
          </div>
        </div>

        <div className="mt-8">
          <LevelRail levels={VERIFICATION_LEVEL_DATA} currentIndex={currentIndex} />
        </div>

        {business.verificationLevel === CLAIMED && <SsmSubmission business={business} />}
      </div>

      <div className="mt-10 space-y-4">
        {VERIFICATION_LEVEL_DATA.map((t, idx) => {
          const status = statusFor(idx, currentIndex);
          const isNext = idx === currentIndex + 1;

          return (
            <div
              key={t.verificationLevel}
              className={cn(
                "rounded-2xl border p-6 transition-colors",
                status === "done" && "border-border bg-card",
                status === "current" && "border-foreground bg-card shadow-sm",
                status === "locked" && !isNext && "border-border bg-card/50 opacity-70",
                isNext && "border-accent bg-card",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div
                    className={cn(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-semibold",
                      STATUS_MARK_CLASS[status],
                    )}
                  >
                    {status === "done" ? (
                      <Check className="h-5 w-5" />
                    ) : status === "locked" ? (
                      <Lock className="h-5 w-5" />
                    ) : (
                      <ShieldCheck className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-semibold tracking-tight text-foreground">
                        {verificationLevelLabel[t.verificationLevel]}
                      </span>
                    </div>
                    <p className="mt-1 max-w-xl text-sm text-muted-foreground">{t.blurb}</p>
                  </div>
                </div>
                {status === "current" && <AppVerificationBadge verificationLevel={t.verificationLevel} />}
              </div>

              <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                {t.steps.map((s) => (
                  <li key={s.id} className="flex items-center gap-2.5 text-sm">
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                        s.done ? "border-foreground bg-foreground text-background" : "border-border bg-transparent",
                      )}
                    >
                      {s.done && <Check className="h-3 w-3" />}
                    </span>
                    <span className={s.done ? "text-muted-foreground line-through" : "text-foreground"}>
                      {s.label}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 border-t border-border pt-4 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Unlocks:</span> {t.unlocks}
              </div>
            </div>
          );
        })}
      </div>
    </PageFrame>
  );
}

export { Verify };
