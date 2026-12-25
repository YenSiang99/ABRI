// The tone check on a client's review, before it's saved (see model Review).
// Honest criticism is welcome; what it catches is the way it's said: sarcasm,
// passive-aggressive digs, insults, personal remarks, things unrelated to the
// work, and stars that say the opposite of the words.
//
// Gemini, as Ask ABRI uses (lib/askModel.js), asked for JSON. If the model is
// missing or fails, the review goes through unchecked: the reviewed business
// can still report it, and blocking every review on an outage would be worse.

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const INSTRUCTIONS = `You check reviews that one Malaysian business writes about another after a job, before they appear on the reviewed business's public profile.

A review is FINE if it describes the work and the working relationship, even when it is negative. Plain criticism is fine: "Delivered two weeks late and we had to chase for updates." Short, simple and imperfect English is fine. Malay or Chinese words mixed in are fine.

FLAG the review if any of these is true:
- sarcasm, or praise that is really a dig ("Great job, if you enjoy waiting")
- passive-aggressive remarks, backhanded compliments, or veiled hints ("Some people just aren't cut out for this")
- insults, name-calling, mockery or threats
- remarks about a person rather than the work (their character, looks, background, private life)
- something unrelated to the job
- contact details, prices of other parties, or private information
- the star rating contradicts the comment: high stars (4-5) with a clearly negative comment, or low stars (1-2) with a clearly glowing comment

When you flag, write "reason" as one short sentence spoken to the writer, saying what reads badly and how to say it plainly instead. No quotes of the review, no lecturing. Example: "The last line reads as sarcastic. Say plainly what went wrong, e.g. that delivery was late."`;

function reviewToneConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

// { ok: true } | { ok: false, reason } | { ok: true, skipped: true }
async function checkReviewTone({ rating, comment, job }) {
  if (!reviewToneConfigured()) return { ok: true, skipped: true };
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
        contents: [
          {
            role: "user",
            parts: [{ text: `Job: ${job}\nStars: ${rating} out of 5\n<review>\n${comment}\n</review>` }],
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
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      console.error("Review tone check failed", res.status, data?.error?.message);
      return { ok: true, skipped: true };
    }
    const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    const verdict = JSON.parse(text);
    if (verdict.flag) {
      return { ok: false, reason: String(verdict.reason || "This may read as unkind. Say plainly how the work went.").slice(0, 300) };
    }
    return { ok: true };
  } catch (err) {
    console.error("Review tone check failed", err.message);
    return { ok: true, skipped: true };
  }
}

export { checkReviewTone, reviewToneConfigured };
