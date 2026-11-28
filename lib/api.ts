"use client";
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

async function sarvam(file: File, isCancelled: () => boolean) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("language", "as-IN"); // Sarvam's output barely changes with this; Assamese is the default workload
  form.append("contentType", "mixed");
  const { jobId } = await json(await fetch("/api/ocr/sarvam", { method: "POST", body: form }));
  for (let i = 0; i < 150; i++) {
    await new Promise((r) => setTimeout(r, i < 20 ? 1000 : 2000));
    if (isCancelled()) throw new Error("Stopped");
    const s = await json(await fetch(`/api/ocr/sarvam/${jobId}`, { cache: "no-store" }));
    if (s.text !== undefined) return s.text as string;
    if (["failed", "rejected", "error", "cancelled"].includes(s.status)) throw new Error(`Sarvam job ${s.status}`);
  }
  throw new Error("Sarvam took too long");
}

export type Draft = { engine: string; text: string; english: string | null; translationError: string | null; languageName: string; language: string };
export type Verified = { id: string; method: string; changed: boolean; score: number | null; text?: string; english?: string | null; translationError?: string | null };

// One page:
//   both OCR engines in parallel → draft (best-track-record engine, translated) shown immediately
//   → accuracy check runs in parallel and may swap in the other engine's text.
export async function processPage(
  file: File,
  page: PageImage,
  pageIndex: number,
  fileName: string,
  on: { stage: (s: "reading" | "translating") => void; draft: (d: Draft) => void; verified: (v: Verified) => void; verifyFailed: (e: string) => void },
  isCancelled: () => boolean
) {
  on.stage("reading");
  const [b, s] = await Promise.all([timed(() => bodhan(file)), timed(() => sarvam(file, isCancelled))]);
  if (isCancelled()) throw new Error("Stopped");
  if (!b.text?.trim() && !s.text?.trim()) throw new Error(b.error || s.error || "Neither engine could read this page.");

  on.stage("translating");
  const draftP = fetch("/api/draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bodhan: b, sarvam: s }),
  }).then(json) as Promise<Draft>;

  const t0 = Date.now();
  const draft = await draftP;
  const draftMs = Date.now() - t0;
  if (isCancelled()) throw new Error("Stopped");
  on.draft(draft);

  // accuracy check: does not block the user
  fetch("/api/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bodhan: b,
      sarvam: s,
      language: draft.language,
      draftEngine: draft.engine,
      draftEnglish: draft.english,
      draftTranslationMs: draftMs,
      fileName,
      pageIndex,
      width: page.width,
      height: page.height,
      bytes: file.size,
      image: page.dataUrl,
    }),
  })
    .then(json)
    .then((v: Verified) => !isCancelled() && on.verified(v))
    .catch((e) => !isCancelled() && on.verifyFailed((e as Error).message));
}
