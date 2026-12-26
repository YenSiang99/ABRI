// The tone check on feedback about a job, before it's saved (model Feedback).
// Feedback shows on the other business's profile straight away and is meant
// to be positive, so this catches complaints, sarcasm, insults and anything
// not about the job. A complaint belongs in a private report to ABRI.
//
// Gemini, as Ask ABRI uses (lib/askModel.js), asked for JSON. The model is
// often briefly busy, so it is asked up to three times; if it still can't
// answer, the feedback is held for an admin rather than published unread.
// With no key set at all (tests, a fresh checkout) there is no check.

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const INSTRUCTIONS = `You check short feedback that one Malaysian business writes about another after a job, before it appears on the other business's public profile.

Feedback is FINE if it says something good or neutral about the work or the working relationship. Short, simple and imperfect English is fine. Malay or Chinese words mixed in are fine.

FLAG it if any of these is true:
- a complaint or criticism of the business ("Delivered two weeks late")
- sarcasm, or praise that is really a dig ("Great job, if you enjoy waiting")
- insults, mockery, threats, or remarks about a person rather than the work
- something unrelated to the job
- contact details, prices, or private information

When you flag, write "reason" as one short sentence spoken to the writer, saying what reads badly. No quotes, no lecturing. For a complaint, say that problems go to ABRI privately. Example: "This reads as a complaint, and feedback is public. Tell ABRI privately instead."`;

function feedbackToneConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

// { ok: true } | { ok: false, reason } | { ok: true, unchecked: true }
// `canReport` is false for work done outside ABRI, which has no private route.
async function checkFeedbackTone({ comment, job, canReport = true }) {
  if (!feedbackToneConfigured()) return { ok: true };
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt * 1000));
    const verdict = await askModel({ comment, job, canReport });
    if (verdict) return verdict;
  }
  return { ok: true, unchecked: true };
}

// One try. Null when it couldn't answer.
async function askModel({ comment, job, canReport }) {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: canReport ? INSTRUCTIONS : `${INSTRUCTIONS}\n\nThis job was done outside ABRI, so do NOT mention telling ABRI. For a complaint, say feedback is public and should say what went well.` }] },
        contents: [
          {
            role: "user",
            parts: [{ text: `Job: ${job}\n<feedback>\n${comment}\n</feedback>` }],
          },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 200,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: { flag: { type: "BOOLEAN" }, reason: { type: "STRING" } },
            required: ["flag"],
          },
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      console.error("Feedback tone check failed", res.status, data?.error?.message);
      return null;
    }
    const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    const verdict = JSON.parse(text);
    if (verdict.flag) {
      return { ok: false, reason: String(verdict.reason || "This may read as unkind. Say plainly how the work went.").slice(0, 300) };
    }
    return { ok: true };
  } catch (err) {
    console.error("Feedback tone check failed", err.message);
    return null;
  }
}

export { checkFeedbackTone, feedbackToneConfigured };
