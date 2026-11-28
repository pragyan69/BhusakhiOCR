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
    method: "llm" | "identical" | "only-one-succeeded" | "fallback";
    tie?: boolean;
    scoreBodhan: number | null;
    scoreSarvam: number | null;
    winner: "bodhan" | "sarvam";
    reason: string;
    issuesBodhan?: string;
    issuesSarvam?: string;
    ms: number;
  };
  translation: { text: string | null; ms: number; error: string | null; skipped: boolean };
  totalMs: number;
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
