import "server-only";
import { diffArrays } from "diff";
export const JUDGE_MODEL = "sarvam-105b";

/* eslint-disable @typescript-eslint/no-explicit-any */

// ---------------------------------------------------------------------------
// Diff-based judging
// Instead of asking the LLM to compare two whole pages (slow, and it can run out of
// tokens), we align both transcriptions word by word, keep only the places where they
// DISAGREE, and ask Sarvam-105B to decide each disagreement. Batches run in parallel.
// Scores = how much of each engine's text survived the judge's decisions.
// ---------------------------------------------------------------------------

export type HunkVerdict = "bodhan" | "sarvam" | "same" | "none" | "unknown";
export type Hunk = { before: string; bodhan: string; sarvam: string; after: string; verdict: HunkVerdict };

export type DiffVerdict = {
  scoreBodhan: number;
  scoreSarvam: number;
  winner: "bodhan" | "sarvam";
  tie: boolean;
  reason: string;
  hunks: Hunk[];
  counts: Record<HunkVerdict, number>;
  batches: number;
  failedBatches: number;
};

// Flatten tables and markup so only words are compared.
export function plainWords(t: string) {
  return t
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\|/g, " ")
    .replace(/[–—]/g, "-")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .split(/\s+/)
    .filter(Boolean);
}

export function buildHunks(bodhanText: string, sarvamText: string) {
  const a = plainWords(bodhanText);
  const b = plainWords(sarvamText);
  const parts = diffArrays(a, b);
  const hunks: Omit<Hunk, "verdict">[] = [];
  let common: string[] = [];
  let cur: { before: string[]; bodhan: string[]; sarvam: string[] } | null = null;
  let commonChars = 0;

  const close = () => {
    if (!cur) return;
    hunks.push({ before: cur.before.join(" "), bodhan: cur.bodhan.join(" "), sarvam: cur.sarvam.join(" "), after: common.slice(0, 6).join(" ") });
    cur = null;
  };

  for (const p of parts) {
    if (!p.added && !p.removed) {
      commonChars += p.value.join(" ").length;
      // merge nearby differences (≤2 shared words between them) into one hunk
      if (cur && p.value.length <= 2) {
        cur.bodhan.push(...p.value);
        cur.sarvam.push(...p.value);
        continue;
      }
      common = p.value;
      close();
      continue;
    }
    if (!cur) cur = { before: common.slice(-6), bodhan: [], sarvam: [] };
    if (p.removed) cur.bodhan.push(...p.value);
    else cur.sarvam.push(...p.value);
  }
  common = [];
  close();
  return { hunks, commonChars, wordsBodhan: a.length, wordsSarvam: b.length };
}

const BATCH = 25;
const MAX_HUNKS = 300;

async function judgeBatch(batch: Omit<Hunk, "verdict">[], flip: boolean, language: string, model = JUDGE_MODEL, effort = "low", think = true): Promise<HunkVerdict[]> {
  const q = (s: string) => (s ? `"${s}"` : "(nothing)");
  const lines = batch
    .map((h, i) => {
      const [A, B] = flip ? [h.sarvam, h.bodhan] : [h.bodhan, h.sarvam];
      return `#${i + 1}  …${h.before} ⟦A: ${q(A)} | B: ${q(B)}⟧ ${h.after}…`;
    })
    .join("\n");
  const prompt = `Two OCR engines read the SAME scanned document page (language: ${language}). Below are the ${batch.length} places where their readings DISAGREE, shown with the surrounding text they agree on.
For each one, decide which reading most likely matches the original document. Use context, grammar, spelling in the native script, plausibility of names (Assam places, people), dates, codes and numbers.
Answer per item: "A", "B", "same" (both equally fine / only spacing-style differences), or "none" (both clearly wrong).

${lines}

Reply with ONLY JSON: {"v": [${batch.map(() => '"A|B|same|none"').slice(0, 2).join(", ")}${batch.length > 2 ? ", …" : ""}]} with exactly ${batch.length} entries in order.`;

  const call = async () => {
    const r = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: { "api-subscription-key": process.env.SARVAM_API_KEY!, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        reasoning_effort: effort,
        max_tokens: 12000,
        ...(think ? {} : { chat_template_kwargs: { enable_thinking: false } }),
        messages: [
          { role: "system", content: "You are a meticulous OCR proof-reader for Indian government documents. Be decisive. Reply with JSON only." },
          { role: "user", content: prompt },
        ],
      }),
    });
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.error?.message ?? `Judge HTTP ${r.status}`);
    const content: string = d.choices?.[0]?.message?.content ?? "";
    const m = content.match(/\{[\s\S]*\}/);
    if (!m) throw new Error(`no JSON (finish_reason ${d.choices?.[0]?.finish_reason})`);
    const v = JSON.parse(m[0]).v;
    if (!Array.isArray(v)) throw new Error("bad JSON shape");
    return v;
  };

  let v: string[];
  try {
    v = await call();
  } catch {
    v = await call();
  }
  return batch.map((_, i) => {
    const x = String(v[i] ?? "").trim().toLowerCase();
    if (x === "a") return flip ? "sarvam" : "bodhan";
    if (x === "b") return flip ? "bodhan" : "sarvam";
    if (x === "same") return "same";
    if (x === "none") return "none";
    return "unknown";
  });
}

