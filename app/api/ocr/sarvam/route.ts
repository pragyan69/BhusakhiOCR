import { missingKey, providerError } from "@/lib/server-errors";

export const maxDuration = 60;

// Starts a Sarvam document-parse job. The browser then polls /api/ocr/sarvam/[jobId],
// so no single server request runs long enough to hit a serverless timeout.
export async function POST(req: Request) {
  if (!process.env.SARVAM_API_KEY) return missingKey("SARVAM_API_KEY");

  const form = await req.formData();
  const file = form.get("file") as File | null;
  if (!file) return Response.json({ error: "No file received" }, { status: 400 });

  const out = new FormData();
  out.append("file", file, file.name || "page.jpg");
  out.append("language", (form.get("language") as string) || "as-IN");
  out.append("output_format", "md");
  out.append("content_type", (form.get("contentType") as string) || "mixed");

  const r = await fetch("https://api.sarvam.ai/doc-ai/v1/job/parse", {
    method: "POST",
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY },
    body: out,
  });

  const data = await r.json().catch(() => ({ message: `HTTP ${r.status}` }));
  if (!r.ok) return Response.json({ error: providerError("Sarvam", r.status, data) }, { status: r.status });
  const jobId = data.job_id ?? data.jobId ?? data.id;
  if (!jobId) return Response.json({ error: "Sarvam did not return a job id", raw: data }, { status: 502 });
  return Response.json({ jobId });
}
