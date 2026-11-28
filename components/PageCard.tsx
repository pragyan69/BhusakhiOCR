"use client";
import { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, Download, FileCode, FileDown, FileText, FileType, RotateCw, ShieldCheck, Sparkles, ZoomIn } from "lucide-react";
import Markdown from "./Markdown";
import Menu from "./Menu";
import type { PageImage, PageResult } from "@/lib/types";
import { downloadMarkdown, downloadText, downloadWord, htmlToPlain, printPdf, type ExportSection } from "@/lib/export";

type Tab = "english" | "original";

export function pageSections(r: PageResult, page?: PageImage, withOriginal = true, withImage = false): ExportSection[] {
  const label = `Page ${r.pageIndex + 1}${r.fileName ? ` · ${r.fileName}` : ""}`;
  const out: ExportSection[] = [];
  const isEnglish = r.languageName === "English";
  if (r.english && !isEnglish) out.push({ heading: `${label}: English`, text: r.english, image: withImage ? page?.dataUrl : undefined });
  if ((withOriginal || isEnglish) && r.original)
    out.push({ heading: isEnglish ? label : `${label}: Original (${r.languageName ?? "source"})`, text: r.original, image: withImage && (isEnglish || !r.english) ? page?.dataUrl : undefined });
  return out;
}

function useElapsed(start?: number, running = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [running]);
  return start ? Math.max(0, (now - start) / 1000) : 0;
}

const STEPS = [
  { id: "reading", label: "Reading with Bodhan + Sarvam in parallel" },
  { id: "translating", label: "Translating to English" },
] as const;