export async function diffJudge(
  bodhanText: string,
  sarvamText: string,
  language: string,
  opts: { batchSize?: number; model?: string; effort?: string; think?: boolean } = {}
): Promise<DiffVerdict> {
  const size = opts.batchSize ?? BATCH;
  const { hunks: raw, commonChars } = buildHunks(bodhanText, sarvamText);
  const flip = Math.random() < 0.5; // randomise A/B to avoid position bias
  const todo = raw.slice(0, MAX_HUNKS);
  const batches: Omit<Hunk, "verdict">[][] = [];
  for (let i = 0; i < todo.length; i += size) batches.push(todo.slice(i, i + size));

  let failed = 0;
  const results: HunkVerdict[][] = await Promise.all(
    batches.map((b) =>
      judgeBatch(b, flip, language, opts.model, opts.effort, opts.think ?? true).catch(() => {
        failed++;
        return b.map(() => "unknown" as HunkVerdict);
      })
    )
  );
  const verdicts = results.flat();
  const hunks: Hunk[] = raw.map((h, i) => ({ ...h, verdict: verdicts[i] ?? "unknown" }));
  if (batches.length && failed === batches.length) throw new Error("all judge batches failed");

  // error = characters of the losing reading in each decided disagreement
  let errB = 0;
  let errS = 0;
  const counts: Record<HunkVerdict, number> = { bodhan: 0, sarvam: 0, same: 0, none: 0, unknown: 0 };
  for (const h of hunks) {
    counts[h.verdict]++;
    const w = Math.max(h.bodhan.length, h.sarvam.length, 1);
    if (h.verdict === "sarvam") errB += w;
    else if (h.verdict === "bodhan") errS += w;
    else if (h.verdict === "none") {
      errB += w;
      errS += w;
    }
  }
  const total = Math.max(1, commonChars + hunks.reduce((s, h) => s + Math.max(h.bodhan.length, h.sarvam.length), 0));
  const scoreBodhan = Math.round(1000 * (1 - errB / total)) / 10;
  const scoreSarvam = Math.round(1000 * (1 - errS / total)) / 10;
  const tie = errB === errS;
  // On an exact tie keep Bodhan: its tables carry proper <th> header rows.
  const winner = errS < errB ? "sarvam" : "bodhan";

  const examples = hunks
    .filter((h) => h.verdict === winner && !tie)
    .sort((x, y) => Math.max(y.bodhan.length, y.sarvam.length) - Math.max(x.bodhan.length, x.sarvam.length))
    .slice(0, 2)
    .map((h) => `“${(winner === "sarvam" ? h.sarvam : h.bodhan).slice(0, 40)}” vs “${(winner === "sarvam" ? h.bodhan : h.sarvam).slice(0, 40)}”`);
  const n = hunks.length;
  const reason =
    n === 0
      ? "Both engines read the same words."
      : `${n} disagreement${n > 1 ? "s" : ""}: Sarvam right on ${counts.sarvam}, Bodhan right on ${counts.bodhan}, ${counts.same} equivalent, ${counts.none} both wrong${counts.unknown ? `, ${counts.unknown} undecided` : ""}.` +
        (examples.length ? ` E.g. ${examples.join("; ")}.` : "");

  return { scoreBodhan, scoreSarvam, winner, tie, reason, hunks, counts, batches: batches.length, failedBatches: failed };
}
