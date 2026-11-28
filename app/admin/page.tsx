"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Download, RefreshCw, ScanText, X, AlertTriangle, ThumbsDown } from "lucide-react";
import Link from "next/link";
import Markdown from "@/components/Markdown";
import type { Run } from "@/lib/runs";
import { LANG_NAMES } from "@/lib/detect";

type Row = {
  id: string;
  createdAt: string;
  fileName: string;
  pageIndex: number;
  language: string;
  winner: "bodhan" | "sarvam";
  tie: boolean;
  method: string;
  scoreBodhan: number | null;
  scoreSarvam: number | null;
  bodhanMs: number | null;
  sarvamMs: number | null;
  bodhanError: string | null;
  sarvamError: string | null;
  translationError: string | null;
  totalMs: number;
  human: string | null;
  disagreements: number | null;
  swapped: boolean;
};

type Stats = {
  pages: number;
  files: number;
  wins: { bodhan: number; sarvam: number; tie: number };
  avgScore: { bodhan: number | null; sarvam: number | null };
  avgMs: { bodhan: number | null; sarvam: number | null; judge: number | null; total: number | null; userWait: number | null };
  failures: { bodhan: number; sarvam: number; translation: number };
  judgeMethods: { llm: number; identical: number; fallback: number; single: number; swapped: number };
  human: { reviewed: number; agree: number; agreement: number | null };
  languages: Record<string, number>;
};

type Filter = "all" | "bodhan" | "sarvam" | "tie" | "close" | "errors" | "unreviewed";

const sec = (ms: number | null | undefined) => (ms == null ? "—" : `${(ms / 1000).toFixed(1)}s`);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const BODHAN = "#2f6b4f";
const SARVAM = "#3b5bdb";

