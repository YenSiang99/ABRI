import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BadgeCheck, CalendarDays, ChevronRight, Clock, EyeOff, Flag, ImagePlus, MapPin, Repeat, X } from "lucide-react";

import { AddPastWork } from "@/components/business/AddPastWork";
import { BusinessAvatar } from "@/components/business/BusinessAvatar";
import { BusinessLogo } from "@/components/business/BusinessLogo";
import { ChoiceList } from "@/components/app/ChoiceList";
import { FeedbackTags } from "@/components/app/FeedbackTags";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { API_URL } from "@/lib/api/client";
import { disputeFeedback, hideFeedback, showFeedback } from "@/lib/api/feedback";
import {
  PHOTOS_MAX,
  addWorkPhoto,
  fetchPastWork,
  hidePastWork,
  removeWorkPhoto,
  showPastWork,
  withdrawPortfolioEntry,
} from "@/lib/api/portfolio";
import { DISPUTE_REASONS, TAG_LABEL, monthYear } from "@/lib/feedback";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { FeedbackDialog } from "@/pages/app/opportunities/FeedbackDialog";
import { ENGAGEMENT_LABEL, placeLine } from "@/pages/app/opportunities/format";

// PAST WORK, the one place a profile shows jobs and what was said about them.
// Reads like LinkedIn's experience list: logo, job, who it was with, when.
// What the business that hired said shows in the row. The full details,
// photos and the owner's buttons are in a dialog.

const FIRST = 5;
const muted = "text-grey-500 dark:text-muted-foreground";
const strong = "text-ink dark:text-foreground";

function Logo({ business }) {
  return business.logoUrl ? (
    <BusinessLogo business={business} className="h-12 w-12 shrink-0 rounded-lg border border-grey-200 dark:border-border">
      <BusinessAvatar name={business.name} />
    </BusinessLogo>
  ) : (
    <BusinessAvatar name={business.name} />
  );
}

function Proof({ job, long = false }) {
  if (job.pending) {
    return (
      <span className="inline-flex items-center gap-1">
        <Clock className="h-3.5 w-3.5" /> Waiting for them to confirm
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
      {job.onAbri ? "Done on ABRI" : long ? `Confirmed by ${job.other.name}` : "Confirmed"}
    </span>
  );
}

function WorkRow({ job, onOpen }) {
  const said = job.received?.status === "published" && !job.received.hidden ? job.received : null;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group -mx-3 flex w-[calc(100%+1.5rem)] items-start gap-4 rounded-xl px-3 py-4 text-left hover:bg-grey-100 dark:hover:bg-secondary"
      >
        <Logo business={job.other} />
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[15px] font-semibold", strong)}>{job.title}</span>
          <span className={cn("block text-sm", strong)}>{[job.other.name, job.service].filter(Boolean).join(" · ")}</span>
          <span className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 text-sm", muted)}>
            {monthYear(job.occurredOn)}
            <Proof job={job} />
            {job.hidden && (
              <span className="inline-flex items-center gap-1">
                <EyeOff className="h-3.5 w-3.5" /> Only you see this
              </span>
            )}
          </span>
          {job.note && <span className={cn("mt-1.5 line-clamp-2 text-sm", strong)}>{job.note}</span>}
          {said && (
            <span className="mt-3 block border-l-2 border-yellow pl-3">
              <span className={cn("block text-sm", strong)}>&ldquo;{said.comment}&rdquo;</span>
              <span className={cn("block text-xs", muted)}>{job.other.name}</span>
              <FeedbackTags tags={said.tags} className="mt-1.5" />
            </span>
          )}
        </span>
        <ChevronRight className={cn("mt-3.5 h-4 w-4 shrink-0", muted)} />
      </button>
    </li>
  );
}

