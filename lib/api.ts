"use client";
import { detectLanguage } from "./detect";
import type { PageImage } from "./types";

async function json(r: Response) {
  const d = await r.json().catch(() => ({ error: `Server returned HTTP ${r.status}` }));
  if (!r.ok || d.error) throw new Error(typeof d.error === "string" ? d.error : JSON.stringify(d.error));
  return d;
}

type Engine = { text?: string; ms?: number; error?: string };

async function timed(fn: () => Promise<string>): Promise<Engine> {
  const t0 = Date.now();
  try {
    return { text: await fn(), ms: Date.now() - t0 };
  } catch (e) {
    return { error: (e as Error).message, ms: Date.now() - t0 };
  }
}

async function bodhan(file: File) {
  const form = new FormData();
  form.append("file", file, file.name);
  return (await json(await fetch("/api/ocr/bodhan", { method: "POST", body: form }))).text as string;
}

async function sarvam(file: File, language: string, isCancelled: () => boolean) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("language", language);
  form.append("contentType", "mixed");
  const { jobId } = await json(await fetch("/api/ocr/sarvam", { method: "POST", body: form }));
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, i < 5 ? 2000 : 3000));
    if (isCancelled()) throw new Error("Stopped");
    const s = await json(await fetch(`/api/ocr/sarvam/${jobId}`, { cache: "no-store" }));
    if (s.text !== undefined) return s.text as string;
    if (["failed", "rejected", "error", "cancelled"].includes(s.status)) throw new Error(`Sarvam job ${s.status}`);
  }
  throw new Error("Sarvam took too long");
}

export type Processed = { id: string; text: string; english: string | null; languageName: string; translationError: string | null };

// Full pipeline for one page. Bodhan goes first (≈2s) so we can detect the script and give
// Sarvam the right language; then the server judges, translates and logs.
export async function processPage(
  file: File,
  page: PageImage,
  pageIndex: number,
  fileName: string,
  onStage: (s: "reading" | "checking") => void,
  isCancelled: () => boolean
): Promise<Processed> {
  onStage("reading");
  const b = await timed(() => bodhan(file));
  if (isCancelled()) throw new Error("Stopped");
  const language = b.text?.trim() ? detectLanguage(b.text) : "as-IN";
  const s = await timed(() => sarvam(file, language, isCancelled));
  if (isCancelled()) throw new Error("Stopped");

  onStage("checking");
  return json(
    await fetch("/api/finalize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bodhan: b,
        sarvam: s,
        language: b.text?.trim() || s.text?.trim() ? detectLanguage((b.text?.trim() ? b.text : s.text) ?? "") : undefined,
        fileName,
        pageIndex,
        width: page.width,
        height: page.height,
        bytes: file.size,
        image: page.dataUrl,
      }),
    })
  );
}
