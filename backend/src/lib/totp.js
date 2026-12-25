import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Six-digit codes from an authenticator app (RFC 6238: SHA-1, 30 seconds),
// the settings Google Authenticator, Microsoft Authenticator, 1Password and
// Authy all assume.

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;

function newTotpSecret() {
  let bits = "";
  for (const byte of randomBytes(20)) bits += byte.toString(2).padStart(8, "0");
  return bits.match(/.{5}/g).map((b) => ALPHABET[parseInt(b, 2)]).join("");
}

function decodeBase32(secret) {
  let bits = "";
  for (const char of secret) bits += ALPHABET.indexOf(char).toString(2).padStart(5, "0");
  return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
}

const currentStep = () => Math.floor(Date.now() / 1000 / STEP_SECONDS);

function totpAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", decodeBase32(secret)).update(counter).digest();
  const offset = mac[19] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

// The step the code belongs to, or null. One step either side is allowed for
// a phone whose clock is off; a step at or before `lastStep` was already used.
function verifyTotp(secret, code, lastStep) {
  if (!/^\d{6}$/.test(code)) return null;
  const now = currentStep();
  for (const step of [now, now - 1, now + 1]) {
    if (lastStep !== null && step <= lastStep) continue;
    if (timingSafeEqual(Buffer.from(totpAt(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}

// What the QR code holds.
const totpUri = (secret, email) =>
  `otpauth://totp/${encodeURIComponent(`ABRI:${email}`)}?secret=${secret}&issuer=ABRI`;

export { newTotpSecret, totpAt, verifyTotp, totpUri, currentStep };
