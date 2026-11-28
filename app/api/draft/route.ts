import { detectLanguage, LANG_NAMES } from "@/lib/detect";
import { preferredEngine } from "@/lib/runs";
import { translateToEnglish } from "@/lib/sarvam";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const maxDuration = 60;

// Fast path: as soon as both OCR engines finish, give the user a result from the engine
// with the better track record (or the only one that worked) and translate it.
// The slower accuracy check runs in parallel in /api/verify.
export async function POST(req: Request) {
  const { bodhan, sarvam } = await req.json();
  const bOk = !!bodhan?.text?.trim();
  const sOk = !!sarvam?.text?.trim();
  if (!bOk && !sOk) return Response.json({ error: bodhan?.error || sarvam?.error || "Neither engine could read this page." }, { status: 502 });

  const engine: "bodhan" | "sarvam" = bOk && sOk ? await preferredEngine() : bOk ? "bodhan" : "sarvam";
  const text: string = engine === "bodhan" ? bodhan.text : sarvam.text;
  const language = detectLanguage(bOk ? bodhan.text : sarvam.text);

  let english: string | null = null;
  let translationError: string | null = null;
  if (language === "en-IN") english = text;
  else {
    try {
      english = await translateToEnglish(text, language);
    } catch (e: any) {
      translationError = e.message;
    }
  }
  return Response.json({ engine, text, english, translationError, language, languageName: LANG_NAMES[language] ?? language });
}
