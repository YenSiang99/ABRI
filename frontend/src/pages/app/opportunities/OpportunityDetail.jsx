import { parseDetail } from "./postFormat";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, BadgeCheck, CalendarDays, Check, FileText, Lock, MapPin, Paperclip, Repeat, X, XCircle } from "lucide-react";
import { MoreMenu } from "@/components/ui/more-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AppVerificationBadge } from "@/components/badge/AppVerificationBadge";
import { VerificationBadge } from "@/components/badge/VerificationBadge";
import { ProjectTimeline } from "@/components/app/ProjectTimeline";
import {
  closeOpportunity,
  completeProject,
  fetchMyProof,
  fetchOpportunity,
  pickPartners,
  removeReplyAttachment,
  replyAttachmentUrl,
  uploadReplyAttachment,
  postProjectUpdate,
  replyToOpportunity,
  withdrawReply,
} from "@/lib/api/opportunities";
import { toast } from "@/lib/toast";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { StatusPill } from "./shared";
import { ENGAGEMENT_LABEL, placeLine, timeAgo } from "./format";

// One heading-and-body part of a post. The headings match the post form's.
function PostSection({ title, children }) {
  return (
    <section>
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      <div className="mt-1.5 text-[15px] leading-relaxed text-foreground">{children}</div>
    </section>
  );
}

function Fact({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-sm text-foreground">{children}</div>
      </div>
    </div>
  );
}

// The post, in the order the form asks for it: who they are, what they're
// working on, what they need, the details, and the pay. Posts written before
// the guided form show their text as written, with the facts after it.
function PostBody({ opportunity: o }) {
  const post = parseDetail(o.detail);
  const where = placeLine(o);
  const hasDetails = where || o.engagement || o.timing || o.requirements;

  return (
    <div className="mt-6 space-y-6">
      {post ? (
        <>
          {post.about && (
            <PostSection title="Who we are">
              <p className="whitespace-pre-line">{post.about}</p>
            </PostSection>
          )}
          {post.project && (
            <PostSection title="What we're working on">
              <p className="whitespace-pre-line">{post.project}</p>
            </PostSection>
          )}
          <PostSection title="What we need">
            <p className="whitespace-pre-line">{post.need}</p>
          </PostSection>
        </>
      ) : (
        <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground">{o.detail}</p>
      )}

      {hasDetails && (
        <PostSection title="Details">
          <div className="mt-1 grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-2">
            {where && (
              <Fact icon={MapPin} label="Where">
                {where}
              </Fact>
            )}
            {o.engagement && (
              <Fact icon={Repeat} label="How long">
                {ENGAGEMENT_LABEL[o.engagement]}
              </Fact>
            )}
            {o.timing && (
              <Fact icon={CalendarDays} label="When">
                {o.timing}
              </Fact>
            )}
            {o.requirements && (
              <Fact icon={BadgeCheck} label="Must have">
                {o.requirements}
              </Fact>
            )}
          </div>
        </PostSection>
      )}

      {o.budget && (
        <PostSection title="Budget">
          <p className="text-lg font-semibold">{o.budget}</p>
        </PostSection>
      )}
    </div>
  );
}

