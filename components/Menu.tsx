"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type MenuItem = { label: ReactNode; hint?: ReactNode; onClick: () => void; active?: boolean; icon?: ReactNode } | "sep";

export default function Menu({
  trigger,
  items,
  align = "left",
  up = false,
  width = 220,
  header,
}: {
  trigger: (open: boolean) => ReactNode;
  items: MenuItem[];
  align?: "left" | "right";
  up?: boolean;
  width?: number;
  header?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{trigger(open)}</div>
      {open && (
        <div
          style={{ width }}
          className={`absolute z-50 ${up ? "bottom-full mb-2" : "top-full mt-1"} ${
            align === "right" ? "right-0" : "left-0"
          } max-h-[60vh] overflow-y-auto scroll-thin rounded-xl border border-line bg-panel p-1 shadow-xl`}
        >
          {header && <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">{header}</div>}
          {items.map((it, i) =>
            it === "sep" ? (
              <div key={i} className="my-1 h-px bg-line" />
            ) : (
              <button
                key={i}
                onClick={() => {
                  it.onClick();
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-soft ${
                  it.active ? "bg-soft font-medium" : ""
                }`}
              >
                {it.icon && <span className="shrink-0 text-muted">{it.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{it.label}</span>
                  {it.hint && <span className="block text-xs text-muted">{it.hint}</span>}
                </span>
                {it.active && <span className="text-accent">✓</span>}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
