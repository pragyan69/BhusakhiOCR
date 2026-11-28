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
1. **Bodhan + Sarvam read the page at the same time** (about 3–5s).
2. **Instant result:** the text from the engine with the better track record in the admin log (Sarvam by default) is translated to English and shown, marked "Verifying accuracy…".
3. **Accuracy check, in the background:** both readings are aligned word by word. Only the places where they disagree go to **Sarvam-105B**, in parallel batches, and it decides which reading is right for each one. Score = how much of each engine's text survived those decisions.
4. If the check prefers the other engine, the page **switches to the better text automatically**, then shows "Verified ✓ NN%".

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
- The accuracy check takes 30–60s per page, but it runs in the background. Users see a result after about 3–8s.
- Bodhan automatically retries with `max_tokens: 8192` when a large table fails with 502.
- Images over 3.5 MB are compressed before upload, to stay under Vercel's 4.5 MB body limit.
# BhusakhiOCR
