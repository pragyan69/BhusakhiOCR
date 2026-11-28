import "server-only";
import { promises as fs } from "fs";
import path from "path";

// Every processed page is logged here for the admin panel.
// Local file storage: ./data/runs/<id>.json + ./data/images/<id>.jpg
// (On Vercel the filesystem is temporary, so swap this for a database / blob store before deploying.)
const ROOT = process.env.DATA_DIR || path.join(process.cwd(), "data");
const RUNS = path.join(ROOT, "runs");
const IMAGES = path.join(ROOT, "images");

export type EngineResult = { text: string | null; ms: number | null; error: string | null; chars: number };

export type Run = {
  id: string;
  createdAt: string;
  fileName: string;
  pageIndex: number;
  language: string;
  image: { width: number; height: number; bytes: number };
  bodhan: EngineResult;
  sarvam: EngineResult;
  judge: {
    model: string;
    // diff = word-level disagreements judged by the LLM; identical = no disagreements;
    // only-one-succeeded = one engine failed; failed = judge error (draft engine kept)
    // (llm / fallback = older whole-page judge, kept for old records)
    method: "diff" | "identical" | "only-one-succeeded" | "failed" | "llm" | "fallback";
    tie?: boolean;
    scoreBodhan: number | null;
    scoreSarvam: number | null;
    winner: "bodhan" | "sarvam";
    reason: string;
    issuesBodhan?: string;
    issuesSarvam?: string;
    hunks?: { before: string; bodhan: string; sarvam: string; after: string; verdict: string }[];
    counts?: Record<string, number>;
    ms: number;
  };
  // what the user saw first, before the judge finished
  draft?: { engine: "bodhan" | "sarvam"; changedAfterJudge: boolean };
  translation: { text: string | null; ms: number; error: string | null; skipped: boolean };
  totalMs: number;
  userWaitMs?: number; // OCR + draft translation: how long until the user saw a result
  human?: { winner: "bodhan" | "sarvam" | "both-bad"; note?: string; at: string };
};

const safe = (id: string) => id.replace(/[^\w-]/g, "");

export async function saveRun(run: Run, imageDataUrl?: string) {
  await fs.mkdir(RUNS, { recursive: true });
  await fs.mkdir(IMAGES, { recursive: true });
  if (imageDataUrl?.startsWith("data:image/")) {
    const b64 = imageDataUrl.slice(imageDataUrl.indexOf(",") + 1);
    await fs.writeFile(path.join(IMAGES, `${safe(run.id)}.jpg`), Buffer.from(b64, "base64"));
  }
  await fs.writeFile(path.join(RUNS, `${safe(run.id)}.json`), JSON.stringify(run, null, 2));
}

export async function getRun(id: string): Promise<Run | null> {
  try {
    return JSON.parse(await fs.readFile(path.join(RUNS, `${safe(id)}.json`), "utf8"));
  } catch {
    return null;
  }
}

export async function listRuns(): Promise<Run[]> {
  let files: string[] = [];
  try {
    files = (await fs.readdir(RUNS)).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  const runs = await Promise.all(
    files.map(async (f) => {
      try {
        return JSON.parse(await fs.readFile(path.join(RUNS, f), "utf8")) as Run;
      } catch {
        return null;
      }
    })
  );
  return (runs.filter(Boolean) as Run[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readImage(id: string) {
  try {
    return await fs.readFile(path.join(IMAGES, `${safe(id)}.jpg`));
  } catch {
    return null;
  }
}

// Engine with the better judged track record; the user's first (draft) result comes from it.
export async function preferredEngine(): Promise<"bodhan" | "sarvam"> {
  const runs = await listRuns();
  let b = 0;
  let s = 0;
  for (const r of runs) {
    if (r.judge.tie || !["diff", "llm"].includes(r.judge.method)) continue;
    // a human verdict overrides the judge
    const w = r.human && r.human.winner !== "both-bad" ? r.human.winner : r.judge.winner;
    if (w === "bodhan") b++;
    else s++;
  }
  return b > s ? "bodhan" : "sarvam";
}
