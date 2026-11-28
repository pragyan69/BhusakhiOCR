import { listRuns, type Run } from "@/lib/runs";

const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};

function stats(runs: Run[]) {
  const judged = runs.filter((r) => r.judge.method === "llm" || r.judge.method === "identical");
  const decisive = runs.filter((r) => !r.judge.tie);
  const human = runs.filter((r) => r.human);
  // a tie counts as agreeing with any single-engine human pick
  const agree = human.filter((r) => r.human!.winner === r.judge.winner || (r.judge.tie && r.human!.winner !== "both-bad")).length;
  return {
    pages: runs.length,
    files: new Set(runs.map((r) => r.fileName)).size,
    wins: {
      bodhan: decisive.filter((r) => r.judge.winner === "bodhan").length,
      sarvam: decisive.filter((r) => r.judge.winner === "sarvam").length,
      tie: runs.filter((r) => r.judge.tie).length,
    },
    avgScore: { bodhan: avg(judged.map((r) => r.judge.scoreBodhan)), sarvam: avg(judged.map((r) => r.judge.scoreSarvam)) },
    avgMs: { bodhan: avg(runs.map((r) => r.bodhan.ms)), sarvam: avg(runs.map((r) => r.sarvam.ms)), judge: avg(runs.map((r) => r.judge.ms)), total: avg(runs.map((r) => r.totalMs)) },
    failures: { bodhan: runs.filter((r) => r.bodhan.error).length, sarvam: runs.filter((r) => r.sarvam.error).length, translation: runs.filter((r) => r.translation.error).length },
    judgeMethods: { llm: runs.filter((r) => r.judge.method === "llm").length, identical: runs.filter((r) => r.judge.method === "identical").length, fallback: runs.filter((r) => r.judge.method === "fallback").length, single: runs.filter((r) => r.judge.method === "only-one-succeeded").length },
    human: { reviewed: human.length, agree, agreement: human.length ? Math.round((agree / human.length) * 100) : null },
    languages: runs.reduce<Record<string, number>>((m, r) => ((m[r.language] = (m[r.language] ?? 0) + 1), m), {}),
  };
}

export async function GET() {
  const runs = await listRuns();
  // list view: drop the big text fields
  const rows = runs.map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    fileName: r.fileName,
    pageIndex: r.pageIndex,
    language: r.language,
    winner: r.judge.winner,
    tie: !!r.judge.tie,
    method: r.judge.method,
    scoreBodhan: r.judge.scoreBodhan,
    scoreSarvam: r.judge.scoreSarvam,
    bodhanMs: r.bodhan.ms,
    sarvamMs: r.sarvam.ms,
    bodhanError: r.bodhan.error,
    sarvamError: r.sarvam.error,
    translationError: r.translation.error,
    totalMs: r.totalMs,
    human: r.human?.winner ?? null,
  }));
  return Response.json({ stats: stats(runs), runs: rows });
}