function Section({ id, title, description, children, className }) {
  return (
    <section id={id} className={cn("scroll-mt-28 rounded-2xl border border-border bg-card p-5 sm:p-6 lg:scroll-mt-4", className)}>
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function BusinessLine({ business, suffix }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-foreground text-sm font-semibold text-background">
        {business.name.charAt(0)}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <Link
            to={`/app/business/${business.id}`}
            className="truncate text-sm font-semibold text-foreground hover:underline"
          >
            {business.name}
          </Link>
          {/* The full chip on wider screens; on a phone it would squeeze the name. */}
          <span className="hidden sm:inline-flex">
            <AppVerificationBadge verificationLevel={business.verificationLevel} />
          </span>
          <VerificationBadge verificationLevel={business.verificationLevel} size="inline" markOnly className="sm:hidden" />
        </div>
        <div className="truncate text-xs text-muted-foreground">
          {[business.category, business.location, suffix].filter(Boolean).join(" · ")}
        </div>
      </div>
    </div>
  );
}

// Run a write, replace the page's state with what it returns, toast the result.
function useAction(setOpportunity) {
  const [busy, setBusy] = useState(null);
  async function run(key, fn, success) {
    setBusy(key);
    try {
      const next = await fn();
      setOpportunity(next);
      if (success) toast.success(success);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(null);
    }
  }
  return [busy, run];
}

// ── The pitch ───────────────────────────────────────────────────────────────
// A reply is a short message plus what a buyer compares: the price, when they
// could start, and proof of work. Proof is either past jobs from the replier's
// ABRI portfolio (confirmed by the other business, so it can't be made up) or
// files: a credentials deck, a quotation, certificates.

const MAX_PROOF = 3;
const MAX_FILES = 3;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.heic,application/pdf,image/jpeg,image/png,image/heic";

const monthYear = (d) => new Date(d).toLocaleDateString(undefined, { month: "short", year: "numeric" });
const fileSize = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function PitchFacts({ reply }) {
  if (!reply.price && !reply.canStart) return null;
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {reply.price && (
        <span>
          <span className="text-muted-foreground">Price </span>
          <span className="font-semibold text-foreground">{reply.price}</span>
        </span>
      )}
      {reply.canStart && (
        <span>
          <span className="text-muted-foreground">Can start </span>
          <span className="font-medium text-foreground">{reply.canStart}</span>
        </span>
      )}
    </div>
  );
}

// A past job: what was done, for whom, when, and that they confirmed it.
function ProofRow({ entry }) {
  return (
    <div className="flex items-start gap-2.5">
      <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
      <div className="min-w-0 text-sm">
        <div className="font-medium text-foreground">{entry.service || "Work together"}</div>
        <div className="text-xs text-muted-foreground">
          For{" "}
          <Link to={`/app/business/${entry.client.id}`} className="hover:underline">
            {entry.client.name}
          </Link>{" "}
          · {monthYear(entry.occurredOn)} · confirmed by them on ABRI
        </div>
      </div>
    </div>
  );
}

