import "server-only";

/* eslint-disable @typescript-eslint/no-explicit-any */
const KEY = () => process.env.SARVAM_API_KEY!;
export const JUDGE_MODEL = "sarvam-105b";

// ---------- translation (sarvam-translate:v1, ≤2000 chars per request) ----------
function chunk(text: string, max = 1800): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of text.split(/\n\s*\n/)) {
    if (p.length > max) {
      if (cur) out.push(cur);
      cur = "";
      for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
      continue;
    }
    if (cur && (cur + "\n\n" + p).length > max) {
      out.push(cur);
      cur = p;
    } else cur = cur ? cur + "\n\n" + p : p;
  }
  if (cur) out.push(cur);
  return out;
}

async function translateOne(text: string, source: string) {
  const r = await fetch("https://api.sarvam.ai/translate", {
    method: "POST",
    headers: { "api-subscription-key": KEY(), "Content-Type": "application/json" },
    body: JSON.stringify({ input: text, source_language_code: source, target_language_code: "en-IN", model: "sarvam-translate:v1" }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message ?? `Sarvam translate HTTP ${r.status}`);
  return d.translated_text as string;
}

export async function translateToEnglish(text: string, source: string) {
  const parts = chunk(text);
  const out: string[] = new Array(parts.length);
  // up to 4 chunks in flight
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, parts.length) }, async () => {
      while (next < parts.length) {
        const i = next++;
        out[i] = await translateOne(parts[i], source);
      }
    })
  );
  return out.join("\n\n");
}

// ---------- judge (sarvam-105b) ----------
export type Verdict = {
  scoreBodhan: number;
  scoreSarvam: number;
  winner: "bodhan" | "sarvam";
  tie: boolean;
  reason: string;
  issuesBodhan?: string;
  issuesSarvam?: string;
};

// Engines format tables differently (Bodhan: <th>/<tbody>, Sarvam: compact <td>).
// Flatten both to "cell | cell" rows so the judge compares content, not markup.
export function normalizeForJudge(t: string) {
  return t
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/t[hd]>\s*/gi, " | ")
    .replace(/<\/tr>\s*/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/[–—]/g, "-")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

const clip = (s: string, n = 7000) => (s.length > n ? s.slice(0, n) + "\n…[truncated]" : s);

async function askJudge(A: string, B: string, language: string) {
  const prompt = `Two OCR engines transcribed the SAME scanned page. Document language: ${language}.
Tables were flattened to "cell | cell" rows. IGNORE formatting, markup, spacing, line breaks and dash/punctuation style.
Judge only CONTENT accuracy: correctly spelled words in the native script (no broken conjuncts or misplaced vowel signs), correct numbers, nothing missing, nothing invented or duplicated. Where the two differ, decide which reading is a real word/phrase. You cannot see the image.

=== A ===
${clip(A)}

=== B ===
${clip(B)}

Score each 0-100 for estimated content accuracy. If they are equally good, give equal scores.
Reply with ONLY this JSON: {"score_a": <int>, "score_b": <int>, "issues_a": "<short list or empty>", "issues_b": "<short list or empty>", "reason": "<one sentence; refer to them only as [A] and [B]>"}`;

  const r = await fetch("https://api.sarvam.ai/v1/chat/completions", {
    method: "POST",
    headers: { "api-subscription-key": KEY(), "Content-Type": "application/json" },
    body: JSON.stringify({
      model: JUDGE_MODEL,
      reasoning_effort: "low",
      max_tokens: 8000,
      messages: [
        { role: "system", content: "You are a meticulous OCR quality auditor for Indian-language documents. Reply with JSON only." },
        { role: "user", content: prompt },
      ],
    }),
  });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message ?? `Judge HTTP ${r.status}`);
  const content: string = d.choices?.[0]?.message?.content ?? "";
  const m = content.match(/\{[\s\S]*\}/);
  if (!m) throw new Error(`Judge returned no JSON (finish_reason: ${d.choices?.[0]?.finish_reason ?? "?"})`);
  return JSON.parse(m[0]);
}

export async function judge(bodhan: string, sarvam: string, language: string): Promise<Verdict> {
  // Randomise which engine is "A" so the judge can't favour a position.
  const flip = Math.random() < 0.5;
  const nb = normalizeForJudge(bodhan);
  const ns = normalizeForJudge(sarvam);
  const [A, B] = flip ? [ns, nb] : [nb, ns];

  let j: any;
  try {
    j = await askJudge(A, B, language);
  } catch {
    j = await askJudge(A, B, language); // one retry
  }
  const clamp = (x: unknown) => Math.max(0, Math.min(100, Math.round(Number(x))));
  const sa = clamp(j.score_a);
  const sb = clamp(j.score_b);
  const scoreBodhan = flip ? sb : sa;
  const scoreSarvam = flip ? sa : sb;
  const tie = scoreBodhan === scoreSarvam;
  const name = (x: string) => ((x.toUpperCase() === "A") !== flip ? "Bodhan" : "Sarvam");
  return {
    scoreBodhan,
    scoreSarvam,
    // On a tie, keep Bodhan: its tables carry proper <th> header rows.
    winner: scoreSarvam > scoreBodhan ? "sarvam" : "bodhan",
    tie,
    reason: String(j.reason ?? "")
      .replace(/\[([AB])\]/g, (_w, x: string) => name(x))
      .replace(/\b(?:transcription|option|engine|output)\s+([AB])\b/gi, (_w, x: string) => name(x)),
    issuesBodhan: String((flip ? j.issues_b : j.issues_a) ?? ""),
    issuesSarvam: String((flip ? j.issues_a : j.issues_b) ?? ""),
  };
}

// Used when the LLM judge is unavailable: prefer the longer text with fewer junk characters.
export function heuristicWinner(bodhan: string, sarvam: string): "bodhan" | "sarvam" {
  const score = (t: string) => t.replace(/\s/g, "").length - 20 * (t.match(/[�□]/g)?.length ?? 0);
  return score(bodhan) >= score(sarvam) ? "bodhan" : "sarvam";
}
