// The documents an owner sends with their SSM number: the rules for what may
// be uploaded, and how a row is shown. Routes in routes/businesses.js (the
// owner) and routes/admin.js (the reviewer); the bytes go through
// lib/documentStore.js.

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

// One registration document (the proof) and a handful of supporting ones per
// submission. "Per submission" because rows are kept forever: these limits
// count the drafts and the submitted round, never last round's rejected files.
const DOCUMENT_LIMITS = { registration: 1, supporting: 5 };
const DOCUMENT_KINDS = Object.keys(DOCUMENT_LIMITS);

// Documents still in play: being assembled, or waiting on an admin.
const OPEN_STATUSES = ["draft", "submitted"];

// The file's type, read from its first bytes. The browser's Content-Type and
// the filename's extension are both whatever the sender says, and an admin
// opens these files, so neither is trusted. Null for anything else.
function sniffDocumentType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  // ISO-BMFF "ftyp" box with an HEIF brand: what an iPhone camera saves.
  if (buf.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("latin1");
    if (["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand)) return "image/heic";
  }
  return null;
}

const EXTENSION = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
};

// What the member called the file, made safe to show and to send back in a
// Content-Disposition header: no path, no control characters, bounded, and
// ending in the extension of what the file actually is.
function cleanFilename(raw, contentType) {
  const base = String(raw ?? "")
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f\u007f"]/g, "")
    .trim()
    .slice(0, 120);
  const ext = EXTENSION[contentType];
  const stem = base.replace(/\.[^.]*$/, "") || "document";
  return `${stem}.${ext}`;
}

function serializeSsmDocument(doc) {
  return {
    id: doc.id,
    kind: doc.kind,
    filename: doc.filename,
    contentType: doc.contentType,
    size: doc.size,
    status: doc.status,
    createdAt: doc.createdAt,
    decidedAt: doc.decidedAt,
  };
}

export {
  MAX_DOCUMENT_BYTES,
  DOCUMENT_LIMITS,
  DOCUMENT_KINDS,
  OPEN_STATUSES,
  sniffDocumentType,
  cleanFilename,
  serializeSsmDocument,
};
