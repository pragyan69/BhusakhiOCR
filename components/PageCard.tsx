"use client";
import { useState } from "react";
import { AlertCircle, Check, Copy, Download, FileCode, FileDown, FileText, FileType, RotateCw } from "lucide-react";
import Markdown from "./Markdown";
import Menu from "./Menu";
import type { PageImage, PageResult } from "@/lib/types";
import { downloadMarkdown, downloadText, downloadWord, htmlToPlain, printPdf, type ExportSection } from "@/lib/export";

type Tab = "english" | "original" | "image";

const STEPS = [
  { id: "reading", label: "Reading with 2 OCR engines" },
  { id: "checking", label: "Picking the most accurate & translating" },
] as const;

export function pageSections(r: PageResult, page?: PageImage, withOriginal = true, withImage = false): ExportSection[] {
  const label = `Page ${r.pageIndex + 1}${r.fileName ? ` · ${r.fileName}` : ""}`;
  const out: ExportSection[] = [];
  if (r.english) out.push({ heading: `${label}: English`, text: r.english, image: withImage ? page?.dataUrl : undefined });
  if (withOriginal && r.original)
    out.push({ heading: `${label}: Original (${r.languageName ?? "source"})`, text: r.original, image: withImage && !r.english ? page?.dataUrl : undefined });
  return out;
}

export default function PageCard({ r, page, title, total, onRetry }: { r: PageResult; page?: PageImage; title: string; total: number; onRetry: () => void }) {
  const [tab, setTab] = useState<Tab>("english");
  const [copied, setCopied] = useState(false);
  const showEnglish = !!r.english && r.languageName !== "English";
  const current = tab === "english" && showEnglish ? r.english! : tab === "image" ? "" : r.original ?? "";

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "english", label: "English", show: showEnglish },
    { id: "original", label: r.languageName && r.languageName !== "English" ? `Original · ${r.languageName}` : "Text", show: !!r.original },
    { id: "image", label: "Page image", show: !!page },
  ];
  const active = tabs.find((t) => t.id === tab && t.show) ? tab : tabs.find((t) => t.show)?.id;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        {page && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={page.dataUrl} alt="" className="h-9 w-7 rounded border border-line object-cover" />
        )}
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{total > 1 ? `Page ${r.pageIndex + 1}` : r.fileName}</div>
          <div className="truncate text-xs text-muted">
            {r.stage === "done" ? `${r.languageName ?? ""}${showEnglish ? " → English" : ""}` : total > 1 ? r.fileName : ""}
          </div>
        </div>
        {r.stage === "done" && r.ms ? <span className="ml-auto shrink-0 text-xs text-muted">{(r.ms / 1000).toFixed(1)}s</span> : null}
      </div>

      {(r.stage === "reading" || r.stage === "checking") && (
        <div className="space-y-3 p-4">
          {STEPS.map((s, i) => {
            const idx = STEPS.findIndex((x) => x.id === r.stage);
            const state = i < idx ? "done" : i === idx ? "now" : "todo";
            return (
              <div key={s.id} className={`flex items-center gap-2.5 text-sm ${state === "todo" ? "text-muted/60" : state === "now" ? "text-ink" : "text-muted"}`}>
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
          {[92, 78, 85].map((w, i) => (
            <div key={i} className="shimmer h-3 rounded" style={{ width: `${w}%` }} />
          ))}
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
        <>
          <div className="flex items-center gap-1 px-3 pt-2">
            {tabs
              .filter((t) => t.show)
              .map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${active === t.id ? "bg-soft text-ink" : "text-muted hover:text-ink"}`}
                >
                  {t.label}
                </button>
              ))}
          </div>
          <div className="px-4 pb-3 pt-2">
            {active === "image" && page ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={page.dataUrl} alt={page.name} className="max-h-[640px] w-auto rounded-lg border border-line" />
            ) : current.trim() ? (
              <Markdown>{current}</Markdown>
            ) : (
              <p className="text-sm italic text-muted">No text found on this page.</p>
            )}
            {active === "english" && r.translationError && <p className="mt-2 text-xs text-danger">Translation failed: {r.translationError}</p>}
          </div>
          <div className="flex items-center gap-0.5 border-t border-line px-2 py-1.5">
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(htmlToPlain(current));
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-soft hover:text-ink"
            >
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
            </button>
            <Menu
              up
              width={240}
              header="Download this page"
              trigger={() => (
                <button className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-muted hover:bg-soft hover:text-ink">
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
          </div>
        </>
      )}
    </div>
  );
}
