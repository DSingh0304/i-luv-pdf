import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { isPdfMagicBytes } from "../pdf-magic";
import { PdfToolError } from "../tools/types";

export const PAGE_DIMENSIONS: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
};

export async function loadPdfSafe(
  bytes: Uint8Array,
  ignoreEncryption = false
): Promise<PDFDocument> {
  if (!isPdfMagicBytes(bytes)) {
    throw new PdfToolError(
      "INVALID_PDF",
      "The uploaded file is not a valid PDF (missing %PDF- header)."
    );
  }
  try {
    return await PDFDocument.load(bytes, { ignoreEncryption });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("encrypt")) {
      throw new PdfToolError(
        "ENCRYPTED_PDF",
        "This PDF is password-protected. Unlock it first before editing."
      );
    }
    throw new PdfToolError(
      "CORRUPT_PDF",
      "Unable to parse this PDF. Try Repair PDF first."
    );
  }
}

/**
 * Parses specs like "1,3-5", "odd", "even", or "all" into 1-based page numbers.
 */
export function parsePageSpec(spec: string, totalPages: number): number[] {
  const cleaned = spec.trim().toLowerCase();
  if (!cleaned || cleaned === "all") {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (cleaned === "odd") {
    return Array.from({ length: totalPages }, (_, i) => i + 1).filter(
      (p) => p % 2 === 1
    );
  }
  if (cleaned === "even") {
    return Array.from({ length: totalPages }, (_, i) => i + 1).filter(
      (p) => p % 2 === 0
    );
  }

  const result: number[] = [];
  const seen = new Set<number>();

  for (const part of cleaned.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes("-")) {
      const [aStr, bStr] = token.split("-", 2);
      const start = Number.parseInt(aStr, 10);
      const end = Number.parseInt(bStr, 10);
      if (Number.isNaN(start) || Number.isNaN(end)) continue;
      const lo = Math.max(1, Math.min(start, end));
      const hi = Math.min(totalPages, Math.max(start, end));
      for (let p = lo; p <= hi; p++) {
        if (!seen.has(p)) {
          seen.add(p);
          result.push(p);
        }
      }
    } else {
      const p = Number.parseInt(token, 10);
      if (!Number.isNaN(p) && p >= 1 && p <= totalPages && !seen.has(p)) {
        seen.add(p);
        result.push(p);
      }
    }
  }

  if (result.length === 0) {
    throw new PdfToolError(
      "INVALID_PAGE_SPEC",
      `No valid pages matched "${spec}" (document has ${totalPages} pages).`
    );
  }
  return result;
}

/**
 * Renders plain text lines into a clean multi-page A4 PDF.
 */
export async function renderLinesToPdf(
  lines: string[],
  title?: string
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  if (title) doc.setTitle(title);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [width, height] = PAGE_DIMENSIONS.A4;
  const margin = 48;
  const fontSize = 10.5;
  const lineHeight = 15;

  let page = doc.addPage([width, height]);
  let y = height - margin;

  for (const rawLine of lines) {
    const safeLine = rawLine.replace(/[^\x20-\x7E]/g, " ");
    const chunks = wrapText(safeLine, 88);
    for (const chunk of chunks) {
      if (y < margin + lineHeight) {
        page = doc.addPage([width, height]);
        y = height - margin;
      }
      page.drawText(chunk, {
        x: margin,
        y,
        size: fontSize,
        font,
        color: rgb(0.08, 0.1, 0.14),
      });
      y -= lineHeight;
    }
  }

  return doc.save();
}

function wrapText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text || " "];
  const out: string[] = [];
  for (let i = 0; i < text.length; i += maxChars) {
    out.push(text.slice(i, i + maxChars));
  }
  return out;
}

export function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}

export function ensurePromiseTry(): void {
  if (typeof (Promise as { try?: unknown }).try !== "function") {
    Object.defineProperty(Promise, "try", {
      configurable: true,
      writable: true,
      value<T, A extends unknown[]>(
        fn: (...args: A) => T | PromiseLike<T>,
        ...args: A
      ): Promise<T> {
        return new Promise<T>((resolve, reject) => {
          try {
            resolve(fn(...args));
          } catch (err) {
            reject(err);
          }
        });
      },
    });
  }
}

export async function extractTextByPage(
  bytes: Uint8Array
): Promise<string[]> {
  ensurePromiseTry();
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined" && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
  }
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
  });
  const doc = await loadingTask.promise;
  const pages: string[] = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .filter(Boolean);
    pages.push(strings.join(" "));
  }
  return pages;
}