export default function Admin() {
  const [data, setData] = useState<{ stats: Stats; runs: Row[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await (await fetch("/api/admin/runs", { cache: "no-store" })).json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    load();
  }, [load]);

  const rows = useMemo(() => {
    const all = data?.runs ?? [];
    return all.filter((r) => {
      if (q && !r.fileName.toLowerCase().includes(q.toLowerCase())) return false;
      switch (filter) {
        case "bodhan":
        case "sarvam":
          return !r.tie && r.winner === filter;
        case "tie":
          return r.tie;
        case "close":
          return r.scoreBodhan != null && r.scoreSarvam != null && Math.abs(r.scoreBodhan - r.scoreSarvam) <= 5;
        case "errors":
          return !!(r.bodhanError || r.sarvamError || r.translationError);
        case "unreviewed":
          return !r.human;
        default:
          return true;
      }
    });
  }, [data, filter, q]);

  const s = data?.stats;

  return (
    <div className="h-full overflow-y-auto scroll-thin">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-5 py-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-ink">
            <ScanText size={17} />
          </div>
          <div className="leading-tight">
            <div className="text-[15px] font-semibold">OCR Studio · Admin</div>
            <div className="text-[11px] text-muted">Engine accuracy log · disagreements judged by Sarvam-105B</div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-muted hover:bg-soft hover:text-ink">
              <ArrowLeft size={14} /> App
            </Link>
            <button onClick={load} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs hover:bg-soft">
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <a href="/api/admin/export?format=csv" className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs hover:bg-soft">
              <Download size={14} /> CSV
            </a>
            <a href="/api/admin/export?format=jsonl" className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs hover:bg-soft" title="Full records with both transcriptions and page images">
              <Download size={14} /> JSONL dataset
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-5 py-5">
        {!s ? (
          <p className="py-20 text-center text-sm text-muted">Loading…</p>
        ) : s.pages === 0 ? (
          <div className="rounded-2xl border border-line bg-panel p-12 text-center">
            <p className="text-lg font-medium">No pages processed yet</p>
            <p className="mt-1 text-sm text-muted">Every page a user uploads will be logged here with both engines&apos; outputs and the judge&apos;s verdict.</p>
          </div>
        ) : (
          <>
            {/* KPI tiles */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label="Pages processed" value={s.pages.toLocaleString()} sub={`${s.files} file${s.files === 1 ? "" : "s"} · ${Object.entries(s.languages).map(([k, v]) => `${LANG_NAMES[k] ?? k} ${v}`).join(", ")}`} />
              <Tile
                label="Average accuracy score"
                value={
                  <span className="flex items-baseline gap-3">
                    <span style={{ color: BODHAN }}>{s.avgScore.bodhan ?? "—"}</span>
                    <span className="text-base text-muted">vs</span>
                    <span style={{ color: SARVAM }}>{s.avgScore.sarvam ?? "—"}</span>
                  </span>
                }
                sub={`Bodhan vs Sarvam · ${s.judgeMethods.llm} judged · ${s.judgeMethods.identical} identical · ${s.judgeMethods.swapped} swapped after check`}
              />
              <Tile label="Average time per page" value={<span className="flex items-baseline gap-3"><span style={{ color: BODHAN }}>{sec(s.avgMs.bodhan)}</span><span className="text-base text-muted">vs</span><span style={{ color: SARVAM }}>{sec(s.avgMs.sarvam)}</span></span>} sub={`User waits ${sec(s.avgMs.userWait)} · accuracy check ${sec(s.avgMs.judge)} (background)`} />
              <Tile
                label="Judge agreement with humans"
                value={s.human.agreement == null ? "—" : `${s.human.agreement}%`}
                sub={s.human.reviewed ? `${s.human.agree}/${s.human.reviewed} reviewed pages agree` : "Review pages below to measure this"}
              />
            </div>

            {/* win share */}
            <div className="rounded-2xl border border-line bg-panel p-4">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-medium">Which engine produced the better page</span>
                <span className="text-xs text-muted">
                  Failures: Bodhan {s.failures.bodhan} · Sarvam {s.failures.sarvam} · Translation {s.failures.translation}
                </span>
              </div>
              <div className="flex h-9 overflow-hidden rounded-lg text-xs font-semibold text-white">
                {(
                  [
                    ["Bodhan", s.wins.bodhan, BODHAN],
                    ["Tie", s.wins.tie, "#8a857b"],
                    ["Sarvam", s.wins.sarvam, SARVAM],
                  ] as [string, number, string][]
                )
                  .filter(([, n]) => n > 0)
                  .map(([l, n, c]) => (
                    <div key={l} className="flex min-w-[90px] items-center justify-center truncate px-2" style={{ width: `${pct(n, s.pages)}%`, background: c }}>
                      {l} {pct(n, s.pages)}% ({n})
                    </div>
                  ))}
              </div>
            </div>

            {/* table */}
            <div className="rounded-2xl border border-line bg-panel">
              <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
                {(
                  [
                    ["all", "All"],
                    ["bodhan", "Bodhan won"],
                    ["sarvam", "Sarvam won"],
                    ["tie", "Ties"],
                    ["close", "Close calls (≤5)"],
                    ["errors", "Errors"],
                    ["unreviewed", "Not reviewed"],
                  ] as [Filter, string][]
                ).map(([k, l]) => (
                  <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 text-xs ${filter === k ? "bg-ink text-bg" : "bg-soft text-muted hover:text-ink"}`}>
                    {l}
                  </button>
                ))}
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search file…" className="ml-auto w-48 rounded-lg border border-line bg-bg px-3 py-1.5 text-xs outline-none focus:border-accent" />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-muted">
                      <th className="px-3 py-2 font-medium">Page</th>
                      <th className="px-3 py-2 font-medium">When</th>
                      <th className="px-3 py-2 font-medium">Lang</th>
                      <th className="px-3 py-2 font-medium">Bodhan</th>
                      <th className="px-3 py-2 font-medium">Sarvam</th>
                      <th className="px-3 py-2 font-medium">Diffs</th>
                      <th className="px-3 py-2 font-medium">Winner</th>
                      <th className="px-3 py-2 font-medium">Human</th>
                      <th className="px-3 py-2 text-right font-medium">Check time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} onClick={() => setOpenId(r.id)} className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-soft/60">
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/api/admin/image/${r.id}`} alt="" loading="lazy" className="h-10 w-8 rounded border border-line object-cover" />
                            <div className="min-w-0">
                              <div className="max-w-[260px] truncate font-medium">{r.fileName}</div>
                              <div className="text-xs text-muted">page {r.pageIndex + 1}</div>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{new Date(r.createdAt).toLocaleString()}</td>
                        <td className="px-3 py-2 text-xs">{LANG_NAMES[r.language] ?? r.language}</td>
                        <td className="px-3 py-2"><Score v={r.scoreBodhan} err={r.bodhanError} color={BODHAN} ms={r.bodhanMs} /></td>
                        <td className="px-3 py-2"><Score v={r.scoreSarvam} err={r.sarvamError} color={SARVAM} ms={r.sarvamMs} /></td>
                        <td className="px-3 py-2 text-xs tabular-nums">{r.disagreements ?? "—"}</td>
                        <td className="px-3 py-2">
                          {r.tie ? <TieBadge /> : <Badge who={r.winner} />}
                          {r.swapped && <div className="mt-0.5 text-[10px] text-muted">swapped after check</div>}
                          {!["llm", "diff"].includes(r.method) && <div className="mt-0.5 text-[10px] text-muted">{r.method === "fallback" ? "heuristic" : r.method === "failed" ? "judge failed" : r.method === "identical" ? "identical text" : "only one ran"}</div>}
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {r.human ? (
                            r.human === r.winner || (r.tie && r.human !== "both-bad") ? <span className="flex items-center gap-1 text-accent"><Check size={13} /> agrees</span> : r.human === "both-bad" ? <span className="text-danger">both bad</span> : <span className="flex items-center gap-1 text-danger"><X size={13} /> {r.human}</span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right text-xs text-muted">{sec(r.totalMs)}</td>
                      </tr>
                    ))}
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={9} className="px-3 py-10 text-center text-sm text-muted">No pages match this filter.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>

      {openId && <Detail id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="mt-1 truncate text-[11px] text-muted" title={sub}>{sub}</div>}
    </div>
  );
}

function Score({ v, err, color, ms }: { v: number | null; err: string | null; color: string; ms: number | null }) {
  if (err) return <span className="flex items-center gap-1 text-xs text-danger" title={err}><AlertTriangle size={13} /> failed</span>;
  return (
    <div className="w-28">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold">{v ?? "—"}</span>
        <span className="text-[10px] text-muted">{sec(ms)}</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-soft">
        <div className="h-full rounded-full" style={{ width: `${v ?? 0}%`, background: color }} />
      </div>
    </div>
  );
}

function TieBadge() {
  return <span className="inline-flex items-center rounded-full bg-[#8a857b] px-2 py-0.5 text-[11px] font-semibold text-white">Tie</span>;
}

function Badge({ who }: { who: "bodhan" | "sarvam" }) {
  return (
    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: who === "bodhan" ? BODHAN : SARVAM }}>
      {who === "bodhan" ? "Bodhan" : "Sarvam"}
    </span>
  );
}

function Detail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [run, setRun] = useState<Run | null>(null);
  const [view, setView] = useState<"rendered" | "raw">("rendered");

  useEffect(() => {
    fetch(`/api/admin/runs/${id}`).then((r) => r.json()).then(setRun);
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [id, onClose]);

  async function verdict(winner: string | null) {
    const r = await fetch(`/api/admin/runs/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ winner }) });
    setRun(await r.json());
    onChanged();
  }

  const engine = (name: "bodhan" | "sarvam") => {
    if (!run) return null;
    const e = run[name];
    const score = name === "bodhan" ? run.judge.scoreBodhan : run.judge.scoreSarvam;
    const issues = name === "bodhan" ? run.judge.issuesBodhan : run.judge.issuesSarvam;
    const won = run.judge.winner === name;
    return (
      <div className={`flex min-w-0 flex-col rounded-xl border ${won ? "border-2" : "border-line"}`} style={won ? { borderColor: name === "bodhan" ? BODHAN : SARVAM } : undefined}>
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <Badge who={name} />
          {won && <span className="text-[11px] font-medium text-muted">{run.judge.tie ? "used (tie)" : "chosen"}</span>}
          <span className="ml-auto text-xs text-muted">
            score <b className="text-ink">{score ?? "—"}</b> · {sec(e.ms)} · {e.chars} chars
          </span>
        </div>
        {issues && <div className="border-b border-line bg-soft/50 px-3 py-2 text-xs text-muted"><b>Issues:</b> {issues}</div>}
        <div className="max-h-[60vh] overflow-auto p-3 scroll-thin">
          {e.error ? (
            <p className="text-sm text-danger">{e.error}</p>
          ) : view === "rendered" ? (
            <Markdown>{e.text ?? ""}</Markdown>
          ) : (
            <pre className="whitespace-pre-wrap font-mono text-[12px] leading-5">{e.text}</pre>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-[1400px] flex-col overflow-hidden bg-bg shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0">
            <div className="truncate font-semibold">{run?.fileName ?? "…"} · page {(run?.pageIndex ?? 0) + 1}</div>
            <div className="text-xs text-muted">{run && `${new Date(run.createdAt).toLocaleString()} · ${LANG_NAMES[run.language] ?? run.language} · ${run.image.width}×${run.image.height}px · run ${run.id}`}</div>
          </div>
          <div className="ml-auto flex items-center gap-1 rounded-lg bg-soft p-0.5 text-xs">
            {(["rendered", "raw"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} className={`rounded-md px-2.5 py-1 ${view === v ? "bg-panel shadow-sm" : "text-muted"}`}>{v === "rendered" ? "Rendered" : "Raw"}</button>
            ))}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-soft hover:text-ink"><X size={18} /></button>
        </div>

        {!run ? (
          <p className="p-10 text-center text-sm text-muted">Loading…</p>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 scroll-thin">
            {/* judge + human verdict */}
            <div className="mb-4 grid gap-3 lg:grid-cols-[1fr_auto]">
              <div className="rounded-xl border border-line bg-panel p-3.5">
                <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                  Judge verdict ({run.judge.model}, {run.judge.method}, {sec(run.judge.ms)}) {run.judge.tie ? <TieBadge /> : <Badge who={run.judge.winner} />}
                </div>
                <p className="text-sm">{run.judge.reason}</p>
              </div>
              <div className="rounded-xl border border-line bg-panel p-3.5">
                <div className="mb-2 text-xs text-muted">Your verdict: which reading is actually better?</div>
                <div className="flex flex-wrap gap-2">
                  {(["bodhan", "sarvam"] as const).map((w) => (
                    <button
                      key={w}
                      onClick={() => verdict(w)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${run.human?.winner === w ? "text-white" : "border-line hover:bg-soft"}`}
                      style={run.human?.winner === w ? { background: w === "bodhan" ? BODHAN : SARVAM, borderColor: "transparent" } : undefined}
                    >
                      {w === "bodhan" ? "Bodhan" : "Sarvam"} is better
                    </button>
                  ))}
                  <button onClick={() => verdict("both-bad")} className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs ${run.human?.winner === "both-bad" ? "border-danger text-danger" : "border-line hover:bg-soft"}`}>
                    <ThumbsDown size={12} /> Both bad
                  </button>
                  {run.human && <button onClick={() => verdict(null)} className="px-2 text-xs text-muted hover:text-ink">clear</button>}
                </div>
              </div>
            </div>

            {run.judge.hunks && run.judge.hunks.length > 0 && (
              <div className="mb-4 rounded-xl border border-line bg-panel">
                <div className="flex items-center gap-3 border-b border-line px-3 py-2 text-xs text-muted">
                  <span className="font-medium text-ink">Where the engines disagree ({run.judge.hunks.length})</span>
                  {run.draft && (
                    <span>
                      User first saw <b>{run.draft.engine}</b>
                      {run.draft.changedAfterJudge ? ", then it was swapped after the check" : ", and it was kept"}
                    </span>
                  )}
                </div>
                <div className="max-h-[320px] overflow-auto scroll-thin">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wide text-muted">
                        <th className="w-8 px-3 py-1.5 font-medium">#</th>
                        <th className="px-3 py-1.5 font-medium">Context</th>
                        <th className="px-3 py-1.5 font-medium" style={{ color: BODHAN }}>Bodhan read</th>
                        <th className="px-3 py-1.5 font-medium" style={{ color: SARVAM }}>Sarvam read</th>
                        <th className="px-3 py-1.5 font-medium">Judge</th>
                      </tr>
                    </thead>
                    <tbody>
                      {run.judge.hunks.map((h, i) => {
                        const pick = (who: "bodhan" | "sarvam") =>
                          h.verdict === who ? "bg-accent-soft font-medium" : h.verdict === "none" || (h.verdict !== "same" && h.verdict !== "unknown") ? "line-through decoration-danger/60 text-muted" : "";
                        return (
                          <tr key={i} className="border-t border-line/60 align-top">
                            <td className="px-3 py-1.5 text-muted">{i + 1}</td>
                            <td className="max-w-[260px] px-3 py-1.5 text-xs text-muted">…{h.before} ▢ {h.after}…</td>
                            <td className={`px-3 py-1.5 ${pick("bodhan")}`}>{h.bodhan || <i className="text-muted">(missing)</i>}</td>
                            <td className={`px-3 py-1.5 ${pick("sarvam")}`}>{h.sarvam || <i className="text-muted">(missing)</i>}</td>
                            <td className="px-3 py-1.5 text-xs">
                              {h.verdict === "bodhan" || h.verdict === "sarvam" ? <Badge who={h.verdict} /> : <span className="text-muted">{h.verdict === "none" ? "both wrong" : h.verdict}</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <div className="rounded-xl border border-line bg-panel p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/admin/image/${run.id}`} alt="page" className="w-full rounded-lg" />
              </div>
              {engine("bodhan")}
              {engine("sarvam")}
            </div>

            <div className="mt-4 rounded-xl border border-line bg-panel">
              <div className="border-b border-line px-3 py-2 text-xs text-muted">
                English translation shown to the user (from the {run.judge.winner === "bodhan" ? "Bodhan" : "Sarvam"} text · {sec(run.translation.ms)})
              </div>
              <div className="p-3">
                {run.translation.error ? <p className="text-sm text-danger">{run.translation.error}</p> : <Markdown>{run.translation.text ?? ""}</Markdown>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
