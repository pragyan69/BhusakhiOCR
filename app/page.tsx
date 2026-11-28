"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileCode, FileDown, FileText, FileType, Globe, Languages, MessageSquarePlus, PanelLeftOpen, ScanText, ShieldCheck, Upload, X } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import Composer, { ACCEPT, type Attachment } from "@/components/Composer";
import PageCard, { pageSections } from "@/components/PageCard";
import Menu from "@/components/Menu";
import { loadChats, saveChat, deleteChat } from "@/lib/store";
import { prepareFiles } from "@/lib/files";
import { processPage } from "@/lib/api";
import { uid, type Chat, type Message, type PageImage, type PageResult } from "@/lib/types";
import { downloadHtml, downloadMarkdown, downloadText, downloadWord, printPdf, type ExportSection } from "@/lib/export";

const now = () => Date.now();

async function dataUrlToFile(dataUrl: string, name: string) {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], name.replace(/[^\w.-]+/g, "_") + ".jpg", { type: "image/jpeg" });
}

const isAccepted = (f: File) => f.type.startsWith("image/") || f.type === "application/pdf" || /\.(pdf|png|jpe?g|webp)$/i.test(f.name);

export default function Home() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [sidebar, setSidebar] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  const dirty = useRef(new Set<string>());
  const files = useRef(new Map<string, File>());
  const runId = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);

  const active = chats.find((c) => c.id === activeId) ?? null;

  useEffect(() => {
    loadChats().then(setChats);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- collapse sidebar on small screens after hydration
    if (window.innerWidth < 900) setSidebar(false);
  }, []);

  useEffect(() => {
    for (const id of dirty.current) {
      const c = chats.find((x) => x.id === id);
      if (c) saveChat(c);
    }
    dirty.current.clear();
  }, [chats]);

  const patchChat = useCallback((chatId: string, fn: (c: Chat) => Chat) => {
    dirty.current.add(chatId);
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...fn(c), updatedAt: now() } : c)));
  }, []);

  const patchPage = useCallback(
    (chatId: string, msgId: string, pageId: string, patch: Partial<PageResult>) =>
      patchChat(chatId, (c) => ({
        ...c,
        messages: c.messages.map((m) => (m.id !== msgId ? m : { ...m, pages: m.pages?.map((p) => (p.pageId === pageId ? { ...p, ...patch } : p)) })),
      })),
    [patchChat]
  );

  const msgCount = active?.messages.length ?? 0;
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgCount, activeId]);

  const addFiles = useCallback((list: File[]) => {
    const ok = list.filter(isAccepted);
    if (!ok.length) return;
    setAttachments((prev) => [...prev, ...ok.map((file) => ({ id: uid(), file, url: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined }))]);
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const fs = Array.from(e.clipboardData?.files ?? []);
      if (fs.length) {
        e.preventDefault();
        addFiles(fs);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  async function runPage(chatId: string, msgId: string, r: PageResult, page: PageImage, myRun: number) {
    const t0 = now();
    const cancelled = () => runId.current !== myRun;
    const patch = (p: Partial<PageResult>) => patchPage(chatId, msgId, r.pageId, p);
    patch({ startedAt: t0 });
    try {
      const file = files.current.get(page.id) ?? (await dataUrlToFile(page.dataUrl, page.name));
      await processPage(
        file,
        page,
        r.filePage ?? r.pageIndex,
        r.fileName,
        {
          stage: (stage) => !cancelled() && patch({ stage }),
          draft: (d) =>
            patch({
              stage: "done",
              original: d.text,
              english: d.english ?? undefined,
              languageName: d.languageName,
              translationError: d.translationError,
              ms: now() - t0,
              verify: "pending",
            }),
          verified: (v) =>
            patch({
              verify: "done",
              runId: v.id,
              score: v.score,
              verifyNote:
                v.method === "identical"
                  ? "Both engines read exactly the same words."
                  : v.method === "only-one-succeeded"
                    ? "Only one engine could read this page."
                    : v.method === "failed"
                      ? "The accuracy check could not finish."
                      : "Cross-checked against a second OCR engine.",
              ...(v.changed ? { improved: true, original: v.text, english: v.english ?? undefined, translationError: v.translationError } : {}),
            }),
          verifyFailed: (e) => patch({ verify: "failed", verifyNote: e }),
        },
        cancelled
      );
    } catch (e) {
      if (!cancelled()) patch({ stage: "error", error: (e as Error).message });
    }
  }

  async function send() {
    if (busy || !attachments.length) return;
    const atts = attachments;
    const myRun = ++runId.current;
    setBusy(true);
    setAttachments([]);

    try {
      let chatId = activeId;
      if (!chatId) {
        const c: Chat = { id: uid(), title: atts[0].file.name.replace(/\.\w+$/, "") || "Document", createdAt: now(), updatedAt: now(), messages: [] };
        dirty.current.add(c.id);
        setChats((p) => [c, ...p]);
        setActiveId(c.id);
        chatId = c.id;
      }

      setStatus("Preparing pages…");
      const pages: PageImage[] = [];
      const results: PageResult[] = [];
      for (const a of atts) {
        const prepared = await prepareFiles([a.file], setStatus);
        if (a.url) URL.revokeObjectURL(a.url);
        prepared.forEach((p, i) => {
          const id = uid();
          files.current.set(id, p.upload);
          results.push({ pageId: id, pageIndex: pages.length, filePage: i, fileName: a.file.name, stage: "reading" });
          pages.push({ id, name: p.name, dataUrl: p.preview, width: p.width, height: p.height });
        });
      }
      if (!pages.length) throw new Error("No readable pages found. Use PNG, JPG or PDF.");

      const userMsg: Message = { id: uid(), role: "user", createdAt: now(), images: pages };
      const asst: Message = { id: uid(), role: "assistant", createdAt: now(), pages: results };
      patchChat(chatId, (c) => ({ ...c, messages: [...c.messages, userMsg, asst] }));
      setStatus(`Reading ${pages.length} page${pages.length > 1 ? "s" : ""}…`);

      // 3 pages in parallel
      let next = 0;
      const worker = async () => {
        while (next < results.length && runId.current === myRun) {
          const i = next++;
          await runPage(chatId!, asst.id, results[i], pages[i], myRun);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      if (runId.current === myRun) {
        setBusy(false);
        setStatus("");
      }
    }
  }

  function stop() {
    runId.current++;
    setBusy(false);
    setStatus("");
    if (!activeId) return;
    patchChat(activeId, (c) => ({
      ...c,
      messages: c.messages.map((m) => ({
        ...m,
        pages: m.pages?.map((p) => (p.stage === "reading" || p.stage === "translating" ? { ...p, stage: "error", error: "Stopped." } : p)),
      })),
    }));
  }

  function retry(msg: Message, r: PageResult) {
    if (!activeId || !active) return;
    const page = active.messages.flatMap((m) => m.images ?? []).find((p) => p.id === r.pageId);
    if (!page) return;
    patchPage(activeId, msg.id, r.pageId, { stage: "reading", error: undefined, verify: undefined, improved: false });
    runPage(activeId, msg.id, r, page, runId.current);
  }

  // ---------- exports ----------
  const allPages = (c: Chat) => c.messages.flatMap((m) => m.images ?? []);
  const sectionsFor = (c: Chat, withOriginal = true, withImage = false): ExportSection[] =>
    c.messages.flatMap((m) =>
      (m.pages ?? []).filter((p) => p.stage === "done").flatMap((p) => pageSections(p, allPages(c).find((x) => x.id === p.pageId), withOriginal, withImage))
    );
  const hasResults = !!active && sectionsFor(active).length > 0;

  return (
    <div
      className="flex h-full"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.relatedTarget) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {sidebar && (
        <Sidebar
          chats={chats}
          activeId={activeId}
          onNew={() => setActiveId(null)}
          onOpen={setActiveId}
          onDelete={(id) => {
            deleteChat(id);
            setChats((p) => p.filter((c) => c.id !== id));
            if (id === activeId) setActiveId(null);
          }}
          onClose={() => setSidebar(false)}
        />
      )}

      <main className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 px-3">
          {!sidebar && (
            <>
              <button onClick={() => setSidebar(true)} className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink" title="Open sidebar">
                <PanelLeftOpen size={18} />
              </button>
              <button onClick={() => setActiveId(null)} className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink" title="New document">
                <MessageSquarePlus size={18} />
              </button>
            </>
          )}
          <div className="min-w-0 truncate text-sm font-medium">{active?.title ?? ""}</div>
          {hasResults && active && (
            <div className="ml-auto">
              <Menu
                align="right"
                width={250}
                header="Download whole document"
                trigger={() => (
                  <button className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:bg-soft">
                    <Download size={14} /> Download all
                  </button>
                )}
                items={[
                  { label: "PDF: English + original", icon: <FileDown size={15} />, onClick: () => printPdf(active.title, sectionsFor(active)) },
                  { label: "PDF: English only", icon: <FileDown size={15} />, onClick: () => printPdf(active.title, sectionsFor(active, false)) },
                  { label: "PDF with page images", icon: <FileDown size={15} />, onClick: () => printPdf(active.title, sectionsFor(active, true, true), true) },
                  { label: "Word (.doc)", icon: <FileType size={15} />, onClick: () => downloadWord(active.title, sectionsFor(active)) },
                  { label: "Web page (.html)", icon: <Globe size={15} />, onClick: () => downloadHtml(active.title, sectionsFor(active, true, true)) },
                  { label: "Markdown (.md)", icon: <FileCode size={15} />, onClick: () => downloadMarkdown(active.title, sectionsFor(active)) },
                  { label: "Plain text (.txt)", icon: <FileText size={15} />, onClick: () => downloadText(active.title, sectionsFor(active)) },
                ]}
              />
            </div>
          )}
        </header>

        <div ref={scroller} className="flex-1 overflow-y-auto scroll-thin">
          {!active || active.messages.length === 0 ? (
            <EmptyState onPick={() => pickRef.current?.click()} />
          ) : (
            <div className="space-y-8 px-4 pb-10 pt-4">
              {active.messages.map((m) =>
                m.role === "user" ? (
                  <UserBubble key={m.id} m={m} onOpen={setLightbox} />
                ) : (
                  <div key={m.id} className="mx-auto max-w-5xl">
                    <div className="mb-3 flex items-center gap-2 text-sm text-muted">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-accent-ink">
                        <ScanText size={13} />
                      </span>
                      {(() => {
                        const ps = m.pages ?? [];
                        const done = ps.filter((p) => p.stage === "done").length;
                        const verified = ps.filter((p) => p.verify === "done").length;
                        const n = `${ps.length} page${ps.length > 1 ? "s" : ""}`;
                        if (done < ps.length) return `Working on ${n}… ${done} ready`;
                        if (verified < ps.length) return `${n} ready · cross-checking accuracy (${verified}/${ps.length})`;
                        return `${n} ready · all verified`;
                      })()}
                    </div>
                    <div className="space-y-5">
                      {(m.pages ?? []).map((r) => (
                        <PageCard
                          onZoom={setLightbox}
                          key={r.pageId}
                          r={r}
                          page={allPages(active).find((p) => p.id === r.pageId)}
                          title={active.title}
                          total={m.pages!.length}
                          onRetry={() => retry(m, r)}
                        />
                      ))}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>

        <Composer attachments={attachments} setAttachments={setAttachments} busy={busy} status={status} onSend={send} onStop={stop} onPickFiles={addFiles} />
        <input
          ref={pickRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />

        {dragging && (
          <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-accent bg-bg/85 backdrop-blur-sm">
            <Upload size={34} className="mb-2 text-accent" />
            <p className="text-lg font-semibold">Drop pages here</p>
            <p className="text-sm text-muted">PNG, JPG, JPEG or PDF</p>
          </div>
        )}
      </main>

      {lightbox && (
        <div onClick={() => setLightbox(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
          <button className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white">
            <X size={20} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="max-h-full max-w-full rounded-lg" />
        </div>
      )}
    </div>
  );
}

function EmptyState({ onPick }: { onPick: () => void }) {
  const steps = [
    { icon: <ScanText size={18} />, title: "Read twice", sub: "Two OCR engines read every page" },
    { icon: <ShieldCheck size={18} />, title: "Best result kept", sub: "An AI checks which reading is more accurate" },
    { icon: <Languages size={18} />, title: "English output", sub: "Translated, with the original alongside" },
  ];
  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center px-4 py-10">
      <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">Upload a document, get it in English</h1>
      <p className="mt-3 text-center text-[15px] text-muted">
        Works with <span lang="as">অসমীয়া</span>, Bengali, Hindi and other Indian languages, including tables.
      </p>
      <button
        onClick={onPick}
        className="group mt-8 flex w-full flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-line bg-panel/60 px-6 py-12 transition hover:border-accent hover:bg-accent-soft/40"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent transition group-hover:scale-105">
          <Upload size={22} />
        </div>
        <div className="text-[15px] font-medium">Drop files here, paste with ⌘V, or click to browse</div>
        <div className="text-xs text-muted">PNG · JPG · JPEG · PDF (multi-page)</div>
      </button>
      <div className="mt-4 grid w-full gap-3 sm:grid-cols-3">
        {steps.map((c, i) => (
          <div key={c.title} className="rounded-2xl border border-line bg-panel p-3.5">
            <div className="mb-2 flex items-center gap-2 text-accent">
              {c.icon}
              <span className="text-[11px] font-semibold text-muted">STEP {i + 1}</span>
            </div>
            <div className="text-sm font-medium">{c.title}</div>
            <div className="text-xs text-muted">{c.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UserBubble({ m, onOpen }: { m: Message; onOpen: (src: string) => void }) {
  const imgs = m.images ?? [];
  return (
    <div className="mx-auto flex max-w-5xl flex-col items-end gap-2">
      <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
        {imgs.slice(0, 8).map((p) => (
          <button key={p.id} onClick={() => onOpen(p.dataUrl)} className="overflow-hidden rounded-2xl border border-line bg-panel">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.dataUrl} alt={p.name} className={`${imgs.length === 1 ? "max-h-72" : "h-28 w-24 object-cover"} block`} />
          </button>
        ))}
        {imgs.length > 8 && <div className="flex h-28 w-24 items-center justify-center rounded-2xl border border-line bg-soft text-sm text-muted">+{imgs.length - 8}</div>}
      </div>
      <div className="text-[11px] text-muted">
        {imgs.length} page{imgs.length > 1 ? "s" : ""}
      </div>
    </div>
  );
}
