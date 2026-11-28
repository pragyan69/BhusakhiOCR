// Turns provider error payloads into one readable sentence for the UI.
/* eslint-disable @typescript-eslint/no-explicit-any */
export function providerError(provider: "Bodhan" | "Sarvam", status: number, data: any): string {
  const msg: string =
    data?.error?.message ?? data?.message ?? data?.detail ?? (typeof data === "string" ? data : JSON.stringify(data));
  const code: string = data?.error?.code ?? data?.code ?? data?.error?.type ?? "";

  if (status === 402 || /insufficient.*(credit|quota)|no credits/i.test(msg) || /insufficient_quota/.test(code))
    return `${provider} account has no credits left. Top up at ${
      provider === "Sarvam" ? "dashboard.sarvam.ai" : "the Bodhan dashboard"
    } and try again.`;
  if (status === 401) return `${provider} rejected the API key (401). Check the key in .env.local / Vercel settings.`;
  if (/key_model_access_denied/.test(code) || /not allowed to access model/i.test(msg))
    return `Your ${provider} key isn't enabled for this feature (${msg.replace(/.*Tried to access /, "model: ")}). Enable it on the ${provider} dashboard.`;
  if (status === 429) return `${provider} rate limit hit. Wait a moment and retry.`;
  if (status === 413) return `The file is too large for ${provider}. Try a smaller image.`;
  return `${provider} error ${status}: ${msg}`;
}

export function missingKey(name: string) {
  return Response.json({ error: `${name} is not set on the server. Add it to .env.local (or Vercel env vars).` }, { status: 500 });
}