function FileRow({ opportunityId, file, onRemove, removing }) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2">
      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
      <a
        href={replyAttachmentUrl(opportunityId, file.id)}
        target="_blank"
        rel="noreferrer"
        className="min-w-0 flex-1 truncate text-sm text-foreground hover:underline"
      >
        {file.filename}
      </a>
      <span className="shrink-0 text-xs text-muted-foreground">{fileSize(file.size)}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${file.filename}`}
          disabled={removing}
          onClick={onRemove}
          className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

// Everything a reply carries beyond the message, for whoever may see it.
function PitchProof({ opportunityId, reply, onRemoveFile, busy }) {
  if (!reply.portfolio?.length && !reply.attachments?.length) return null;
  return (
    <div className="space-y-3">
      {reply.portfolio?.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground">Past work on ABRI</div>
          {reply.portfolio.map((e) => (
            <ProofRow key={e.id} entry={e} />
          ))}
        </div>
      )}
      {reply.attachments?.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-muted-foreground">Files</div>
          {reply.attachments.map((f) => (
            <FileRow
              key={f.id}
              opportunityId={opportunityId}
              file={f}
              removing={busy === `remove-${f.id}`}
              onRemove={onRemoveFile && (() => onRemoveFile(f))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ReplyBox({ opportunity, busy, run }) {
  const { business } = useAuth();
  const [message, setMessage] = useState("");
  const [price, setPrice] = useState("");
  const [canStart, setCanStart] = useState("");
  const [proof, setProof] = useState([]); // chosen portfolio entry ids
  const [files, setFiles] = useState([]); // File objects, uploaded after the reply
  const [myProof, setMyProof] = useState(null);
  const mine = opportunity.myReply;
  const fileInput = useRef(null);

  useEffect(() => {
    if (mine || !opportunity.canReply) return;
    let cancelled = false;
    fetchMyProof()
      .then((p) => !cancelled && setMyProof(p))
      .catch(() => !cancelled && setMyProof([]));
    return () => {
      cancelled = true;
    };
  }, [mine, opportunity.canReply]);

  function addFiles(list, current) {
    const room = MAX_FILES - current;
    const picked = [...list].slice(0, Math.max(room, 0));
    const tooBig = picked.filter((f) => f.size > MAX_FILE_BYTES);
    if (tooBig.length) toast.error(`${tooBig[0].name} is over 10 MB`);
    if (list.length > room) toast.error(`You can attach up to ${MAX_FILES} files`);
    return picked.filter((f) => f.size <= MAX_FILE_BYTES);
  }

  // Uploads one by one onto the sent reply. A file that fails is reported and
  // skipped; the reply itself stays sent.
  async function uploadAll(list) {
    let latest = null;
    for (const f of list) {
      try {
        latest = await uploadReplyAttachment(opportunity.id, f);
      } catch (err) {
        toast.error(err.message);
      }
    }
    return latest;
  }

  if (mine) {
    const editable = mine.status === "pending" && opportunity.status === "open";
    return (
      <Section
        id="reply"
        title="Your reply"
        description={
          mine.status === "picked"
            ? "You were picked. You're on the project."
            : "Sent. They'll pick who to work with from the replies."
        }
      >
        <div className="space-y-4">
          <PitchFacts reply={mine} />
          <p className="whitespace-pre-line rounded-xl bg-secondary px-4 py-3 text-sm text-foreground">{mine.message}</p>
          <PitchProof
            opportunityId={opportunity.id}
            reply={mine}
            busy={busy}
            onRemoveFile={
              editable &&
              ((f) => run(`remove-${f.id}`, () => removeReplyAttachment(opportunity.id, f.id), "File removed"))
            }
          />
        </div>
        {editable && (
          <div className="mt-4 flex flex-wrap gap-2">
            {mine.attachments.length < MAX_FILES && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept={ACCEPT}
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const picked = addFiles(e.target.files, mine.attachments.length);
                    e.target.value = "";
                    if (picked.length) run("upload", async () => (await uploadAll(picked)) ?? opportunity, "File added");
                  }}
                />
                <Button variant="outline" size="sm" disabled={busy === "upload"} onClick={() => fileInput.current?.click()}>
                  <Paperclip className="h-4 w-4" /> {busy === "upload" ? "Uploading…" : "Add a file"}
                </Button>
              </>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy === "withdraw"}
              onClick={() => run("withdraw", () => withdrawReply(opportunity.id), "Reply withdrawn")}
            >
              Withdraw reply
            </Button>
          </div>
        )}
      </Section>
    );
  }

  if (!opportunity.canReply) return null;

  const toggleProof = (id) =>
    setProof((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_PROOF ? p : [...p, id]));

  return (
    <Section
      id="reply"
      title="Can your business help?"
      description="Say what you'd provide. Only they see your reply."
    >
      <div className="space-y-5">
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={1000}
          rows={4}
          placeholder="What your business would provide, similar work you've done, anything you'd need from them…"
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">Your price (optional)</span>
            <Input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              maxLength={60}
              placeholder={opportunity.budget ? `Their budget: ${opportunity.budget}` : "e.g. RM 4,500, or quote after a visit"}
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">You can start (optional)</span>
            <Input
              value={canStart}
              onChange={(e) => setCanStart(e.target.value)}
              maxLength={60}
              placeholder="e.g. Next week"
            />
          </label>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground">
            Proof of work: past jobs on ABRI {myProof?.length > 0 && `(pick up to ${MAX_PROOF})`}
          </div>
          {myProof === null ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : myProof.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              None yet. Jobs that other businesses confirm on your{" "}
              <Link to="/app/profile" className="underline">
                profile
              </Link>{" "}
              can be attached here.
            </p>
          ) : (
            <div className="space-y-1.5">
              {myProof.map((e) => {
                const on = proof.includes(e.id);
                return (
                  <button
                    key={e.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggleProof(e.id)}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors",
                      on ? "border-foreground/40 bg-secondary" : "border-border hover:border-foreground/20",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                        on ? "border-foreground bg-foreground text-background" : "border-border",
                      )}
                    >
                      {on && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 text-sm">
                      <span className="block font-medium text-foreground">{e.service || "Work together"}</span>
                      <span className="block text-xs text-muted-foreground">
                        For {e.client.name} · {monthYear(e.occurredOn)} · confirmed
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground">
            Files (optional): credentials deck, quotation, certificates. PDF or image, up to {MAX_FILES}.
          </div>
          {files.map((f, i) => (
            <div key={`${f.name}-${i}`} className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{f.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{fileSize(f.size)}</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}
                className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {files.length < MAX_FILES && (
            <>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT}
                multiple
                className="hidden"
                onChange={(e) => {
                  const picked = addFiles(e.target.files, files.length);
                  e.target.value = "";
                  setFiles((fs) => [...fs, ...picked]);
                }}
              />
              <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                <Paperclip className="h-4 w-4" /> Attach a file
              </Button>
            </>
          )}
        </div>

        <Button
          disabled={busy === "reply" || !message.trim()}
          onClick={async () => {
            const ok = await run(
              "reply",
              async () => {
                const sent = await replyToOpportunity(opportunity.id, {
                  message,
                  price,
                  canStart,
                  portfolioEntryIds: proof,
                });
                return (await uploadAll(files)) ?? sent;
              },
              "Reply sent",
            );
            if (ok) {
              setMessage("");
              setFiles([]);
            }
          }}
        >
          {busy === "reply" ? "Sending…" : `Reply as ${business?.name ?? "your business"}`}
        </Button>
      </div>
    </Section>
  );
}

function RepliesForPoster({ opportunity, busy, run }) {
  const [selected, setSelected] = useState([]);
  const replies = opportunity.replies ?? [];
  const canPick = ["open", "in_progress"].includes(opportunity.status);
  const pending = replies.filter((r) => r.status === "pending");
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Section
      id="replies"
      title={`Replies (${replies.length})`}
      description={
        replies.length === 0
          ? "No replies yet. You'll get a notification when a business replies."
          : canPick && pending.length
            ? opportunity.project
              ? "Pick more partners to add them to the project."
              : "Pick the businesses you want to work with. Picking starts the project."
            : null
      }
    >
      {replies.length > 0 && (
        <ul className="space-y-3">
          {replies.map((r) => {
            const picked = r.status === "picked";
            const checked = selected.includes(r.id);
            return (
              <li
                key={r.id}
                className={cn(
                  "rounded-xl border p-4 transition-colors",
                  checked ? "border-foreground/40 bg-secondary" : "border-border",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <BusinessLine business={r.business} suffix={timeAgo(r.createdAt)} />
                  {picked ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
                      <Check className="h-3 w-3" /> On the project
                    </span>
                  ) : (
                    canPick && (
                      <Button size="sm" variant={checked ? "default" : "outline"} onClick={() => toggle(r.id)}>
                        {checked ? "Selected" : "Select"}
                      </Button>
                    )
                  )}
                </div>
                <div className="mt-3 space-y-3">
                  <PitchFacts reply={r} />
                  <p className="whitespace-pre-line text-sm text-muted-foreground">{r.message}</p>
                  <PitchProof opportunityId={opportunity.id} reply={r} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {selected.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            disabled={busy === "pick"}
            onClick={async () => {
              const ok = await run(
                "pick",
                () => pickPartners(opportunity.id, selected),
                opportunity.project ? "Added to the project" : "Project started",
              );
              if (ok) setSelected([]);
            }}
          >
            {busy === "pick"
              ? "Saving…"
              : opportunity.project
                ? `Add ${selected.length} to the project`
                : `Start project with ${selected.length} ${selected.length === 1 ? "partner" : "partners"}`}
          </Button>
          <Button variant="ghost" onClick={() => setSelected([])}>
            Clear
          </Button>
        </div>
      )}
    </Section>
  );
}

function ProjectSection({ opportunity, busy, run }) {
  const project = opportunity.project;
  const [body, setBody] = useState("");
  const [completing, setCompleting] = useState(false);
  const [note, setNote] = useState("");
  if (!project) return null;

  const active = project.status === "active";
  const statusLine = {
    active: `Started ${timeAgo(project.createdAt)}`,
    completed: `Completed ${timeAgo(project.completedAt)}`,
    cancelled: `Cancelled ${timeAgo(project.cancelledAt)}`,
  }[project.status];

  return (
    <Section id="project" title="Project" description={statusLine}>
      <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        On this project ({project.participants.length})
      </div>
      <ul className="mt-3 space-y-3">
        {project.participants.map((p) => (
          <li key={p.business.id}>
            <BusinessLine business={p.business} suffix={p.role === "owner" ? "Posted this" : "Partner"} />
          </li>
        ))}
      </ul>

      <div className="mt-6 text-xs font-medium uppercase tracking-wider text-muted-foreground">Progress</div>
      {project.isParticipant ? (
        <div className="mt-4 space-y-4">
          <ProjectTimeline updates={project.updates} />

          {active && (
            <div className="rounded-xl border border-border p-4">
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Post a progress update for everyone on the project…"
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  disabled={busy === "update" || !body.trim()}
                  onClick={async () => {
                    if (await run("update", () => postProjectUpdate(opportunity.id, body), "Update posted")) setBody("");
                  }}
                >
                  {busy === "update" ? "Posting…" : "Post update"}
                </Button>
                {opportunity.isPoster && !completing && (
                  <Button variant="outline" onClick={() => setCompleting(true)}>
                    <Check className="h-4 w-4" /> Mark complete
                  </Button>
                )}
              </div>
            </div>
          )}

          {active && opportunity.isPoster && completing && (
            <div className="rounded-xl border border-border p-4">
              <div className="text-sm font-medium text-foreground">Mark the project complete</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Everyone on the project is notified and the timeline closes.
              </p>
              <Textarea
                className="mt-3"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={2000}
                rows={2}
                placeholder="A closing note (optional)"
              />
              <div className="mt-3 flex gap-2">
                <Button
                  disabled={busy === "complete"}
                  onClick={() => run("complete", () => completeProject(opportunity.id, note), "Project completed")}
                >
                  {busy === "complete" ? "Saving…" : "Complete project"}
                </Button>
                <Button variant="ghost" onClick={() => setCompleting(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="h-3.5 w-3.5" /> Only the businesses on this project can see its progress.
        </p>
      )}
    </Section>
  );
}

// One opportunity, as the board's right-hand pane (and the whole screen on a
// phone). `onChanged` lets the board refresh its row after a reply or a pick.
// Phone only: the slim bar at the top of a post, with the way back. Back goes
// to the list you came from (same place, same filters) when you came from it,
// otherwise to the board.
function PhoneTopBar({ backTo, title }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div className="sticky top-14 z-[5] -mx-4 -mt-4 mb-4 flex h-12 items-center gap-1 border-b border-border bg-background/95 px-1 backdrop-blur sm:-mx-6 lg:hidden">
      <button
        type="button"
        aria-label="Back to opportunities"
        onClick={() => (location.state?.fromBoard ? navigate(-1) : navigate(backTo))}
        className="flex h-10 w-10 items-center justify-center rounded-full text-foreground hover:bg-secondary"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <span className="truncate text-sm font-medium text-foreground">{title}</span>
    </div>
  );
}

// Phone only: the post's main action pinned to the bottom, as LinkedIn pins
// "Apply". Tapping it scrolls to the section; it hides while that section is
// on screen, so it never sits on top of the form it points to.
function PhoneActionBar({ opportunity: o }) {
  const action = o.isPoster
    ? { target: "replies", label: `Replies (${o.replyCount ?? o.replies?.length ?? 0})` }
    : o.myReply
      ? {
          target: "reply",
          label: o.myReply.status === "picked" ? "You're on the project" : "Your reply · waiting",
          quiet: true,
        }
      : o.canReply
        ? { target: "reply", label: "Reply" }
        : o.project?.isParticipant
          ? { target: "project", label: "Project" }
          : null;

  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const el = action && document.getElementById(action.target);
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [action?.target]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!action) return null;
  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-border bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur transition-transform lg:hidden",
        hidden && "translate-y-full",
      )}
    >
      <div className="min-w-0 flex-1">
        {o.budget && (
          <>
            <div className="text-[11px] text-muted-foreground">Budget</div>
            <div className="truncate text-sm font-semibold text-foreground">{o.budget}</div>
          </>
        )}
      </div>
      <Button
        className="h-11 shrink-0 px-6"
        variant={action.quiet ? "outline" : "default"}
        onClick={() => {
          const el = document.getElementById(action.target);
          el?.scrollIntoView({ behavior: "smooth", block: "start" });
          el?.querySelector("textarea")?.focus({ preventScroll: true });
        }}
      >
        {action.label}
      </Button>
    </div>
  );
}

function OpportunityPane({ id, onChanged, backTo = "/app/opportunities" }) {
  // Keyed by id so switching posts reads as loading until the new one lands,
  // without resetting state inside the effect.
  const [loaded, setLoaded] = useState({ id: null, opportunity: null, error: null });
  const setOpportunity = (next) => {
    setLoaded({ id, opportunity: next, error: null });
    onChanged?.(next);
  };
  const [busy, run] = useAction(setOpportunity);
  const [confirmClose, setConfirmClose] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchOpportunity(id)
      .then((o) => !cancelled && setLoaded({ id, opportunity: o, error: null }))
      .catch((err) => !cancelled && setLoaded({ id, opportunity: null, error: err }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const opportunity = loaded.id === id ? loaded.opportunity : null;
  const error = loaded.id === id ? loaded.error : null;

  if (error) {
    return (
      <>
        <PhoneTopBar backTo={backTo} title="Opportunities" />
        <p className="text-sm text-muted-foreground">
          {error.status === 404 ? "This opportunity doesn't exist." : error.message}
        </p>
      </>
    );
  }
  if (!opportunity) {
    return (
      <>
        <PhoneTopBar backTo={backTo} title="Opportunities" />
        <p className="text-sm text-muted-foreground">Loading…</p>
      </>
    );
  }

  const o = opportunity;
  const live = ["open", "in_progress"].includes(o.status);
  const ownerCanClose = o.isPoster && live;

  return (
    <div className="pb-24 lg:pb-0">
      <PhoneTopBar backTo={backTo} title={o.postedBy.name} />
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={o.status} />
        {o.category && (
          <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">
            {o.category}
          </span>
        )}
        <span className="text-xs text-muted-foreground">Posted {timeAgo(o.createdAt)}</span>
        {/* Rare, final actions live behind "⋯", not on the page. */}
        {ownerCanClose && (
          <MoreMenu
            className="ml-auto"
            label="Options for this post"
            items={[
              {
                label: o.project ? "Cancel project" : "Close opportunity",
                icon: XCircle,
                destructive: true,
                onClick: () => setConfirmClose(true),
              },
            ]}
          />
        )}
      </div>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{o.title}</h1>
      <div className="mt-4">
        <BusinessLine business={o.postedBy} suffix={o.isPoster ? "You posted this" : null} />
      </div>
      <PostBody opportunity={o} />
      {!o.isPoster && (
        <p className="mt-4 text-sm text-muted-foreground">
          {o.replyCount} {o.replyCount === 1 ? "reply" : "replies"} so far
          {o.status === "in_progress" && " · the poster has picked partners and stopped taking replies"}
        </p>
      )}

      <div className="mt-8 space-y-6">
        {o.isPoster ? (
          <RepliesForPoster opportunity={o} busy={busy} run={run} />
        ) : (
          <ReplyBox opportunity={o} busy={busy} run={run} />
        )}
        <ProjectSection opportunity={o} busy={busy} run={run} />
      </div>

      <PhoneActionBar opportunity={o} />
      <Dialog open={confirmClose} onOpenChange={setConfirmClose}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{o.project ? "Cancel this project?" : "Close this opportunity?"}</DialogTitle>
            <DialogDescription>
              {o.project
                ? "The project ends and everyone on it is told. This can't be undone."
                : "It stops taking replies and leaves the open list. This can't be undone."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmClose(false)}>
              Keep it open
            </Button>
            <Button
              variant="destructive"
              disabled={busy === "close"}
              onClick={async () => {
                setConfirmClose(false);
                await run("close", () => closeOpportunity(o.id), o.project ? "Project cancelled" : "Opportunity closed");
              }}
            >
              {o.project ? "Cancel project" : "Close opportunity"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export { OpportunityPane };
