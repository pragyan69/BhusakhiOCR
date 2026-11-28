import { missingKey, providerError } from "@/lib/server-errors";

/* eslint-disable @typescript-eslint/no-explicit-any */
const BASE = "https://api.sarvam.ai/doc-ai/v1/job";
const headers = () => ({ "api-subscription-key": process.env.SARVAM_API_KEY! });

// Sarvam result shape (verified): { documents: [{ pages: [{ image_width, image_height,
//   blocks: [{ text, layout_tag, reading_order, coordinates: {x1,y1,x2,y2}, bbox_norm }] }] }] }
// Blocks are sorted by reading_order and also returned in Bodhan's block format so the
// UI's Layout tab works for both providers. Unknown shapes fall back to collectText.
function fromDocuments(results: any) {
  const pages = (results?.documents ?? []).flatMap((d: any) => d.pages ?? []);
  if (!pages.length) return null;
  const texts: string[] = [];
  const blocks: any[] = [];
  for (const pg of pages) {
    const sorted = [...(pg.blocks ?? [])].sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0));
    texts.push(sorted.map((b) => b.text ?? "").filter((t: string) => t.trim()).join("\n\n"));
    for (const b of sorted) {
      const n = b.bbox_norm as number[] | undefined;
      blocks.push({
        order: blocks.length,
        label: String(b.layout_tag ?? "block").replace(/^./, (c: string) => c.toUpperCase()),
        type: b.layout_tag ?? "block",
        // normalised 0..1 box; the UI scales it to the page
        bbox_norm: n ?? [
          (b.coordinates?.x1 ?? 0) / (pg.image_width || 1),
          (b.coordinates?.y1 ?? 0) / (pg.image_height || 1),
          (b.coordinates?.x2 ?? 0) / (pg.image_width || 1),
          (b.coordinates?.y2 ?? 0) / (pg.image_height || 1),
        ],
        conf: b.confidence ?? 1,
        text: b.text ?? "",
      });
    }
  }
  return { text: texts.join("\n\n---\n\n"), blocks };
}

function collectText(node: any, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => collectText(n, out));
  else if (node && typeof node === "object") {
    if (typeof node.text === "string") out.push(node.text);
    for (const [k, v] of Object.entries(node)) if (k !== "text") collectText(v, out);
  }
  return out;
}

export async function GET(_req: Request, ctx: RouteContext<"/api/ocr/sarvam/[jobId]">) {
  if (!process.env.SARVAM_API_KEY) return missingKey("SARVAM_API_KEY");
  const { jobId } = await ctx.params;

  const s = await fetch(`${BASE}/${encodeURIComponent(jobId)}/status`, { headers: headers(), cache: "no-store" });
  const status = await s.json().catch(() => ({}));
  if (!s.ok) return Response.json({ error: providerError("Sarvam", s.status, status) }, { status: s.status });

  const state: string = String(status.status ?? status.job_state ?? status.state ?? "").toLowerCase();
  if (!["completed", "partially_completed", "succeeded", "success"].includes(state))
    return Response.json({ status: state || "pending" });

  const r = await fetch(`${BASE}/${encodeURIComponent(jobId)}/results`, { headers: headers(), cache: "no-store" });
  const results = await r.json().catch(() => ({}));
  if (!r.ok) return Response.json({ error: providerError("Sarvam", r.status, results) }, { status: r.status });

  const parsed = fromDocuments(results);
  const text = parsed?.text ?? collectText(results).join("\n\n");
  return Response.json({ status: state, text, blocks: parsed?.blocks ?? [], raw: results });
}
