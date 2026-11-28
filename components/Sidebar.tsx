"use client";
import { MessageSquarePlus, PanelLeftClose, Trash2, ScanText } from "lucide-react";
import type { Chat } from "@/lib/types";

function group(ts: number) {
  const d = new Date(ts);
  const now = new Date();
  const day = 86400000;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ts >= start) return "Today";
  if (ts >= start - day) return "Yesterday";
  if (ts >= start - 7 * day) return "Previous 7 days";
  return d.toLocaleString(undefined, { month: "long", year: "numeric" });
}

export default function Sidebar({
  chats,
  activeId,
  onNew,
  onOpen,
  onDelete,
  onClose,
}: {
  chats: Chat[];
  activeId: string | null;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const groups: Record<string, Chat[]> = {};
  for (const c of chats) (groups[group(c.updatedAt)] ??= []).push(c);

  return (
    <aside className="flex h-full w-[268px] shrink-0 flex-col border-r border-line bg-side">
      <div className="flex items-center gap-2 px-3 pb-2 pt-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-ink">
          <ScanText size={17} />
        </div>
        <div className="leading-tight">
          <div className="text-[15px] font-semibold">OCR Studio</div>
          <div className="text-[11px] text-muted">Any page → English</div>
        </div>
        <button onClick={onClose} className="ml-auto rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink" title="Close sidebar">
          <PanelLeftClose size={17} />
        </button>
      </div>

      <div className="px-3 py-2">
        <button
          onClick={onNew}
          className="flex w-full items-center gap-2 rounded-xl border border-line bg-panel px-3 py-2 text-sm font-medium hover:bg-soft"
        >
          <MessageSquarePlus size={16} /> New document
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-2 scroll-thin">
        {chats.length === 0 && <p className="px-3 py-6 text-center text-xs text-muted">Your documents will appear here.</p>}
        {Object.entries(groups).map(([g, list]) => (
          <div key={g} className="mb-2">
            <div className="px-2 pb-1 pt-3 text-[11px] font-medium text-muted">{g}</div>
            {list.map((c) => (
              <div
                key={c.id}
                onClick={() => onOpen(c.id)}
                className={`group flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm ${
                  c.id === activeId ? "bg-soft font-medium" : "hover:bg-soft/70"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`Delete "${c.title}"?`)) onDelete(c.id);
                  }}
                  className="hidden rounded p-0.5 text-muted hover:text-danger group-hover:block"
                  title="Delete"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        ))}
      </nav>

      <div className="border-t border-line px-4 py-3 text-[11px] leading-4 text-muted">
        Your documents are saved in this browser only.
      </div>
    </aside>
  );
}
