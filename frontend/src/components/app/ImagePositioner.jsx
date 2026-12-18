import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { clampFraming, cropToBlob, frameInImage, initialFraming, loadImage } from "@/lib/photo";
import { cn } from "@/lib/utils";

const MAX_ZOOM = 4;

// Where a picture is placed before it is saved: not everyone's photo has
// their face in the middle. Drag the picture to move it inside the frame;
// zoom with the slider, the mouse wheel or two fingers. Only the framed part
// is sent (lib/photo.js), so the card shows exactly what was framed here.
//
// `file`: the picked file, or null when closed. `aspect`: the frame's width
// / height. `round`: a circle drawn over a square frame, for the photo.
// `onSave(blob)` uploads; a thrown error is shown and the dialog stays open.
function ImagePositioner({ file, aspect = 1, round = false, outWidth, minWidth = 0, maxBytes, title, description, onCancel, onSave }) {
  // The opened picture and any error, each tagged with the file it belongs
  // to, so a newly picked file starts clean without resetting state here.
  const [opened, setOpened] = useState({ file: null, img: null });
  const [failed, setFailed] = useState({ file: null, message: null });
  const [framing, setFraming] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const image = opened.file === file ? opened.img : null;
  const error = failed.file === file ? failed.message : saveError;
  const [saving, setSaving] = useState(false);
  const frameRef = useRef(null);
  const pointers = useRef(new Map());
  const pinch = useRef(null);

  useEffect(() => {
    if (!file) return undefined;
    let url = null;
    let live = true;
    loadImage(file)
      .then(({ img, url: u }) => {
        url = u;
        if (!live) return URL.revokeObjectURL(u);
        setOpened({ file, img });
        setFraming(initialFraming(img.naturalWidth, img.naturalHeight, aspect));
        setSaveError(null);
      })
      .catch((err) => live && setFailed({ file, message: err.message }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, aspect]);

  const iw = image?.naturalWidth ?? 1;
  const ih = image?.naturalHeight ?? 1;
  const update = (next) => setFraming((f) => clampFraming({ ...f, ...next(f) }, iw, ih, aspect));
  const setZoom = (zoom) => update(() => ({ zoom: Math.min(MAX_ZOOM, Math.max(1, zoom)) }));

  function onPointerDown(e) {
    if (!image) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: framing.zoom };
    }
  }

  function onPointerMove(e) {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      setZoom((pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.dist);
      return;
    }
    // One screen pixel is this much of the picture, at the current zoom.
    const W = frameRef.current.clientWidth;
    const f = frameInImage(iw, ih, aspect, framing.zoom);
    const dx = (e.clientX - last.x) * (f.w / W);
    const dy = (e.clientY - last.y) * (f.w / W);
    update((cur) => ({ cx: cur.cx - dx / iw, cy: cur.cy - dy / ih }));
  }

  function onPointerUp(e) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  // React's onWheel is passive, so the page would scroll too.
  useEffect(() => {
    const el = frameRef.current;
    if (!el || !image) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      setFraming((f) => clampFraming({ ...f, zoom: Math.min(MAX_ZOOM, Math.max(1, f.zoom * Math.exp(-e.deltaY / 400))) }, iw, ih, aspect));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [image, iw, ih, aspect]);

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(await cropToBlob(image, framing, aspect, outWidth, minWidth, maxBytes));
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // The picture's size and place, as percentages of the frame.
  let imgStyle = null;
  if (image && framing) {
    const f = frameInImage(iw, ih, aspect, framing.zoom);
    const w = (iw / f.w) * 100;
    const h = (ih / f.h) * 100;
    imgStyle = { width: `${w}%`, height: `${h}%`, left: `${50 - framing.cx * w}%`, top: `${50 - framing.cy * h}%` };
  }

  return (
    <Dialog open={Boolean(file)} onOpenChange={(open) => !open && !saving && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description ?? "Drag to move it. Zoom in to fill the frame."}</DialogDescription>
        </DialogHeader>

        <div
          ref={frameRef}
          className={cn(
            "relative mx-auto w-full touch-none overflow-hidden rounded-xl bg-muted select-none",
            image ? "cursor-grab active:cursor-grabbing" : "",
            round && "max-w-[300px]",
          )}
          style={{ aspectRatio: aspect }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {imgStyle && (
            <img src={image.src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={imgStyle} />
          )}
          {round && imgStyle && (
            <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgb(0_0_0/0.5)] ring-2 ring-white/80" />
          )}
          {!image && !error && (
            <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Opening…</p>
          )}
        </div>

        {image && (
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Zoom out" onClick={() => setZoom(framing.zoom / 1.2)} className="text-muted-foreground hover:text-foreground">
              <Minus className="size-4" />
            </button>
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={framing.zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Zoom"
              className="flex-1 accent-foreground"
            />
            <button type="button" aria-label="Zoom in" onClick={() => setZoom(framing.zoom * 1.2)} className="text-muted-foreground hover:text-foreground">
              <Plus className="size-4" />
            </button>
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!image || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { ImagePositioner };
