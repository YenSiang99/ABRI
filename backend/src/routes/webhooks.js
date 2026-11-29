import crypto from "node:crypto";
import express, { Router } from "express";

import { asyncHandler } from "../lib/asyncHandler.js";
import { recordMailEvent } from "../lib/mailer.js";

// Delivery reports from Resend: what happened to an email after we handed it
// over. Without these, an email a company's spam filter quietly blocked looks
// exactly like one that arrived, and the first anyone hears of it is a user
// saying the confirmation never came.
//
// Set up in the Resend dashboard (Webhooks → Add endpoint):
//   URL     https://<site>/api/webhooks/resend
//   Events  email.delivered, email.bounced, email.complained, email.failed,
//           email.delivery_delayed, email.suppressed
// and put the endpoint's signing secret (whsec_…) in RESEND_WEBHOOK_SECRET.
//
// Mounted BEFORE express.json() in index.js: the signature is over the exact
// bytes Resend sent, so this route needs the raw body, not a re-serialised
// parse of it.
const router = Router();

// Resend's event names, minus "email.", mapped to what we store. Anything else
// (opened, clicked, scheduled, sent) says nothing about whether the email
// arrived, and is acknowledged without being stored.
const STATUS_BY_TYPE = {
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
  "email.suppressed": "suppressed",
};

// How far a signed timestamp may be from now. Resend's (Svix's) own libraries
// use five minutes; outside it a captured request can't be replayed later.
const TOLERANCE_SECONDS = 5 * 60;

// Resend signs webhooks the Svix way: HMAC-SHA256 over "id.timestamp.body"
// with the base64 part of the whsec_ secret, sent as one or more space-separated
// "v1,<base64>" entries in svix-signature. Written out here rather than adding
// the svix package for twenty lines.
function verifySignature({ secret, id, timestamp, signatures, body }) {
  if (!id || !timestamp || !signatures) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > TOLERANCE_SECONDS) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = crypto.createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
  return signatures.split(" ").some((entry) => {
    const [version, value] = entry.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
}

function bounceDetail(data) {
  const bounce = data?.bounce;
  if (bounce) return [bounce.type, bounce.subType, bounce.message].filter(Boolean).join(" · ");
  return data?.failed?.reason ?? data?.reason ?? null;
}

router.post(
  "/resend",
  express.raw({ type: "*/*", limit: "256kb" }),
  asyncHandler(async (req, res) => {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    // Not set up on this server. 503 rather than 200 so Resend's dashboard
    // shows the endpoint failing instead of quietly succeeding.
    if (!secret) return res.status(503).json({ error: "Webhook not configured." });

    const body = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
    const valid = verifySignature({
      secret,
      id: req.get("svix-id"),
      timestamp: req.get("svix-timestamp"),
      signatures: req.get("svix-signature"),
      body,
    });
    if (!valid) return res.status(401).json({ error: "Invalid signature." });

    let event;
    try {
      event = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "Body is not JSON." });
    }

    const status = STATUS_BY_TYPE[event?.type];
    if (!status) return res.json({ ok: true, ignored: event?.type ?? null });

    const recipients = Array.isArray(event.data?.to) ? event.data.to : [event.data?.to].filter(Boolean);
    for (const email of recipients) {
      await recordMailEvent({ email, subject: event.data?.subject, status, detail: bounceDetail(event.data) });
    }
    res.json({ ok: true });
  }),
);

export { router as webhookRouter };
