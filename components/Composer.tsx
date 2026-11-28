"use client";
import { useRef } from "react";
import { ArrowUp, FileText, Paperclip, Square, X } from "lucide-react";

export type Attachment = { id: string; file: File; url?: string };

export const ACCEPT = "image/png,image/jpeg,image/jpg,image/webp,image/*,application/pdf,.pdf,.png,.jpg,.jpeg";

export default function Composer({
  attachments,
  setAttachments,
  busy,
  status,
  onSend,
  onStop,
  onPickFiles,
}: {
  attachments: Attachment[];
  setAttachments: (a: Attachment[]) => void;
  busy: boolean;
  status?: string;
  onSend: () => void;
  onStop: () => void;
  onPickFiles: (files: File[]) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const has = attachments.length > 0;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4">
      <div className="rounded-3xl border border-line bg-panel shadow-[0_4px_24px_rgba(0,0,0,0.06)]">
        {has && (
          <div className="flex gap-2 overflow-x-auto px-3 pt-3 scroll-thin">
            {attachments.map((a) => (
              <div key={a.id} className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-line bg-soft">
                {a.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted">
                    <FileText size={20} />
                    <span className="text-[9px] font-semibold">PDF</span>
                  </div>
                )}
                <button
                  onClick={() => setAttachments(attachments.filter((x) => x.id !== a.id))}
                  className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white opacity-0 group-hover:opacity-100"
                >
                  <X size={12} />
                </button>
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/50 px-1 text-[9px] text-white">{a.file.name}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 p-2.5">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2.5 py-2 text-left text-[15px] text-muted hover:bg-soft disabled:hover:bg-transparent"
          >
            <Paperclip size={18} className="shrink-0" />
            <span className="truncate">
              {busy ? status || "Working…" : has ? `${attachments.length} file${attachments.length > 1 ? "s" : ""} ready. Add more, or press send` : "Add PNG, JPG or PDF pages…"}
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              onPickFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          {busy ? (
            <button onClick={onStop} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-bg" title="Stop">
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={onSend}
              disabled={!has}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink disabled:bg-soft disabled:text-muted"
              title="Read & translate"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted">
        Each page is read by two OCR engines, checked for accuracy, and translated to English. Verify important details against the original.
      </p>
    </div>
  );
}