// Where, how long, when and must-haves, from the opportunity.
function JobFacts({ facts }) {
  const rows = [
    [MapPin, "Where", (facts.location || facts.workMode) && placeLine(facts)],
    [Repeat, "How long", ENGAGEMENT_LABEL[facts.engagement]],
    [CalendarDays, "When", facts.timing],
    [BadgeCheck, "Must have", facts.requirements],
  ].filter(([, , value]) => value);
  if (!rows.length) return null;
  return (
    <dl className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-2">
      {rows.map(([Icon, label, value]) => (
        <div key={label} className="flex items-start gap-2.5">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-sm text-foreground">{value}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

const STATE = {
  held: "ABRI is checking it before it shows",
  disputed: "Off your profile while ABRI checks it",
  removed: "Taken down by ABRI",
};

function Said({ by, feedback: f, note, children }) {
  return (
    <div className="rounded-xl border border-border px-4 py-3">
      <div className="text-sm font-medium text-foreground">{by}</div>
      {note && <div className="text-xs text-muted-foreground">{note}</div>}
      <p className="mt-1.5 text-sm text-foreground">{f.comment}</p>
      <FeedbackTags tags={f.tags} className="mt-2" />
      {children}
    </div>
  );
}

const quiet = "inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground disabled:opacity-50";

function DisputeDialog({ feedback, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!reason) return toast.error("Pick a reason.");
    setBusy(true);
    try {
      await disputeFeedback(feedback.id, { reason, note });
      toast.success("Sent to ABRI");
      onClose();
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Dispute this feedback?</DialogTitle>
          <DialogDescription>It comes off your profile while ABRI looks at it, then we tell you what we decided.</DialogDescription>
        </DialogHeader>
        <ChoiceList label="Reason" options={DISPUTE_REASONS} value={reason} onChange={setReason} />
        <Textarea
          aria-label="Anything ABRI should know"
          rows={2}
          maxLength={500}
          placeholder="Anything ABRI should know? (optional, only we see it)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={send}>
            {busy ? "Sending…" : "Dispute"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WorkDialog({ job, business, owner, onClose, onChanged }) {
  const { pathname } = useLocation();
  const [busy, setBusy] = useState(false);
  const [disputing, setDisputing] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const { other, received, given } = job;
  const profile = other.id ? `${pathname.startsWith("/app") ? "/app" : ""}/business/${encodeURIComponent(other.id)}` : null;

  async function act(fn, done, { close = false } = {}) {
    setBusy(true);
    try {
      await fn();
      if (done) toast.success(done);
      if (close) onClose();
      await onChanged();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto p-6 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-8 text-lg leading-snug">{job.title}</DialogTitle>
          <DialogDescription render={<div />}>
            <div className="text-sm text-foreground">
              {profile ? (
                <Link to={profile} className="font-medium hover:underline">
                  {other.name}
                </Link>
              ) : (
                <span className="font-medium">{other.name}</span>
              )}
              {job.service && ` · ${job.service}`}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              {monthYear(job.occurredOn)}
              <Proof job={job} long />
            </div>
          </DialogDescription>
        </DialogHeader>

        {job.invitedEmail && (
          <p className="text-sm text-muted-foreground">We asked {job.invitedEmail}. They need to join ABRI to confirm.</p>
        )}
        {job.note && <p className="text-sm whitespace-pre-line text-foreground">{job.note}</p>}
        {job.facts && <JobFacts facts={job.facts} />}

        {(job.photos.length > 0 || owner) && (
          <div className="grid grid-cols-2 gap-2 empty:hidden">
            {job.photos.map((p) => (
              <div key={p.id} className="relative">
                <a href={`${API_URL}${p.url}`} target="_blank" rel="noreferrer" aria-label="Open photo">
                  <img
                    src={`${API_URL}${p.url}`}
                    alt=""
                    loading="lazy"
                    className="aspect-[4/3] w-full rounded-lg border border-border object-cover"
                  />
                </a>
                {owner && (
                  <button
                    type="button"
                    aria-label="Remove photo"
                    disabled={busy}
                    onClick={() => act(() => removeWorkPhoto(p.id), "Photo removed")}
                    className="absolute top-1.5 right-1.5 rounded-full bg-background/90 p-1 text-foreground shadow-sm"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            {owner && job.photos.length < PHOTOS_MAX && (
              <label
                className={cn(
                  "flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-secondary",
                  job.photos.length ? "aspect-[4/3]" : "col-span-2 h-11",
                )}
              >
                <ImagePlus className="h-4 w-4" /> {busy ? "Saving…" : "Add a photo"}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) act(() => addWorkPhoto(job.id, file), "Photo added");
                  }}
                />
              </label>
            )}
          </div>
        )}

        {(received || given || job.canLeaveFeedback) && (
          <section className="space-y-3 border-t border-border pt-4">
            <h3 className="text-sm font-semibold text-foreground">Feedback</h3>
            {received && (
              <Said
                by={`${other.name} said`}
                feedback={received}
                note={STATE[received.status] ?? (received.hidden ? "Only you see this" : null)}
              >
                {owner && received.status === "published" && (
                  <div className="mt-3 flex gap-4">
                    <button
                      type="button"
                      disabled={busy}
                      className={quiet}
                      onClick={() =>
                        received.hidden
                          ? act(() => showFeedback(received.id), "Back on your profile")
                          : act(() => hideFeedback(received.id), "Hidden from your profile")
                      }
                    >
                      <EyeOff className="h-3.5 w-3.5" /> {received.hidden ? "Show on profile" : "Hide"}
                    </button>
                    {received.canDispute && (
                      <button type="button" disabled={busy} className={quiet} onClick={() => setDisputing(received)}>
                        <Flag className="h-3.5 w-3.5" /> Dispute
                      </button>
                    )}
                  </div>
                )}
              </Said>
            )}
            {given && (
              <Said
                by={owner ? "You said" : `${business.name} said`}
                feedback={given}
                note={given.status === "disputed" ? "ABRI is checking it" : (STATE[given.status] ?? null)}
              />
            )}
            {job.canLeaveFeedback && (
              <Button onClick={() => setLeaving(true)}>
                Leave feedback for {other.name}
              </Button>
            )}
          </section>
        )}

        {owner && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            {job.pending ? (
              <button
                type="button"
                disabled={busy}
                className={quiet}
                onClick={() => act(() => withdrawPortfolioEntry(job.id), "Removed", { close: true })}
              >
                <X className="h-3.5 w-3.5" /> Cancel this request
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                className={quiet}
                onClick={() =>
                  job.hidden
                    ? act(() => showPastWork(job.id), "Back on your profile")
                    : act(() => hidePastWork(job.id), "Hidden from your profile")
                }
              >
                <EyeOff className="h-3.5 w-3.5" /> {job.hidden ? "Show this job on my profile" : "Hide this job from my profile"}
              </button>
            )}
            {job.opportunityId && (
              <Link to={`/app/opportunities/${job.opportunityId}`} className={quiet}>
                See the opportunity
              </Link>
            )}
          </div>
        )}

        {/* Inside this dialog's content, so a click in them isn't a click outside it. */}
        {disputing && <DisputeDialog feedback={disputing} onClose={() => setDisputing(null)} onDone={onChanged} />}
        {leaving && (
          <FeedbackDialog
            open
            onOpenChange={setLeaving}
            entryId={job.id}
            opportunityId={job.opportunityId}
            partner={other}
            onSaved={onChanged}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

// `owner`: the member's own page, with what visitors don't see and the
// buttons to change it. `onChanged` runs after each change.
function PastWork({ business, owner = false, onChanged }) {
  const [data, setData] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [all, setAll] = useState(false);

  const load = useCallback(
    () => fetchPastWork(business.id).then(setData, () => setData((now) => now ?? { topTags: [], work: [], failed: true })),
    [business.id],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!data) return null;
  const changed = async () => {
    await load();
    onChanged?.();
  };
  // The public profile, opened by its own business, shows what visitors get.
  const work = owner ? data.work : data.work.filter((j) => !j.pending && !j.hidden);
  const shown = all ? work : work.slice(0, FIRST);
  const open = work.find((j) => j.id === openId);

  return (
    <>
      {owner && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Past work</h2>
          <AddPastWork business={business} onAdded={changed} />
        </div>
      )}
      {data.topTags.length > 0 && (
        <p className={cn("mb-2 text-sm", muted)}>
          Most praised for{" "}
          <span className={cn("font-semibold", strong)}>{data.topTags.map((t) => TAG_LABEL[t.tag] ?? t.tag).join(", ")}</span>
        </p>
      )}
      {work.length === 0 ? (
        <p className={cn("text-sm", muted)}>
          {data.failed ? "Couldn't load past work. Refresh to try again." : owner ? "Add a job you did with another business." : "No past work yet."}
        </p>
      ) : (
        <ul className="divide-y divide-grey-200 dark:divide-border">
          {shown.map((job) => (
            <WorkRow key={job.id} job={job} onOpen={() => setOpenId(job.id)} />
          ))}
        </ul>
      )}
      {work.length > FIRST && !all && (
        <Button variant="outline" className="mt-3" onClick={() => setAll(true)}>
          Show all {work.length}
        </Button>
      )}
      {open && (
        <WorkDialog key={open.id} job={open} business={business} owner={owner} onClose={() => setOpenId(null)} onChanged={changed} />
      )}
    </>
  );
}

export { PastWork };
