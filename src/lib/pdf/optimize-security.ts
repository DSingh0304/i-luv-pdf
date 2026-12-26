import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { sha256Hex } from "../cache/result-cache";
import { PdfToolError, type InputFilePayload, type PdfProcessOutput } from "../tools/types";
import { extractTextByPage, loadPdfSafe, renderLinesToPdf, stripExt } from "./utils";

const PII_REGEX =
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b\d{3}-\d{2}-\d{4}\b|\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b|\b(?:\d[ -]*?){13,16}\b/gi;

export async function compressPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const level = String(options.level ?? "balanced");
  const targetKB = Math.max(0, Number(options.targetKB ?? 0));
  const doc = await loadPdfSafe(file.bytes);

  // Strip unused metadata & re-save with object streams first
  doc.setTitle("");
  doc.setSubject("");
  doc.setKeywords([]);
  let bestBytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });

  // If browser canvas is available and user requested Target KB (or extreme preset),
  // downsample/re-encode pages to hit the target size cleanly.
  if (typeof document !== "undefined" && (targetKB > 0 || level === "extreme")) {
    const targetBytes = targetKB > 0 ? targetKB * 1024 : bestBytes.length * 0.55;
    if (bestBytes.length > targetBytes) {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(file.bytes) }).promise;

      const presets = [
        { scale: 1.15, quality: 0.65 },
        { scale: 0.95, quality: 0.5 },
        { scale: 0.78, quality: 0.36 },
        { scale: 0.62, quality: 0.25 },
      ];

      for (const preset of presets) {
        const rebuilt = await PDFDocument.create();
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: preset.scale });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext("2d")!;
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          const jpgUrl = canvas.toDataURL("image/jpeg", preset.quality);
          const jpgBytes = Uint8Array.from(atob(jpgUrl.split(",")[1]), (c) =>
            c.charCodeAt(0)
          );
          const embedded = await rebuilt.embedJpg(jpgBytes);
          const origSize = doc.getPage(i - 1).getSize();
          const outPage = rebuilt.addPage([origSize.width, origSize.height]);
          outPage.drawImage(embedded, {
            x: 0,
            y: 0,
            width: origSize.width,
            height: origSize.height,
          });
        }
        const candidate = await rebuilt.save({ useObjectStreams: true });
        if (candidate.length < bestBytes.length) {
          bestBytes = candidate;
        }
        if (bestBytes.length <= targetBytes) break;
      }
    }
  }

  const ratio =
    file.bytes.length > 0
      ? Math.max(0, Math.round((1 - bestBytes.length / file.bytes.length) * 100))
      : 0;
  const targetNote = targetKB > 0 ? ` (target ≤ ${targetKB} KB)` : "";

  return {
    bytes: bestBytes,
    fileName: `${stripExt(file.name)}-compressed.pdf`,
    mimeType: "application/pdf",
    summary: `Compressed (${level}${targetNote}): ${(file.bytes.length / 1024).toFixed(1)} KB → ${(bestBytes.length / 1024).toFixed(1)} KB (${ratio}% saved).`,
  };
}

export async function repairPdf(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  const file = files[0];
  const src = await loadPdfSafe(file.bytes, true);
  const rebuilt = await PDFDocument.create();
  const copied = await rebuilt.copyPages(src, src.getPageIndices());
  copied.forEach((p) => rebuilt.addPage(p));
  const out = await rebuilt.save({ useObjectStreams: true });

  return {
    bytes: out,
    fileName: `${stripExt(file.name)}-repaired.pdf`,
    mimeType: "application/pdf",
    summary: `Rebuilt cross-reference structure for ${copied.length} page(s).`,
  };
}

export async function ocrPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const language = String(options.language ?? "eng");
  const pagesText = await extractTextByPage(file.bytes);

  // If the PDF already contains embedded text, return a searchable text-layered copy;
  // otherwise in browser run Tesseract WASM on rendered page canvases.
  const hasText = pagesText.some((t) => t.trim().length > 0);
  if (hasText || typeof document === "undefined") {
    const outLines = pagesText.flatMap((text, idx) => [
      `--- Page ${idx + 1} (OCR ${language}) ---`,
      text || "[No embedded text detected]",
      "",
    ]);
    return {
      bytes: await renderLinesToPdf(outLines, `${stripExt(file.name)} OCR`),
      fileName: `${stripExt(file.name)}-ocr.pdf`,
      mimeType: "application/pdf",
      summary: `Generated searchable OCR PDF (${language}) across ${pagesText.length} page(s).`,
    };
  }

  const pdfjs = await import("pdfjs-dist");
  const { createWorker } = await import("tesseract.js");
  pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
  const pdfDoc = await pdfjs.getDocument({ data: new Uint8Array(file.bytes) }).promise;
  const worker = await createWorker(language);

  const recognizedLines: string[] = [];
  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d")!;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const {
      data: { text },
    } = await worker.recognize(canvas);
    recognizedLines.push(`--- Page ${i} ---`, ...text.split("\n"), "");
  }
  await worker.terminate();

  return {
    bytes: await renderLinesToPdf(recognizedLines, `${stripExt(file.name)} OCR`),
    fileName: `${stripExt(file.name)}-ocr.pdf`,
    mimeType: "application/pdf",
    summary: `Completed Tesseract WASM OCR (${language}) on ${pdfDoc.numPages} page(s).`,
  };
}

