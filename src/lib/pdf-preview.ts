"use client";

export interface PdfThumb {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
}

export interface PdfPreviewResult {
  totalPages: number;
  thumbs: PdfThumb[];
}

export interface PdfPageRender {
  pageNumber: number;
  totalPages: number;
  pdfWidth: number;
  pdfHeight: number;
  dataUrl: string;
}

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined" && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
  }
  return pdfjs;
}

export async function renderPdfThumbnails(
  file: File,
  opts?: { maxPages?: number; scale?: number }
): Promise<PdfPreviewResult> {
  const maxPages = opts?.maxPages ?? 24;
  const scale = opts?.scale ?? 0.35;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdfjs = await getPdfJs();
  const doc = await pdfjs.getDocument({ data: bytes, useWorkerFetch: false }).promise;
  const count = Math.min(doc.numPages, maxPages);
  const thumbs: PdfThumb[] = [];

  for (let i = 1; i <= count; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const baseVp = page.getViewport({ scale: 1 });
    thumbs.push({
      pageNumber: i,
      width: Math.round(baseVp.width),
      height: Math.round(baseVp.height),
      dataUrl: canvas.toDataURL("image/jpeg", 0.72),
    });
  }

  return { totalPages: doc.numPages, thumbs };
}

export async function renderPdfPage(
  file: File,
  pageNumber: number,
  maxWidth = 720
): Promise<PdfPageRender> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdfjs = await getPdfJs();
  const doc = await pdfjs.getDocument({ data: bytes, useWorkerFetch: false }).promise;
  const clamped = Math.min(doc.numPages, Math.max(1, pageNumber));
  const page = await doc.getPage(clamped);
  const baseVp = page.getViewport({ scale: 1 });
  const scale = Math.min(2, maxWidth / Math.max(1, baseVp.width));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not create canvas context for PDF preview.");
  }
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;

  return {
    pageNumber: clamped,
    totalPages: doc.numPages,
    pdfWidth: baseVp.width,
    pdfHeight: baseVp.height,
    dataUrl: canvas.toDataURL("image/jpeg", 0.85),
  };
}

export interface DetectedPiiHit {
  id: string;
  page: number; // 1-based
  type: "Email" | "Phone" | "SSN" | "Card";
  value: string;
  x: number; // 0..100 %
  y: number; // 0..100 % from top
  w: number; // 0..100 %
  h: number; // 0..100 %
}

const PII_RULES: { type: DetectedPiiHit["type"]; regex: RegExp }[] = [
  { type: "Email", regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi },
  { type: "SSN", regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  { type: "Card", regex: /\b(?:\d[ -]*?){13,16}\b/g },
  {
    type: "Phone",
    regex: /\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g,
  },
];

/**
 * Scans every page of a PDF for PII text items and returns percentage bounding
 * boxes measured from the top-left of each page for 1-click redaction.
 */
export async function scanPdfPiiRegions(file: File): Promise<DetectedPiiHit[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdfjs = await getPdfJs();
  const doc = await pdfjs.getDocument({ data: bytes, useWorkerFetch: false }).promise;
  const hits: DetectedPiiHit[] = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const str = item.str;
      const tx = item.transform;
      const itemX = tx[4];
      const itemBaselineY = tx[5];
      const itemH = Math.max(8, item.height || Math.abs(tx[3]) || 12);
      const itemW = Math.max(10, item.width || str.length * itemH * 0.55);

      for (const rule of PII_RULES) {
        rule.regex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = rule.regex.exec(str)) !== null) {
          const matchText = m[0];
          const startRatio = m.index / Math.max(1, str.length);
          const lenRatio = matchText.length / Math.max(1, str.length);

          const boxX = itemX + itemW * startRatio;
          const boxW = Math.max(16, itemW * lenRatio);
          const padY = itemH * 0.2;
          const topPdfY = itemBaselineY + itemH + padY;

          const xPct = Math.max(0, Math.min(99, (boxX / vp.width) * 100));
          const yPct = Math.max(0, Math.min(99, ((vp.height - topPdfY) / vp.height) * 100));
          const wPct = Math.max(2, Math.min(100 - xPct, (boxW / vp.width) * 100 + 0.8));
          const hPct = Math.max(2, Math.min(100 - yPct, ((itemH + padY * 2.4) / vp.height) * 100));

          hits.push({
            id: `pii_${i}_${hits.length}`,
            page: i,
            type: rule.type,
            value: matchText,
            x: Math.round(xPct * 10) / 10,
            y: Math.round(yPct * 10) / 10,
            w: Math.round(wPct * 10) / 10,
            h: Math.round(hPct * 10) / 10,
          });
        }
      }
    }
  }

  return hits;
}

/**
 * Compresses a sorted array of 1-based page numbers into compact ranges like "1-3,5".
 */
export function compactPageNumbers(pages: number[]): string {
  const sorted = Array.from(new Set(pages))
    .filter((n) => Number.isInteger(n) && n >= 1)
    .sort((a, b) => a - b);
  if (sorted.length === 0) return "";

  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
      continue;
    }
    ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = curr;
    prev = curr;
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges.join(",");
}
