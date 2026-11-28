import "server-only";

const KEY = () => process.env.SARVAM_API_KEY!;

// ---------- translation (sarvam-translate:v1, ≤2000 chars per request) ----------
function chunk(text: string, max = 1800): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of text.split(/\n\s*\n/)) {
    if (p.length > max) {
      if (cur) out.push(cur);
      cur = "";
      for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
      continue;
    }
    if (cur && (cur + "\n\n" + p).length > max) {
      out.push(cur);
      cur = p;
    } else cur = cur ? cur + "\n\n" + p : p;
  }
  if (cur) out.push(cur);
  return out;
}

async function translateOne(text: string, source: string) {
  const r = await fetch("https://api.sarvam.ai/translate", {
    method: "POST",
    headers: { "api-subscription-key": KEY(), "Content-Type": "application/json" },
    body: JSON.stringify({ input: text, source_language_code: source, target_language_code: "en-IN", model: "sarvam-translate:v1" }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message ?? `Sarvam translate HTTP ${r.status}`);
  return d.translated_text as string;
}

export async function translateToEnglish(text: string, source: string) {
  const parts = chunk(text);
  const out: string[] = new Array(parts.length);
  // up to 4 chunks in flight
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, parts.length) }, async () => {
      while (next < parts.length) {
        const i = next++;
        out[i] = await translateOne(parts[i], source);
      }
    })
  );
  return out.join("\n\n");
}