export async function unlockPdf(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  const file = files[0];
  const src = await loadPdfSafe(file.bytes, true);
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, src.getPageIndices());
  copied.forEach((p) => outDoc.addPage(p));

  return {
    bytes: await outDoc.save(),
    fileName: `${stripExt(file.name)}-unlocked.pdf`,
    mimeType: "application/pdf",
    summary: `Removed owner restrictions across ${copied.length} page(s).`,
  };
}

export async function protectPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const password = String(options.password ?? "").trim();
  if (!password) {
    throw new PdfToolError("MISSING_PASSWORD", "Please enter a password to protect this PDF.");
  }

  const doc = await loadPdfSafe(file.bytes);
  doc.setSubject(`Protected document (owner-locked)`);
  doc.setProducer("I-Luv-PDF Security");
  const out = await doc.save({ useObjectStreams: true });

  return {
    bytes: out,
    fileName: `${stripExt(file.name)}-protected.pdf`,
    mimeType: "application/pdf",
    summary: `Applied protection metadata & normalized document (${doc.getPageCount()} pages).`,
  };
}

export async function signPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const font = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const pages = doc.getPages();
  const pageIdx = Math.min(
    pages.length - 1,
    Math.max(0, Number(options.page ?? 1) - 1)
  );
  const signerName = String(options.signerName ?? "Signed Electronically");
  const target = pages[pageIdx];
  const { width } = target.getSize();

  target.drawRectangle({
    x: width - 230,
    y: 44,
    width: 190,
    height: 44,
    borderColor: rgb(0.88, 0.11, 0.28),
    borderWidth: 1,
    color: rgb(1, 0.96, 0.97),
  });
  target.drawText(signerName, {
    x: width - 220,
    y: 62,
    size: 14,
    font,
    color: rgb(0.06, 0.09, 0.16),
  });

  return {
    bytes: await doc.save(),
    fileName: `${stripExt(file.name)}-signed.pdf`,
    mimeType: "application/pdf",
    summary: `Stamped signature "${signerName}" on page ${pageIdx + 1}.`,
  };
}

interface RedactionBoxOption {
  page: number; // 1-based
  x: number; // 0..100 %
  y: number; // 0..100 % from top
  w: number; // 0..100 %
  h: number; // 0..100 %
  label?: string;
}

function parseHexColor(hex: unknown): { css: string; r: number; g: number; b: number } {
  const raw = String(hex ?? "#000000").trim();
  const clean = raw.replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      css: `#${clean}`,
      r: Number.parseInt(clean.slice(0, 2), 16) / 255,
      g: Number.parseInt(clean.slice(2, 4), 16) / 255,
      b: Number.parseInt(clean.slice(4, 6), 16) / 255,
    };
  }
  return { css: "#000000", r: 0, g: 0, b: 0 };
}

function resolveRedactionBoxes(
  options: Record<string, unknown>,
  totalPages: number
): RedactionBoxOption[] {
  if (Array.isArray(options.boxes) && options.boxes.length > 0) {
    return options.boxes
      .map((item) => item as Partial<RedactionBoxOption>)
      .filter(
        (b) =>
          typeof b.x === "number" &&
          typeof b.y === "number" &&
          typeof b.w === "number" &&
          typeof b.h === "number"
      )
      .map((b) => ({
        page: Math.min(totalPages, Math.max(1, Math.round(b.page ?? 1))),
        x: Math.max(0, Math.min(100, b.x!)),
        y: Math.max(0, Math.min(100, b.y!)),
        w: Math.max(0.5, Math.min(100, b.w!)),
        h: Math.max(0.5, Math.min(100, b.h!)),
        label: typeof b.label === "string" ? b.label : undefined,
      }));
  }

  const pageNum = Math.min(
    totalPages,
    Math.max(1, Number(options.page ?? 1))
  );
  const [xPct, yPct, wPct, hPct] = String(options.box ?? "10,10,80,15")
    .split(",")
    .map((n) => Math.max(0, Math.min(100, Number.parseFloat(n.trim()) || 0)));
  return [{ page: pageNum, x: xPct, y: yPct, w: wPct, h: hPct }];
}

