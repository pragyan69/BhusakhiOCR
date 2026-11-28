import { missingKey, providerError } from "@/lib/server-errors";

export const maxDuration = 60;

async function callBodhan(dataUri: string, tableFormat: string, maxTokens: number) {
  return fetch("https://api.bodhan.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.BODHAN_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "indic-ocr",
      messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: dataUri } }] }],
      table_format: tableFormat,
      max_tokens: maxTokens,
    }),
  });
}

export async function POST(req: Request) {
  if (!process.env.BODHAN_API_KEY) return missingKey("BODHAN_API_KEY");

  const form = await req.formData();
  const file = form.get("file") as File | null;
  const tableFormat = (form.get("tableFormat") as string) === "markdown" ? "markdown" : "html";
  if (!file) return Response.json({ error: "No file received" }, { status: 400 });
  if (!["image/png", "image/jpeg"].includes(file.type))
    return Response.json({ error: "Bodhan accepts PNG or JPEG only" }, { status: 400 });

  const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  const uri = `data:${file.type};base64,${b64}`;

  // max_tokens is per block. A big table can overflow and fail the page with 502,
  // so retry once with a larger budget before giving up.
  let r = await callBodhan(uri, tableFormat, 4096);
  if (r.status === 502) r = await callBodhan(uri, tableFormat, 8192);

  const data = await r.json().catch(() => ({ error: { message: `HTTP ${r.status}` } }));
  if (!r.ok) return Response.json({ error: providerError("Bodhan", r.status, data) }, { status: r.status });

  return Response.json({
    text: data.choices?.[0]?.message?.content ?? "",
    blocks: data.blocks ?? [],
    usage: data.usage,
  });
}
