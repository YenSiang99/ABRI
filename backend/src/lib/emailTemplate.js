// What every ABRI email looks like: the logo on black, one heading, a short
// message, one yellow button. Tables and inline styles because that is all
// Gmail and Outlook reliably draw, and nothing that matters is in a picture,
// since many mail apps hide pictures until asked.

const FONT = "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;";
const INK = "#141413";
const DIM = "#5e5d59";
const LINE = "#ece8de";
const CREAM = "#fbf9f5";
const YELLOW = "#ffd000";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const table = (style, content, attrs = "") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${attrs} style="border-collapse: separate; ${style}">${content}</table>`;

// Big numbers side by side: [{ n, label }]
const statsHtml = (stats) =>
  table(
    "margin: 0 0 24px;",
    `<tr>${stats
      .map(
        ({ n, label }, i) =>
          `${i ? '<td width="12"></td>' : ""}<td valign="top" bgcolor="#fff0bd" style="background: #fff0bd; border-radius: 12px; padding: 18px 20px; ${FONT}"><div style="font-size: 40px; line-height: 1; font-weight: 800; color: ${INK};">${escapeHtml(n)}</div><div style="margin-top: 6px; font-size: 14px; line-height: 1.4; color: ${INK};">${escapeHtml(label)}</div></td>`,
      )
      .join("")}</tr>`,
  );

// A short list: [{ title, note, done }]. `done` true or false makes it a
// checklist; `note` sits on the right.
function mark(done) {
  if (done === undefined) return "";
  const look = done ? `background: ${YELLOW}; border: 2px solid ${YELLOW};` : "background: #ffffff; border: 2px solid #cfcabd;";
  return `<td width="34" valign="top" style="padding: 14px 0 14px 18px;"><div style="${look} width: 18px; height: 18px; border-radius: 11px; text-align: center; font-size: 12px; line-height: 18px; font-weight: bold; color: ${INK};">${done ? "&#10003;" : "&nbsp;"}</div></td>`;
}

const rowsHtml = (rows) =>
  table(
    `margin: 0 0 24px; background: ${CREAM}; border: 1px solid ${LINE}; border-radius: 12px;`,
    rows
      .map(({ title, note, done }, i) => {
        const line = i ? `border-top: 1px solid ${LINE};` : "";
        return `<tr><td style="${line}">${table(
          "",
          `<tr>${mark(done)}<td style="padding: 14px 18px; ${done === undefined ? "" : "padding-left: 8px;"} ${FONT} font-size: 15px; line-height: 1.4; font-weight: 600; color: ${done ? DIM : INK};">${escapeHtml(title)}</td>${
            note ? `<td align="right" style="white-space: nowrap; padding: 14px 18px 14px 0; ${FONT} font-size: 14px; line-height: 1.4; color: ${DIM};">${escapeHtml(note)}</td>` : ""
          }</tr>`,
        )}</td></tr>`;
      })
      .join(""),
  );

const asText = ({ stats = [], rows = [] }) =>
  [
    ...stats.map((s) => `${s.n} ${s.label}`),
    ...rows.map((r) => `- ${r.done ? "Done: " : ""}${r.title}${r.note ? ` (${r.note})` : ""}`),
  ].join("\n");

// `stop`: the unsubscribe link, on follow-up emails only. The rest carry a
// link that matters more, so they also spell it out in case the button fails.
function renderEmail({ subject, heading, message, stats, rows, link, label, footer, stop }) {
  const href = escapeHtml(link);
  const extra = asText({ stats, rows });
  const site = process.env.FRONTEND_URL;
  return {
    subject,
    headers: stop?.headers,
    text: `${heading}\n\n${message}\n\n${extra ? `${extra}\n\n` : ""}${label}:\n${link}\n\n--\n${footer}\n${stop ? `${stop.label}: ${stop.link}\n` : ""}`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 0; background: #f3f1ec;">
<div style="display: none; max-height: 0; overflow: hidden; mso-hide: all;">${escapeHtml(message)}</div>
${table(
  "background: #f3f1ec;",
  `<tr><td align="center" style="padding: 24px 12px;">${table(
    "max-width: 520px; margin: 0 auto;",
    `<tr><td align="center" bgcolor="${INK}" style="background: ${INK}; border-radius: 16px 16px 0 0; padding: 22px;"><img src="${escapeHtml(site)}/email-logo.png" width="50" height="57" alt="ABRI" style="display: block; border: 0; ${FONT} font-size: 20px; font-weight: 800; color: #ffffff;"></td></tr>
<tr><td height="4" bgcolor="${YELLOW}" style="background: ${YELLOW}; height: 4px; font-size: 0; line-height: 0;">&nbsp;</td></tr>
<tr><td bgcolor="#ffffff" style="background: #ffffff; border-radius: 0 0 16px 16px; padding: 32px 28px 34px; ${FONT} color: ${INK};">
<h1 style="margin: 0 0 12px; font-size: 26px; line-height: 1.2; font-weight: 800; letter-spacing: -0.4px; color: ${INK};">${escapeHtml(heading)}</h1>
<p style="margin: 0 0 24px; font-size: 16px; line-height: 1.55; color: #3d3c39;">${escapeHtml(message)}</p>
${stats?.length ? statsHtml(stats) : ""}${rows?.length ? rowsHtml(rows) : ""}
${table("", `<tr><td align="center" bgcolor="${YELLOW}" style="background: ${YELLOW}; border-radius: 10px;"><a href="${href}" style="display: block; padding: 15px 24px; ${FONT} font-size: 16px; line-height: 1.25; font-weight: 700; color: ${INK}; text-decoration: none;">${escapeHtml(label)}</a></td></tr>`)}
${stop ? "" : `<p style="margin: 22px 0 0; font-size: 13px; line-height: 1.5; color: ${DIM};">If the button doesn't work, copy this link into your browser:<br><a href="${href}" style="color: ${DIM}; word-break: break-all;">${href}</a></p>`}
</td></tr>
<tr><td align="center" style="padding: 20px 24px 8px; ${FONT} font-size: 12px; line-height: 1.6; color: #77756e;">${escapeHtml(footer)}${
      stop ? `<br><a href="${escapeHtml(stop.link)}" style="color: ${DIM}; text-decoration: underline;">${escapeHtml(stop.label)}</a>` : ""
    }</td></tr>`,
  )}</td></tr>`,
)}
</body>
</html>`,
  };
}

export { renderEmail };
