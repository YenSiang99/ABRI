// Turns whatever a member picks into a small WebP of just the part they
// framed, before it is sent: a phone photo is several MB, and carries the GPS
// spot it was taken at. Redrawing it on a canvas fixes the size and leaves
// that data behind. WebP because it is about a third smaller than JPEG at the
// same quality and every current browser shows it; a browser that can't
// write WebP (older Safari) sends a JPEG instead. A typical photo ends up
// around 30–80 KB and a banner 60–200 KB.
//
// Framing is { cx, cy, zoom }: the point of the picture at the middle of the
// frame (0–1 across and down) and how far in from "just covers the frame"
// (1). The frame's shape is `aspect` (width / height): 1 for the round photo,
// 2 for the card banner. ImagePositioner.jsx is where the member sets it.

// Biggest file we try to open at all. Phone photos are well under this; a
// larger one is usually a scan or a RAW and would only stall the page.
const MAX_INPUT_BYTES = 30 * 1024 * 1024;

function loadImage(file) {
  if (file.size > MAX_INPUT_BYTES) {
    return Promise.reject(new Error("That file is over 30 MB. Pick a smaller picture."));
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file couldn't be opened as a picture. Try a JPG or PNG."));
    };
    img.src = url;
  });
}

// The frame's size in picture pixels, at a given zoom.
function frameInImage(iw, ih, aspect, zoom) {
  const k = zoom * Math.max(1 / iw, 1 / (aspect * ih));
  return { w: 1 / k, h: 1 / (k * aspect) };
}

// Keeps the frame inside the picture.
function clampFraming({ cx, cy, zoom }, iw, ih, aspect) {
  const f = frameInImage(iw, ih, aspect, zoom);
  const hx = f.w / (2 * iw);
  const hy = f.h / (2 * ih);
  return { zoom, cx: Math.min(1 - hx, Math.max(hx, cx)), cy: Math.min(1 - hy, Math.max(hy, cy)) };
}

// Where a new picture starts: the middle of a wide one, nearer the top of a
// tall one, where faces are.
function initialFraming(iw, ih, aspect) {
  return clampFraming({ cx: 0.5, cy: ih / iw > 1 / aspect ? 1 / 3 : 0.5, zoom: 1 }, iw, ih, aspect);
}

function encode(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// Smallest-first is wasteful; best-first stops at the first that fits.
const QUALITIES = [0.85, 0.75, 0.6, 0.45];

// outW × outH: 512 × 512 for a photo, 1200 × 600 for a banner. Never drawn
// larger than the framed part itself, beyond `minW` (the server's floor).
// `maxBytes`: the server's limit. If the picture is still over it at the
// lowest quality, the member is asked for a smaller one.
async function cropToBlob(img, framing, aspect, outW, minW = 0, maxBytes = Infinity) {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const { cx, cy, zoom } = clampFraming(framing, iw, ih, aspect);
  const f = frameInImage(iw, ih, aspect, zoom);
  const width = Math.round(Math.max(minW, Math.min(outW, f.w)));
  const height = Math.round(width / aspect);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  // No transparency on the card; without this a clear background turns black
  // in a JPEG.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, cx * iw - f.w / 2, cy * ih - f.h / 2, f.w, f.h, 0, 0, width, height);
  let type = "image/webp";
  for (const quality of QUALITIES) {
    let blob = await encode(canvas, type, quality);
    // A browser that can't write WebP quietly hands back a PNG.
    if (blob && blob.type !== type) {
      type = "image/jpeg";
      blob = await encode(canvas, type, quality);
    }
    if (!blob) throw new Error("That picture couldn't be prepared. Try another one.");
    if (blob.size <= maxBytes) return blob;
  }
  throw new Error("That picture is still too large after shrinking it. Try a smaller or simpler one.");
}

export { loadImage, frameInImage, clampFraming, initialFraming, cropToBlob };