export default function PageCard({
  r,
  page,
  title,
  total,
  onRetry,
  onZoom,
}: {
  r: PageResult;
  page?: PageImage;
  title: string;
  total: number;
  onRetry: () => void;
  onZoom: (src: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("english");
  const [copied, setCopied] = useState(false);
  const working = r.stage === "reading" || r.stage === "translating";
  const elapsed = useElapsed(r.startedAt, working);

  const isEnglishDoc = r.languageName === "English";
  const showEnglishTab = !!r.english && !isEnglishDoc;
  const activeTab: Tab = tab === "english" && showEnglishTab ? "english" : "original";
  const text = activeTab === "english" ? r.english ?? "" : r.original ?? "";
  const words = htmlToPlain(text).split(/\s+/).filter(Boolean).length;

  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_1px_3px_rgba(0,0,0,0.05)]">
      {/* header */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold">{total > 1 ? `Page ${r.pageIndex + 1}` : r.fileName}</div>
          <div className="truncate text-xs text-muted">
            {total > 1 && <span>{r.fileName}{r.languageName ? " · " : ""}</span>}
            {r.languageName && (isEnglishDoc ? "English document" : `${r.languageName} → English`)}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {r.stage === "done" && <VerifyBadge r={r} />}
          {r.stage === "done" && r.ms ? <span className="text-xs tabular-nums text-muted">{(r.ms / 1000).toFixed(1)}s</span> : null}
        </div>
      </header>

      {working && (
        <div className="grid gap-4 p-4 md:grid-cols-[200px_1fr]">
          {page && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={page.dataUrl} alt="" className="hidden max-h-64 w-full rounded-lg border border-line object-contain opacity-70 md:block" />
          )}
          <div className="space-y-3">
            {STEPS.map((s, i) => {
              const idx = STEPS.findIndex((x) => x.id === r.stage);
              const state = i < idx ? "done" : i === idx ? "now" : "todo";
              return (
                <div key={s.id} className={`flex items-center gap-2.5 text-sm ${state === "todo" ? "opacity-40" : state === "done" ? "text-muted" : ""}`}>
                  {state === "done" ? (
                    <Check size={15} className="text-accent" />
                  ) : state === "now" ? (
                    <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-accent" />
                  ) : (
                    <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-line" />
                  )}
                  {s.label}
                </div>
              );
            })}
            <div className="text-xs tabular-nums text-muted">{elapsed.toFixed(1)}s</div>
            <div className="space-y-2 pt-1">
              {[94, 81, 88, 62, 75].map((w, i) => (
                <div key={i} className="shimmer h-3 rounded" style={{ width: `${w}%` }} />
              ))}
            </div>
          </div>
        </div>
      )}

      {r.stage === "error" && (
        <div className="flex items-start gap-3 p-4">
          <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" />
          <p className="min-w-0 flex-1 text-sm text-danger">{r.error}</p>
          <button onClick={onRetry} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs hover:bg-soft">
            <RotateCw size={13} /> Retry
          </button>
        </div>
      )}

      {r.stage === "done" && (
        <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* scan */}
          {page && (
            <div className="border-b border-line bg-soft/40 p-3 lg:border-b-0 lg:border-r">
              <button onClick={() => onZoom(page.dataUrl)} className="group relative block w-full lg:sticky lg:top-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={page.dataUrl} alt={page.name} className="mx-auto max-h-[300px] w-auto rounded-md border border-line bg-white shadow-sm lg:max-h-[640px]" />
                <span className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-1 text-[11px] text-white opacity-0 transition group-hover:opacity-100">
                  <ZoomIn size={12} /> Zoom
                </span>
              </button>
            </div>
          )}

          {/* text */}
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center gap-1 px-4 pt-3">
              {showEnglishTab && (
                <TabBtn on={activeTab === "english"} onClick={() => setTab("english")}>
                  English
                </TabBtn>
              )}
              <TabBtn on={activeTab === "original"} onClick={() => setTab("original")}>
                {isEnglishDoc ? "Text" : `Original · ${r.languageName ?? ""}`}
              </TabBtn>
            </div>
            <div className="max-h-[680px] flex-1 overflow-y-auto px-5 pb-4 pt-3 scroll-thin">
              {r.improved && (
                <div className="mb-3 flex items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent">
                  <Sparkles size={14} /> The accuracy check found a better reading and updated this page.
                </div>
              )}
              {text.trim() ? <Markdown>{text}</Markdown> : <p className="text-sm italic text-muted">No text found on this page.</p>}
              {activeTab === "english" && r.translationError && <p className="mt-2 text-xs text-danger">Translation failed: {r.translationError}</p>}
            </div>
            <footer className="mt-auto flex items-center gap-0.5 border-t border-line px-2 py-1.5">
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(htmlToPlain(text));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-soft hover:text-ink"
              >
                {copied ? <Check size={15} className="text-accent" /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
              </button>
              <Menu
                up
                width={240}
                header="Download this page"
                trigger={() => (
                  <button className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-soft hover:text-ink">
                    <Download size={15} /> Download
                  </button>
                )}
                items={[
                  { label: "PDF: English + original", icon: <FileDown size={15} />, onClick: () => printPdf(title, pageSections(r, page)) },
                  { label: "PDF: English only", icon: <FileDown size={15} />, onClick: () => printPdf(title, pageSections(r, page, false)) },
                  { label: "PDF with page image", icon: <FileDown size={15} />, onClick: () => printPdf(title, pageSections(r, page, true, true), true) },
                  { label: "Word (.doc)", icon: <FileType size={15} />, onClick: () => downloadWord(title, pageSections(r, page)) },
                  { label: "Markdown (.md)", icon: <FileCode size={15} />, onClick: () => downloadMarkdown(title, pageSections(r, page)) },
                  { label: "Plain text (.txt)", icon: <FileText size={15} />, onClick: () => downloadText(title, pageSections(r, page)) },
                ]}
              />
              <span className="ml-auto pr-2 text-[11px] tabular-nums text-muted">{words.toLocaleString()} words</span>
            </footer>
          </div>
        </div>
      )}
    </article>
  );
}

function TabBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${on ? "bg-ink text-bg" : "text-muted hover:bg-soft hover:text-ink"}`}>
      {children}
    </button>
  );
}

function VerifyBadge({ r }: { r: PageResult }) {
  if (r.verify === "pending")
    return (
      <span className="flex items-center gap-1.5 rounded-full bg-[#fdf3e1] px-2.5 py-1 text-[11px] font-medium text-[#8a5a00] dark:bg-[#3a2f1a] dark:text-[#f3c66b]" title="A second engine's reading is being cross-checked. The page updates automatically if a better reading is found.">
        <span className="inline-block h-2.5 w-2.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
        Verifying accuracy…
      </span>
    );
  if (r.verify === "done")
    return (
      <span className="flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-medium text-accent" title={r.verifyNote}>
        <ShieldCheck size={13} /> Verified{typeof r.score === "number" ? ` · ${Math.round(r.score)}%` : ""}
      </span>
    );
  if (r.verify === "failed")
    return (
      <span className="rounded-full bg-soft px-2.5 py-1 text-[11px] text-muted" title={r.verifyNote}>
        Not cross-checked
      </span>
    );
  return null;
}
