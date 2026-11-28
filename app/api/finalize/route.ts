import { detectLanguage, LANG_NAMES } from "@/lib/detect";
import { saveRun, type EngineResult, type Run } from "@/lib/runs";
import { heuristicWinner, judge, JUDGE_MODEL, normalizeForJudge, translateToEnglish, type Verdict } from "@/lib/sarvam";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const maxDuration = 120;

// Called once per page after both OCR engines have run in the browser.
// 1) Sarvam-105b judges which transcription is more accurate
// 2) the winner is translated to English
// 3) everything is logged for the admin panel
export async function POST(req: Request) {
  const t0 = Date.now();
  const body = await req.json();
  const eng = (e: any): EngineResult => ({
    text: typeof e?.text === "string" ? e.text : null,
    ms: typeof e?.ms === "number" ? e.ms : null,
    error: e?.error ? String(e.error).slice(0, 500) : null,
    chars: typeof e?.text === "string" ? e.text.length : 0,
  });
  const bodhan = eng(body.bodhan);
  const sarvam = eng(body.sarvam);
  const bOk = !!bodhan.text?.trim();
  const sOk = !!sarvam.text?.trim();
  if (!bOk && !sOk)
    return Response.json({ error: bodhan.error || sarvam.error || "Neither engine could read this page." }, { status: 502 });

  const language = body.language || detectLanguage((bOk ? bodhan.text : sarvam.text) ?? "");

  // ---- judge ----
  const tj = Date.now();
  let method: Run["judge"]["method"] = "llm";
  let v: Verdict;
  if (bOk && sOk && normalizeForJudge(bodhan.text!) === normalizeForJudge(sarvam.text!)) {
    method = "identical";
    v = { scoreBodhan: 100, scoreSarvam: 100, winner: "bodhan", tie: true, reason: "Both engines produced identical text." };
  } else if (bOk && sOk) {
    try {
      v = await judge(bodhan.text!, sarvam.text!, LANG_NAMES[language] ?? language);
    } catch (e: any) {
      method = "fallback";
      v = { scoreBodhan: NaN, scoreSarvam: NaN, winner: heuristicWinner(bodhan.text!, sarvam.text!), tie: false, reason: `Judge unavailable (${e.message}); picked by length heuristic.` };
    }
  } else {
    method = "only-one-succeeded";
    v = {
      scoreBodhan: NaN,
      scoreSarvam: NaN,
      winner: bOk ? "bodhan" : "sarvam",
      tie: false,
      reason: `${bOk ? "Sarvam" : "Bodhan"} failed: ${(bOk ? sarvam.error : bodhan.error) ?? "empty output"}`,
    };
  }
  const judgeMs = Date.now() - tj;
  const best = (v.winner === "bodhan" ? bodhan.text : sarvam.text)!;

  // ---- translate ----
  const tt = Date.now();
  let english: string | null = null;
  let tError: string | null = null;
  const skipped = language === "en-IN";
  if (skipped) english = best;
  else {
    try {
      english = await translateToEnglish(best, language);
    } catch (e: any) {
      tError = e.message;
    }
  }

  const run: Run = {
    id: `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 10)}`,
    createdAt: new Date().toISOString(),
    fileName: String(body.fileName ?? "page").slice(0, 200),
    pageIndex: Number(body.pageIndex ?? 0),
    language,
    image: { width: Number(body.width ?? 0), height: Number(body.height ?? 0), bytes: Number(body.bytes ?? 0) },
    bodhan,
    sarvam,
    judge: {
      model: JUDGE_MODEL,
      method,
      scoreBodhan: Number.isFinite(v.scoreBodhan) ? v.scoreBodhan : null,
      scoreSarvam: Number.isFinite(v.scoreSarvam) ? v.scoreSarvam : null,
      winner: v.winner,
      tie: v.tie,
      reason: v.reason,
      issuesBodhan: v.issuesBodhan,
      issuesSarvam: v.issuesSarvam,
      ms: judgeMs,
    },
    translation: { text: english, ms: Date.now() - tt, error: tError, skipped },
    totalMs: Date.now() - t0 + Math.max(bodhan.ms ?? 0, 0) + Math.max(sarvam.ms ?? 0, 0),
  };

  try {
    await saveRun(run, body.image);
  } catch (e: any) {
    console.error("Could not log run:", e.message);
  }

  return Response.json({
    id: run.id,
    language,
    languageName: LANG_NAMES[language] ?? language,
    text: best,
    english,
    translationError: tError,
  });
}
