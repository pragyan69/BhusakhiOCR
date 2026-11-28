"use client";
import imageCompression from "browser-image-compression";

export type PreparedPage = {
  name: string;
  upload: File; // PNG/JPEG under ~3.5 MB, sent to the API
  preview: string; // dataURL stored in history
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
};

const MAX_UPLOAD = 3.5 * 1024 * 1024; // Vercel rejects bodies above ~4.5 MB

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("Could not read image"));
    img.src = src;
  });
}

async function canvasToFile(canvas: HTMLCanvasElement, name: string, type = "image/jpeg", q = 0.92) {
  const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), type, q));
  return new File([blob], name, { type });
}

async function makePreview(img: HTMLImageElement, max = 1800) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * s);
  c.height = Math.round(img.naturalHeight * s);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { dataUrl: c.toDataURL("image/jpeg", 0.85), w: c.width, h: c.height };
}

async function prepareImage(file: File, name = file.name): Promise<PreparedPage> {
  let upload = file;
  // Convert anything that isn't PNG/JPEG (webp, heic-decoded, gif…) to JPEG.
  if (!["image/png", "image/jpeg"].includes(file.type)) {
    const url = URL.createObjectURL(file);
    const img = await loadImage(url);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    upload = await canvasToFile(c, name.replace(/\.\w+$/, "") + ".jpg");
  }
  if (upload.size > MAX_UPLOAD) {
    upload = await imageCompression(upload, {
      maxSizeMB: 3.2,
      maxWidthOrHeight: 3200,
      fileType: "image/jpeg",
      initialQuality: 0.92,
      useWebWorker: true,
    });
    upload = new File([upload], name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  }
  const url = URL.createObjectURL(upload);
  const img = await loadImage(url);
  URL.revokeObjectURL(url);
  const p = await makePreview(img);
  return {
    name,
    upload,
    preview: p.dataUrl,
    width: img.naturalWidth,
    height: img.naturalHeight,
    previewWidth: p.w,
    previewHeight: p.h,
  };
}

// Neither provider is given PDFs directly here: each page is rendered to an image in the
// browser, so both models get identical input and Bodhan (PNG/JPEG only) works too.
async function pdfToPages(file: File, onProgress?: (s: string) => void): Promise<PreparedPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: PreparedPage[] = [];
  const base = file.name.replace(/\.pdf$/i, "");
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress?.(`Rendering PDF page ${i}/${doc.numPages}…`);
    const page = await doc.getPage(i);
    const v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(2.5, 2600 / Math.max(v1.width, v1.height));
    const vp = page.getViewport({ scale });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
    const f = await canvasToFile(c, `${base}-p${i}.jpg`);
    pages.push(await prepareImage(f, `${base} · page ${i}`));
  }
  return pages;
}

export async function prepareFiles(files: File[], onProgress?: (s: string) => void): Promise<PreparedPage[]> {
  const out: PreparedPage[] = [];
  for (const f of files) {
    if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) out.push(...(await pdfToPages(f, onProgress)));
    else if (f.type.startsWith("image/")) {
      onProgress?.(`Preparing ${f.name}…`);
      out.push(await prepareImage(f));
    }
  }
  return out;
}
