import { LANG_NAMES } from "@/lib/detect";
import { diffJudge, buildHunks, JUDGE_MODEL } from "@/lib/judge";
import { saveRun, type EngineResult, type Run } from "@/lib/runs";
import { translateToEnglish } from "@/lib/sarvam";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const maxDuration = 300;

// Slow path, runs in parallel with /api/draft:
// 1) align both transcriptions and find the words they disagree on
// 2) Sarvam-105B decides each disagreement (batched, in parallel)
// 3) if the judge prefers the other engine than the draft, translate that one too
// 4) log everything for the admin panel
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
  if (!bOk && !sOk) return Response.json({ error: "Neither engine could read this page." }, { status: 502 });

  const language: string = body.language || "as-IN";
  const draftEngine: "bodhan" | "sarvam" = body.draftEngine === "bodhan" ? "bodhan" : "sarvam";

  // ---- judge ----
  const tj = Date.now();
  let judge: Run["judge"];
  const base = { model: JUDGE_MODEL, issuesBodhan: undefined, issuesSarvam: undefined };
  if (!bOk || !sOk) {
    judge = {
      ...base,
      method: "only-one-succeeded",
      scoreBodhan: null,
      scoreSarvam: null,
      winner: bOk ? "bodhan" : "sarvam",
      tie: false,
      reason: `${bOk ? "Sarvam" : "Bodhan"} failed: ${(bOk ? sarvam.error : bodhan.error) ?? "empty output"}`,
      ms: 0,
    };
  } else if (buildHunks(bodhan.text!, sarvam.text!).hunks.length === 0) {
    judge = { ...base, method: "identical", scoreBodhan: 100, scoreSarvam: 100, winner: draftEngine, tie: true, reason: "Both engines read exactly the same words.", hunks: [], ms: 0 };
  } else {
    try {
      const v = await diffJudge(bodhan.text!, sarvam.text!, LANG_NAMES[language] ?? language);
      judge = {
        ...base,
        method: "diff",
        scoreBodhan: v.scoreBodhan,
        scoreSarvam: v.scoreSarvam,
        // a tie keeps whatever the user is already looking at
        winner: v.tie ? draftEngine : v.winner,
        tie: v.tie,
        reason: v.reason,
        hunks: v.hunks,
        counts: v.counts,
        ms: Date.now() - tj,
      };
    } catch (e: any) {
      judge = { ...base, method: "failed", scoreBodhan: null, scoreSarvam: null, winner: draftEngine, tie: false, reason: `Judge failed (${e.message}); kept ${draftEngine}.`, ms: Date.now() - tj };
    }
  }

  // ---- translate the winner if it isn't what the user already has ----
  const changed = judge.winner !== draftEngine;
  const best = (judge.winner === "bodhan" ? bodhan.text : sarvam.text)!;
  const tt = Date.now();
  let english: string | null = changed ? null : (body.draftEnglish ?? null);
  let tError: string | null = null;
  const skipped = language === "en-IN";
  if (changed) {
    if (skipped) english = best;
    else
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
    judge,
    draft: { engine: draftEngine, changedAfterJudge: changed },
    translation: { text: english, ms: changed ? Date.now() - tt : Number(body.draftTranslationMs ?? 0), error: tError, skipped },
    totalMs: Date.now() - t0 + Math.max(bodhan.ms ?? 0, sarvam.ms ?? 0),
    userWaitMs: Math.max(bodhan.ms ?? 0, sarvam.ms ?? 0) + Number(body.draftTranslationMs ?? 0),
  };
  try {
    await saveRun(run, body.image);
  } catch (e: any) {
    console.error("Could not log run:", e.message);
  }

  const score = judge.winner === "bodhan" ? judge.scoreBodhan : judge.scoreSarvam;
  return Response.json({ id: run.id, method: judge.method, winner: judge.winner, changed, score, text: changed ? best : undefined, english: changed ? english : undefined, translationError: tError });
}
