import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

// Hashing and encryption for the few values that must not be readable from a
// copy of the database: session tokens and recovery codes (hashed), and
// authenticator secrets (encrypted, because the server has to use them).

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const randomToken = () => randomBytes(32).toString("base64url");

// ENCRYPTION_KEY is its own setting rather than a reuse of JWT_SECRET:
// changing that one is a normal thing to do and must not lock every admin
// out. A developer's machine without it falls back to JWT_SECRET; a
// production server without it refuses, because an admin who enrolled against
// a fallback would be locked out the day the real key was added.
function masterKey() {
  if (process.env.ENCRYPTION_KEY) return process.env.ENCRYPTION_KEY;
  if (process.env.NODE_ENV !== "production" && process.env.JWT_SECRET) return process.env.JWT_SECRET;
  throw Object.assign(
    new Error("Admin sign-in isn't set up on this server: ENCRYPTION_KEY is missing."),
    { status: 503 },
  );
}

const keyFor = (purpose) => Buffer.from(hkdfSync("sha256", masterKey(), "abri-v1", purpose, 32));

// AES-256-GCM. `context` (an account id) is authenticated with the text, so a
// sealed value copied onto another row doesn't open there.
function seal(purpose, context, plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(purpose), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")}`;
}

function open(purpose, context, sealed) {
  const raw = Buffer.from(sealed.replace(/^v1\./, ""), "base64url");
  const decipher = createDecipheriv("aes-256-gcm", keyFor(purpose), raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

export { sha256, randomToken, seal, open };
