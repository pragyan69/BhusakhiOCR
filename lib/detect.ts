// Guess the document language from the script of the OCR text, so the user never has to choose.
// Returns a Sarvam language code ("as-IN" etc.), or "en-IN" for Latin text.
const RANGES: [RegExp, string][] = [
  [/[ঀ-৿]/g, "bengali-script"],
  [/[ऀ-ॿ]/g, "hi-IN"],
  [/[଀-୿]/g, "od-IN"],
  [/[઀-૿]/g, "gu-IN"],
  [/[਀-੿]/g, "pa-IN"],
  [/[஀-௿]/g, "ta-IN"],
  [/[ఀ-౿]/g, "te-IN"],
  [/[ಀ-೿]/g, "kn-IN"],
  [/[ഀ-ൿ]/g, "ml-IN"],
  [/[؀-ۿ]/g, "ur-IN"],
  [/[ꯀ-꯿]/g, "mni-IN"],
  [/[A-Za-z]/g, "en-IN"],
];

export function detectLanguage(text: string): string {
  const plain = text.replace(/<[^>]+>/g, " ");
  let best = "as-IN";
  let bestCount = 0;
  for (const [re, code] of RANGES) {
    const n = plain.match(re)?.length ?? 0;
    if (n > bestCount) [best, bestCount] = [code, n];
  }
  if (bestCount === 0) return "as-IN";
  if (best === "bengali-script") {
    // ৰ (ra) and ৱ (wa) exist only in Assamese
    return /[ৰৱ]/.test(plain) ? "as-IN" : "bn-IN";
  }
  return best;
}

export const LANG_NAMES: Record<string, string> = {
  "as-IN": "Assamese", "bn-IN": "Bengali", "hi-IN": "Hindi", "od-IN": "Odia", "gu-IN": "Gujarati",
  "pa-IN": "Punjabi", "ta-IN": "Tamil", "te-IN": "Telugu", "kn-IN": "Kannada", "ml-IN": "Malayalam",
  "ur-IN": "Urdu", "mni-IN": "Manipuri", "en-IN": "English",
};