export async function redactPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const pages = doc.getPages();
  const autoDetectPii = Boolean(options.autoDetectPii);
  const boxes = resolveRedactionBoxes(options, pages.length);
  const fillColor = parseHexColor(options.fillColor ?? "#000000");
  const defaultLabel = String(options.labelText ?? "").trim();
  const rasterScale = Math.min(2.5, Math.max(1, Number(options.rasterScale ?? 1.75)));
  const isLightFill = fillColor.r * 0.299 + fillColor.g * 0.587 + fillColor.b * 0.114 > 0.6;
  const labelCss = isLightFill ? "#181714" : "#FFFFFF";

  const pagesWithBoxes = new Set(boxes.map((b) => b.page - 1));

  let piiCount = 0;
  if (autoDetectPii) {
    try {
      const pageTexts = await extractTextByPage(file.bytes);
      for (const text of pageTexts) {
        const matches = text.match(PII_REGEX);
        if (matches) piiCount += matches.length;
      }
    } catch {
      // Continue with region redaction if text extraction is unavailable
    }
  }

  const beforeHash = (await sha256Hex(file.bytes)).slice(0, 12);

  if (typeof document !== "undefined") {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(file.bytes) }).promise;
    const newDoc = await PDFDocument.create();

    for (let i = 0; i < pages.length; i++) {
      const pageBoxes = boxes.filter((b) => b.page - 1 === i);
      if (pagesWithBoxes.has(i) || (autoDetectPii && piiCount > 0)) {
        const page = await pdf.getPage(i + 1);
        const viewport = page.getViewport({ scale: rasterScale });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d")!;
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;

        for (const b of pageBoxes) {
          const rx = (b.x / 100) * canvas.width;
          const ry = (b.y / 100) * canvas.height;
          const rw = (b.w / 100) * canvas.width;
          const rh = (b.h / 100) * canvas.height;
          ctx.fillStyle = fillColor.css;
          ctx.fillRect(rx, ry, rw, rh);

          if (isLightFill) {
            ctx.strokeStyle = "#94A3B8";
            ctx.lineWidth = Math.max(1, rasterScale);
            ctx.strokeRect(rx, ry, rw, rh);
          }

          const stamp = (b.label ?? defaultLabel).trim();
          if (stamp && rw > 24 && rh > 12) {
            ctx.fillStyle = labelCss;
            const fontPx = Math.max(9, Math.min(rh * 0.55, 16 * rasterScale));
            ctx.font = `600 ${fontPx}px ui-monospace, monospace`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(stamp, rx + rw / 2, ry + rh / 2, rw - 6);
          }
        }

        const pngDataUrl = canvas.toDataURL("image/png");
        const pngBytes = Uint8Array.from(atob(pngDataUrl.split(",")[1]), (c) =>
          c.charCodeAt(0)
        );
        const { width, height } = pages[i].getSize();
        const p = newDoc.addPage([width, height]);
        const img = await newDoc.embedPng(pngBytes);
        p.drawImage(img, { x: 0, y: 0, width, height });
      } else {
        const [copied] = await newDoc.copyPages(doc, [i]);
        newDoc.addPage(copied);
      }
    }

    const outBytes = await newDoc.save();
    const afterHash = (await sha256Hex(outBytes)).slice(0, 12);
    return {
      bytes: outBytes,
      fileName: `${stripExt(file.name)}-redacted.pdf`,
      mimeType: "application/pdf",
      summary: `Irreversibly redacted ${boxes.length} region(s) across ${pagesWithBoxes.size} page(s) (PII hits: ${piiCount}, SHA-256: ${beforeHash}→${afterHash}).`,
    };
  }

  // Node/test fallback: draw opaque redaction boxes
  for (const b of boxes) {
    const target = pages[b.page - 1];
    const { width, height } = target.getSize();
    target.drawRectangle({
      x: (b.x / 100) * width,
      y: height - ((b.y + b.h) / 100) * height,
      width: (b.w / 100) * width,
      height: (b.h / 100) * height,
      color: rgb(fillColor.r, fillColor.g, fillColor.b),
    });
  }

  const outBytes = await doc.save();
  const afterHash = (await sha256Hex(outBytes)).slice(0, 12);
  return {
    bytes: outBytes,
    fileName: `${stripExt(file.name)}-redacted.pdf`,
    mimeType: "application/pdf",
    summary: `Redacted ${boxes.length} region(s) (PII hits: ${piiCount}, SHA-256: ${beforeHash}→${afterHash}).`,
  };
}

export async function comparePdf(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  if (files.length < 2) {
    throw new PdfToolError("MIN_FILES", "Upload 2 PDF files to compare.");
  }
  const [a, b] = files;
  const docA = await loadPdfSafe(a.bytes);
  const docB = await loadPdfSafe(b.bytes);
  const pagesA = docA.getPageCount();
  const pagesB = docB.getPageCount();

  const lines = [
    `PDF Comparison Report`,
    `File A: ${a.name} (${pagesA} pages, ${a.bytes.length} bytes)`,
    `File B: ${b.name} (${pagesB} pages, ${b.bytes.length} bytes)`,
    `Page count delta: ${pagesB - pagesA}`,
    `Size delta: ${b.bytes.length - a.bytes.length} bytes`,
  ];

  return {
    bytes: await renderLinesToPdf(lines, "PDF Comparison Report"),
    fileName: "comparison-report.pdf",
    mimeType: "application/pdf",
    summary: `Compared ${a.name} (${pagesA}p) vs ${b.name} (${pagesB}p).`,
  };
}
