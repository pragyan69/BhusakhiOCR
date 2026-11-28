# OCR Studio

A chat-style OCR app for Assamese and Indic documents, using **Bodhan IndicOCR** and **Sarvam Vision**.

## Run it
Double-click **`Start OCR Studio.command`**, or:
```bash
cd ~/Desktop/ocr-studio && npm run dev -- -p 3210
```
Then open http://localhost:3210

## How it works (no choices for the user)
The user only adds files: PNG, JPG/JPEG or PDF (multi-page PDFs are split into pages). Then each page goes through these steps:
1. **Bodhan IndicOCR** reads the page. The script is detected from its output (Assamese, Bengali, Hindi and so on).
2. **Sarvam Vision** reads the same page, told the detected language.
3. **Sarvam-105B** (Sarvam's best LLM) judges both transcriptions and scores each 0–100 for content accuracy. Tables are flattened first, so formatting differences don't count. If both texts are identical, the judge is skipped.
4. The better transcription is **translated to English** (sarvam-translate).
5. The user sees the English text, with the original and the page image in tabs, and can download PDF / Word / MD / TXT / HTML.

## Admin panel: http://localhost:3210/admin
Login: `ADMIN_USER` / `ADMIN_PASSWORD` from `.env.local`.
- Pages processed, average accuracy score per engine, average speed, failures, and win share (Bodhan / Tie / Sarvam).
- Every page logged: both raw outputs side by side, the judge's scores, reason and list of issues, the English shown to the user, and the page image.
- **Your verdict** buttons (Bodhan better / Sarvam better / Both bad) measure how often the AI judge agrees with a human.
- Filters: wins, ties, close calls, errors, not reviewed.
- Export **CSV** (scores and timings per page) or **JSONL dataset** (full records + images, for phase-2 fine-tuning).

Logs are stored in `./data/` (git-ignored).

## Keys
These live in `.env.local`, are read only by the server, and are never sent to the browser:
```
SARVAM_API_KEY=...
BODHAN_API_KEY=...
APP_USER=admin
APP_PASSWORD=          # empty = no login locally
ADMIN_USER=admin
ADMIN_PASSWORD=...     # always required for /admin
```

## Deploy (Vercel)
1. Push to GitHub. `.env*` is already in `.gitignore`.
2. Import the repo on vercel.com.
3. Add `SARVAM_API_KEY`, `BODHAN_API_KEY`, `APP_USER`, **`APP_PASSWORD`**, `ADMIN_USER` and **`ADMIN_PASSWORD`**. The production site refuses to serve until a password is set, so strangers can't spend your credits.

## Notes
- **Before deploying to Vercel:** its filesystem is temporary, so the admin log in `./data` would be lost. Move `lib/runs.ts` to a database or blob store first (for example Vercel Postgres or Blob).
- Judging adds about 15–40s per page. Pages run 3 at a time.
- Bodhan automatically retries with `max_tokens: 8192` when a large table fails with 502.
- Images over 3.5 MB are compressed before upload, to stay under Vercel's 4.5 MB body limit.
# BhusakhiOCR
