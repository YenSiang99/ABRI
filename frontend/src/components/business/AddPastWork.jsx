import { useEffect, useState } from "react";
import { ImagePlus, Mail, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fetchBusinesses } from "@/lib/api/businesses";
import { PHOTOS_MAX, addWorkPhoto, proposePastWork } from "@/lib/api/portfolio";
import { fetchServiceCatalogue } from "@/lib/api/serviceCatalogue";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { UNCLAIMED } from "@/lib/verificationLevels";
import { SELECT_CLASS } from "@/pages/app/opportunities/format";

const thisMonth = () => new Date().toISOString().slice(0, 7);

function Field({ label, optional, children }) {
  return (
    <div>
      <div className="mb-1.5 text-sm font-medium text-foreground">
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </div>
      {children}
    </div>
  );
}

// Who the job was with: a business on ABRI, or a name and an email.
// value: { id, name, category, needsEmail } | null
function WhoField({ ownId, value, onChange }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState({ query: "", rows: [] });
  const typed = query.trim();

  useEffect(() => {
    if (typed.length < 2) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      fetchBusinesses({ search: typed, limit: 6 })
        .then((rows) => live && setFound({ query: typed, rows: rows.filter((b) => b.id !== ownId).slice(0, 5) }))
        .catch(() => live && setFound({ query: typed, rows: [] }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [typed, ownId]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
        <span className="min-w-0 truncate text-sm font-medium text-foreground">{value.name}</span>
        <Button size="xs" variant="ghost" onClick={() => onChange(null)}>
          Change
        </Button>
      </div>
    );
  }
  const option = "flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-secondary";
  return (
    <>
      <Input aria-label="Who it was with" placeholder="Business name" value={query} onChange={(e) => setQuery(e.target.value)} />
      {typed.length >= 2 && found.query === typed && (
        <ul className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border">
          {found.rows.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className={option}
                onClick={() => onChange({ id: b.id, name: b.name, category: b.category, needsEmail: b.verificationLevel === UNCLAIMED })}
              >
                <span className="min-w-0 truncate">
                  <span className="font-medium text-foreground">{b.name}</span>
                  <span className="text-muted-foreground"> · {b.location}</span>
                </span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" className={option} onClick={() => onChange({ id: null, name: typed, needsEmail: true })}>
              <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate">
                Not listed? Invite <span className="font-medium text-foreground">{typed}</span>
              </span>
            </button>
          </li>
        </ul>
      )}
    </>
  );
}

function AddForm({ business, onClose, onAdded }) {
  const [title, setTitle] = useState("");
  const [who, setWho] = useState(null);
  const [email, setEmail] = useState("");
  const [weDidIt, setWeDidIt] = useState(true);
  const [month, setMonth] = useState(thisMonth);
  const [note, setNote] = useState("");
  const [service, setService] = useState("");
  const [photos, setPhotos] = useState([]);
  const [catalogue, setCatalogue] = useState({ category: null, services: [] });
  const [saving, setSaving] = useState(false);

  // The services of whoever did the work. None to offer for a business ABRI
  // has never heard of.
  const category = weDidIt ? business.category : who?.category;
  useEffect(() => {
    if (!category) return undefined;
    let live = true;
    fetchServiceCatalogue(category)
      .then((d) => live && setCatalogue({ category, services: d.services ?? [] }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [category]);
  const services = category && catalogue.category === category ? catalogue.services : [];

  function addPhotos(files) {
    const room = PHOTOS_MAX - photos.length;
    if (files.length > room) toast.error(`Up to ${PHOTOS_MAX} photos.`);
    setPhotos((now) => [...now, ...files.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  }

  async function save() {
    if (!title.trim()) return toast.error("Say what the job was.");
    if (!who) return toast.error("Pick who it was with.");
    if (who.needsEmail && !email.trim()) return toast.error("Add their email, so we can ask them to confirm.");
    if (!month) return toast.error("Pick the month.");
    setSaving(true);
    let entry;
    try {
      entry = await proposePastWork({
        title: title.trim(),
        ...(who.id ? { businessId: who.id } : { inviteName: who.name }),
        ...(who.needsEmail ? { inviteEmail: email.trim() } : {}),
        // Left out means "they did it".
        ...(weDidIt ? { serviceProvidedById: business.id } : who.id ? { serviceProvidedById: who.id } : {}),
        service: services.includes(service) ? service : undefined,
        note: note.trim() || undefined,
        occurredOn: `${month}-01T00:00:00.000Z`,
      });
    } catch (err) {
      toast.error(err.message);
      setSaving(false);
      return;
    }
    // The job is saved by now, so a photo that fails is only worth a mention.
    try {
      for (const p of photos) await addWorkPhoto(entry.id, p.file);
    } catch (err) {
      toast.error(`The job is saved, but a photo wasn't: ${err.message}`);
    }
    toast.success(who.needsEmail ? `Invitation sent to ${email.trim()}` : `Sent to ${who.name} to confirm`);
    onClose();
    onAdded();
  }

  return (
    <>
      <div className="space-y-5">
        <Field label="What was the job?">
          <Input aria-label="What was the job?" maxLength={80} placeholder="Office renovation" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Who was it with?">
          <WhoField ownId={business.id} value={who} onChange={setWho} />
          {who?.needsEmail && (
            <div className="mt-2">
              <Input
                type="email"
                aria-label="Their email"
                placeholder="Their email"
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <p className="mt-1.5 text-xs text-muted-foreground">They aren&rsquo;t on ABRI yet. We&rsquo;ll email them an invitation to confirm.</p>
            </div>
          )}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Who did the work?">
            <div role="radiogroup" aria-label="Who did the work?" className="grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
              {[
                [true, "We did"],
                [false, "They did"],
              ].map(([v, text]) => (
                <button
                  key={text}
                  type="button"
                  role="radio"
                  aria-checked={weDidIt === v}
                  onClick={() => setWeDidIt(v)}
                  className={cn("h-8 rounded-md text-sm font-medium", weDidIt === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
                >
                  {text}
                </button>
              ))}
            </div>
          </Field>
          <Field label="When?">
            <Input type="month" aria-label="When?" value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value)} />
          </Field>
        </div>
        {services.length > 0 && (
          <Field label="Service" optional>
            <select aria-label="Service" className={cn(SELECT_CLASS, "w-full")} value={services.includes(service) ? service : ""} onChange={(e) => setService(e.target.value)}>
              <option value="">Choose one</option>
              {services.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Details" optional>
          <Textarea aria-label="Details" rows={3} maxLength={500} placeholder="A line or two about the work" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Field label="Photos" optional>
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <div key={p.url} className="relative">
                <img src={p.url} alt="" className="h-16 w-20 rounded-lg border border-border object-cover" />
                <button
                  type="button"
                  aria-label="Remove photo"
                  onClick={() => setPhotos((now) => now.filter((x) => x !== p))}
                  className="absolute -top-1.5 -right-1.5 rounded-full border border-border bg-background p-0.5 text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            {photos.length < PHOTOS_MAX && (
              <label className="flex h-16 w-20 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-secondary">
                <ImagePlus className="h-5 w-5" />
                <span className="sr-only">Add photos</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    addPhotos([...e.target.files]);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
        </Field>
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving}>
          {saving ? "Sending…" : who?.needsEmail ? "Send invitation" : "Send to confirm"}
        </Button>
      </DialogFooter>
    </>
  );
}

function AddPastWork({ business, onAdded }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> Add past work
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto p-6 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-lg">Add past work</DialogTitle>
          </DialogHeader>
          <AddForm business={business} onClose={() => setOpen(false)} onAdded={onAdded} />
        </DialogContent>
      </Dialog>
    </>
  );
}

export { AddPastWork };
