import nodemailer from "nodemailer";

import { prisma } from "../prisma.js";

// Outgoing email goes through plain SMTP, so no mail company is built into
// the code: Google Workspace, Zoho, Amazon SES or anything else that offers
// SMTP is a matter of server settings.
//
//   SMTP_HOST   e.g. smtp.gmail.com, smtp.zoho.com, email-smtp.<region>.amazonaws.com
//   SMTP_PORT   465 (implicit TLS) or 587 (STARTTLS); default 587
//   SMTP_USER   the login the provider gives you
//   SMTP_PASS   its password (for Google: an app password, not the account's)
//   MAIL_FROM   who the email says it is from, e.g. "ABRI <hello@abri.asia>"
//
// No SMTP_HOST means no mail is sent. That is normal on a developer's own
// machine and in the test API; on a server it is logged loudly at boot.
const transport = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT || 587) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : null;

const FROM = process.env.MAIL_FROM || process.env.SMTP_USER || "ABRI <hello@abri.asia>";
// Where a reply goes. Company mail filters trust a sender that can be replied
// to, and the rejected-claim email asks people to reply. Defaults to the
// address in MAIL_FROM.
const REPLY_TO = process.env.MAIL_REPLY_TO || FROM;

const isProduction = process.env.NODE_ENV === "production";
// Links and codes are shown on screen instead of emailed only where nobody
// real can be fooled by it: a machine with no mail set up that is not a
// production build (a developer's laptop, the test API), or a server that
// opts in with MAIL_SHOW_LINKS=1 (dev.abri.asia). Never prod.
const showLinks = !transport && (!isProduction || process.env.MAIL_SHOW_LINKS === "1");

if (!transport && isProduction) {
  console.warn(
    showLinks
      ? "[mailer] No SMTP_HOST: emails are not sent; links and codes are shown on screen (MAIL_SHOW_LINKS=1)."
      : "[mailer] No SMTP_HOST: emails are NOT being sent. Sign-up confirmations and claim codes will not arrive.",
  );
}

// One row in MailEvent (see the schema). Never throws: losing a log line must
// not lose the email or the request that sent it.
async function recordMailEvent({ email, subject, status, detail }) {
  try {
    await prisma.mailEvent.create({
      data: {
        email: String(email).trim().toLowerCase(),
        subject: subject ? String(subject).slice(0, 300) : null,
        status,
        detail: detail ? String(detail).slice(0, 500) : null,
      },
    });
  } catch (err) {
    console.error(`[mailer] could not record "${status}" for ${email}:`, err.message);
  }
}

// `text` is the plain-text copy. Send one with every email: HTML with no text
// part is one of the things company spam filters score against, and the
// filters in front of work inboxes are where our confirmations went missing.
async function sendMail({ to, subject, html, text, headers }) {
  if (!transport) {
    console.warn(`[mailer] SMTP_HOST not set — skipping email to ${to} ("${subject}")`);
    return;
  }
  try {
    await transport.sendMail({ from: FROM, replyTo: REPLY_TO, to, subject, html, text, headers });
    await recordMailEvent({ email: to, subject, status: "sent" });
  } catch (err) {
    console.error(`[mailer] failed to send to ${to}:`, err.message);
    await recordMailEvent({ email: to, subject, status: "send_failed", detail: err.message });
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// Says what the button does. A lone "Continue" is what phishing looks like,
// to a filter and to a person.
function buttonLabelFor(link) {
  const path = new URL(link, "http://x").pathname;
  if (path.startsWith("/reset-password")) return "Choose a new password";
  if (path.startsWith("/verify-claim")) return "Confirm my email";
  return "Log in to ABRI";
}

const FOOTER_TEXT =
  "You're receiving this because this email address was used on ABRI (abri.asia), Malaysia's verified business network. If that wasn't you, you can ignore this email. Questions? Just reply.";

// Every link email in this app (sign-up, claim confirmations, approvals,
// rejections, password reset) shares this shape: a heading, a short message
// and one button, with different copy. Heading and message are plain text
// and escaped here, because they carry names people typed.
// `footer`: for the one email that goes to people who never used ABRI.
function verificationEmail({ subject, heading, message, link, buttonLabel, footer = FOOTER_TEXT, stop }) {
  const label = buttonLabel ?? buttonLabelFor(link);
  const href = escapeHtml(link);
  return {
    subject,
    text: `${heading}\n\n${message}\n\n${label}:\n${link}\n\n--\n${footer}\n${stop ? `${stop.label}: ${stop.link}\n` : ""}`,
    headers: stop?.headers,
    html: `
      <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; color: #141413;">
        <p style="font-size: 18px; font-weight: bold; margin: 0 0 24px;">ABRI</p>
        <h2 style="font-size: 20px; margin: 0 0 12px;">${escapeHtml(heading)}</h2>
        <p style="font-size: 15px; line-height: 1.5;">${escapeHtml(message)}</p>
        <p style="margin: 24px 0;"><a href="${href}" style="display: inline-block; padding: 12px 22px; background: #141413; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: bold;">${escapeHtml(label)}</a></p>
        <p style="color: #5e5d59; font-size: 13px; line-height: 1.5;">If the button doesn't work, copy this link into your browser:<br><a href="${href}" style="color: #5e5d59; word-break: break-all;">${href}</a></p>
        <hr style="border: none; border-top: 1px solid #e5e3dc; margin: 28px 0 16px;">
        <p style="color: #8a8984; font-size: 12px; line-height: 1.5;">${escapeHtml(footer)}${stop ? ` <a href="${escapeHtml(stop.link)}" style="color: #5e5d59;">${escapeHtml(stop.label)}</a>.` : ""}</p>
      </div>
    `,
  };
}

const sendVerificationEmail = ({ to, ...email }) => sendMail({ to, ...verificationEmail(email) });

// "Did you work with them?", to someone who may never have heard of ABRI.
// It carries the sender's business name and nothing else they typed, so it
// can't be used to send a stranger a message.
function sendWorkInviteEmail({ to, fromName, link, reminder = false }) {
  return sendVerificationEmail({
    to,
    subject: `${reminder ? "Reminder: " : ""}${fromName} says you worked together`,
    heading: "Did you work together?",
    message: `${fromName} added a job they did with you to their profile on ABRI, Malaysia's verified business network. Have a look and tell us if it's right. It only shows if you confirm it.`,
    link,
    buttonLabel: "See the job",
    footer: `You're receiving this because ${fromName} gave us this address for a business they worked with. To stop these emails, open the link above and choose "Don't email me again".`,
  });
}

// A link token or code for an API response, so the screen can show it in
// place of an email — ONLY where showLinks allows (see above).
//
// Every route that mints a link used to return its token in the response
// unconditionally. With real email that turns "we emailed you a link" into
// "here is the link": whoever submits the form proves nothing about the
// inbox. And on a live server with mail not yet set up it would be the same
// hole, so production never shows them.
function devOnlyToken(token) {
  return showLinks ? token : undefined;
}

// Whether this server sends email at all.
const mailReady = () => Boolean(transport);

export { mailReady, verificationEmail, sendMail, sendVerificationEmail, sendWorkInviteEmail, devOnlyToken, recordMailEvent };
