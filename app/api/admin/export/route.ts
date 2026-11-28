import { listRuns, readImage } from "@/lib/runs";

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// ?format=csv   → one row per page (scores, winner, timings) for spreadsheets
// ?format=jsonl → full records incl. both transcriptions and the page image (fine-tuning data)
export async function GET(req: Request) {
  const format = new URL(req.url).searchParams.get("format") ?? "csv";
  const runs = await listRuns();
  const date = new Date().toISOString().slice(0, 10);

  if (format === "jsonl") {
    const lines = await Promise.all(
      runs.map(async (r) => {
        const img = await readImage(r.id);
        return JSON.stringify({ ...r, image_base64: img ? `data:image/jpeg;base64,${img.toString("base64")}` : null });
      })
    );
    return new Response(lines.join("\n"), {
      headers: { "Content-Type": "application/jsonl; charset=utf-8", "Content-Disposition": `attachment; filename="ocr-runs-${date}.jsonl"` },
    });
  }

  const head = ["id", "created_at", "file", "page", "language", "winner", "judge_method", "score_bodhan", "score_sarvam", "human_verdict", "bodhan_ms", "sarvam_ms", "judge_ms", "total_ms", "bodhan_chars", "sarvam_chars", "bodhan_error", "sarvam_error", "translation_error", "judge_reason"];
  const rows = runs.map((r) =>
    [r.id, r.createdAt, r.fileName, r.pageIndex + 1, r.language, r.judge.winner, r.judge.method, r.judge.scoreBodhan, r.judge.scoreSarvam, r.human?.winner, r.bodhan.ms, r.sarvam.ms, r.judge.ms, r.totalMs, r.bodhan.chars, r.sarvam.chars, r.bodhan.error, r.sarvam.error, r.translation.error, r.judge.reason]
      .map(csvCell)
      .join(",")
  );
  return new Response("﻿" + [head.join(","), ...rows].join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ocr-accuracy-${date}.csv"` },
  });
}
