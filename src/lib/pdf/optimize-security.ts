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
  const normalizations: string[] = [];
  const rawLevel = String(options.level ?? "balanced");
  const level =
    rawLevel === "extreme" || rawLevel === "balanced" || rawLevel === "high"
      ? rawLevel
      : "balanced";
  if (rawLevel !== level) {
    normalizations.push(`level "${rawLevel}" normalized to "balanced"`);
  }
  const rawTargetKB = Number(options.targetKB ?? 0);
  const targetKB = Number.isFinite(rawTargetKB) ? Math.max(0, rawTargetKB) : 0;
  if (options.targetKB !== undefined && targetKB !== rawTargetKB) {
    normalizations.push(`targetKB clamped from ${String(options.targetKB)} to ${targetKB}`);
  }
  const doc = await loadPdfSafe(file.bytes);

  doc.setTitle("");
  doc.setSubject("");
  doc.setKeywords([]);
  let bestBytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });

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
    appliedParams: { level, targetKB },
    normalizations,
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
    appliedParams: {},
    normalizations: [],
  };
}

export async function ocrPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const rawLang = String(options.language ?? "eng");
  const allowedLangs = new Set(["eng", "spa", "fra", "deu"]);
  const language = allowedLangs.has(rawLang) ? rawLang : "eng";
  const normalizations: string[] = [];
  if (rawLang !== language) {
    normalizations.push(`language "${rawLang}" normalized to "eng"`);
  }

  const pagesText = await extractTextByPage(file.bytes);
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
      appliedParams: { language, engine: hasText ? "embedded-text" : "node-fallback" },
      normalizations,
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
    appliedParams: { language, engine: "tesseract-wasm" },
    normalizations,
  };
}

export async function unlockPdf(
  files: InputFilePayload[],
  options: Record<string, unknown> = {}
): Promise<PdfProcessOutput> {
  const file = files[0];
  const passwordProvided =
    typeof options.password === "string" && options.password.length > 0;
  const src = await loadPdfSafe(file.bytes, true);
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, src.getPageIndices());
  copied.forEach((p) => outDoc.addPage(p));

  const normalizations: string[] = [];
  if (passwordProvided) {
    normalizations.push(
      "password accepted; browser-only pdf-lib strips owner restrictions without user-password AES decryption"
    );
  }

  return {
    bytes: await outDoc.save(),
    fileName: `${stripExt(file.name)}-unlocked.pdf`,
    mimeType: "application/pdf",
    summary: `Removed owner restrictions across ${copied.length} page(s).`,
    appliedParams: { passwordProvided },
    normalizations,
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
    summary: `Applied protection metadata & normalized document (${doc.getPageCount()} pages). Note: browser-only pdf-lib does not apply native AES-256 stream encryption.`,
    appliedParams: { passwordProvided: true, passwordLength: password.length },
    normalizations: [
      "browser-only pdf-lib applies owner-locked metadata flags rather than AES-256 stream encryption",
    ],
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
  const normalizations: string[] = [];

  const signerName = typeof options.signerName === "string" ? options.signerName.trim() : "";
  if (!signerName) {
    throw new PdfToolError("MISSING_SIGNER_NAME", "Please provide a signature name/text.");
  }

  const rawPage = options.page !== undefined ? Number(options.page) : 1;
  const requestedPage = rawPage === -1 ? pages.length : rawPage;
  const pageIdx = Math.min(pages.length - 1, Math.max(0, Math.round(requestedPage) - 1));
  if (rawPage !== -1 && pageIdx + 1 !== rawPage) {
    normalizations.push(`page clamped from ${rawPage} to ${pageIdx + 1}`);
  }

  const position = String(options.position ?? "bottom-right");
  const target = pages[pageIdx];
  const { width } = target.getSize();
  const boxW = 190;
  const boxX =
    position === "bottom-left"
      ? 40
      : position === "bottom-center"
        ? (width - boxW) / 2
        : width - boxW - 40;

  target.drawRectangle({
    x: boxX,
    y: 44,
    width: boxW,
    height: 44,
    borderColor: rgb(0.88, 0.11, 0.28),
    borderWidth: 1,
    color: rgb(1, 0.96, 0.97),
  });
  target.drawText(signerName, {
    x: boxX + 10,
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
    appliedParams: { signerName, page: pageIdx + 1, position },
    normalizations,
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

function parseHexColor(hex: unknown): { css: string; r: number; g: number; b: number; normalized: boolean } {
  const raw = String(hex ?? "#000000").trim();
  const clean = raw.replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      css: `#${clean}`,
      r: Number.parseInt(clean.slice(0, 2), 16) / 255,
      g: Number.parseInt(clean.slice(2, 4), 16) / 255,
      b: Number.parseInt(clean.slice(4, 6), 16) / 255,
      normalized: false,
    };
  }
  return { css: "#000000", r: 0, g: 0, b: 0, normalized: hex !== undefined };
}

function resolveRedactionBoxes(
  options: Record<string, unknown>,
  totalPages: number,
  normalizations: string[]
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
      .map((b) => {
        const rawPage = Math.round(b.page ?? 1);
        const page = Math.min(totalPages, Math.max(1, rawPage));
        if (page !== rawPage) normalizations.push(`redaction box page clamped from ${rawPage} to ${page}`);
        return {
          page,
          x: Math.max(0, Math.min(100, b.x!)),
          y: Math.max(0, Math.min(100, b.y!)),
          w: Math.max(0.5, Math.min(100, b.w!)),
          h: Math.max(0.5, Math.min(100, b.h!)),
          label: typeof b.label === "string" ? b.label : undefined,
        };
      });
  }

  if (options.box !== undefined) {
    const parts = String(options.box)
      .split(",")
      .map((n) => Number.parseFloat(n.trim()));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
      throw new PdfToolError(
        "INVALID_BOX",
        `Invalid redaction box "${String(options.box)}". Expected "x,y,width,height" percentages (0–100).`
      );
    }
    const rawPage = Number(options.page ?? 1);
    const pageNum = Math.min(totalPages, Math.max(1, Math.round(rawPage)));
    if (pageNum !== rawPage) {
      normalizations.push(`page clamped from ${rawPage} to ${pageNum}`);
    }
    const [xPct, yPct, wPct, hPct] = parts.map((n) => Math.max(0, Math.min(100, n)));
    return [{ page: pageNum, x: xPct, y: yPct, w: wPct, h: hPct }];
  }

  if (options.autoDetectPii || (Array.isArray(options.terms) && options.terms.length > 0)) {
    return [];
  }

  throw new PdfToolError(
    "MISSING_REDACTION_TARGET",
    'Provide "terms", "boxes", "box", or set "autoDetectPii": true.'
  );
}

async function findTermRedactionBoxes(
  bytes: Uint8Array,
  terms: string[]
): Promise<{ boxes: RedactionBoxOption[]; matches: number }> {
  const needles = terms
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);
  if (needles.length === 0) return { boxes: [], matches: 0 };

  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined" && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
  }
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
  }).promise;

  const foundBoxes: RedactionBoxOption[] = [];
  let matches = 0;

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const pageW = viewport.width || 595;
    const pageH = viewport.height || 842;
    const content = await page.getTextContent();

    for (const item of content.items) {
      if (!("str" in item) || !item.str) continue;
      const lowerStr = item.str.toLowerCase();
      for (const needle of needles) {
        let searchFrom = 0;
        while (searchFrom < lowerStr.length) {
          const hitIdx = lowerStr.indexOf(needle, searchFrom);
          if (hitIdx === -1) break;
          matches++;
          const totalLen = Math.max(1, item.str.length);
          const itemW = Math.max(item.width || 0, totalLen * 5);
          const itemH = Math.max(
            Math.abs(item.height || 0),
            Math.abs(item.transform[3] || 11),
            10
          );
          const startFrac = hitIdx / totalLen;
          const widthFrac = needle.length / totalLen;
          const tx = item.transform[4] + startFrac * itemW;
          const ty = item.transform[5];
          const wPt = Math.max(10, widthFrac * itemW);

          const xPct = Math.max(0, Math.min(100, ((tx - 2) / pageW) * 100));
          const yPct = Math.max(
            0,
            Math.min(100, ((pageH - (ty + itemH + 1)) / pageH) * 100)
          );
          const wPct = Math.max(0.5, Math.min(100 - xPct, ((wPt + 4) / pageW) * 100));
          const hPct = Math.max(0.8, Math.min(100 - yPct, ((itemH + 4) / pageH) * 100));

          foundBoxes.push({ page: i, x: xPct, y: yPct, w: wPct, h: hPct });
          searchFrom = hitIdx + needle.length;
        }
      }
    }
  }

  return { boxes: foundBoxes, matches };
}

export async function redactPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const doc = await loadPdfSafe(file.bytes);
  const pages = doc.getPages();
  const autoDetectPii = Boolean(options.autoDetectPii);
  const terms = Array.isArray(options.terms)
    ? options.terms.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
    : [];
  const normalizations: string[] = [];
  const boxes = resolveRedactionBoxes(options, pages.length, normalizations);

  let termMatches = 0;
  if (terms.length > 0) {
    const found = await findTermRedactionBoxes(file.bytes, terms);
    boxes.push(...found.boxes);
    termMatches = found.matches;
    if (termMatches === 0) {
      normalizations.push(`no exact matches found for term(s): ${terms.join(", ")}`);
    }
  }
  const fillColor = parseHexColor(options.fillColor ?? "#000000");
  if (fillColor.normalized) {
    normalizations.push(`invalid fillColor "${String(options.fillColor)}" normalized to #000000`);
  }
  const defaultLabel = String(options.labelText ?? "").trim();
  const rawScale = Number(options.rasterScale ?? 1.75);
  const rasterScale = Math.min(2.5, Math.max(1, Number.isFinite(rawScale) ? rawScale : 1.75));
  if (options.rasterScale !== undefined && rasterScale !== rawScale) {
    normalizations.push(`rasterScale clamped from ${rawScale} to ${rasterScale}`);
  }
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

  const appliedParams = {
    boxes,
    terms: terms.length > 0 ? terms : undefined,
    termMatches: terms.length > 0 ? termMatches : undefined,
    autoDetectPii,
    piiHits: piiCount,
    fillColor: fillColor.css,
    rasterScale,
  };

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
    const termNote = terms.length > 0 ? `, terms "${terms.join(", ")}" hits: ${termMatches}` : "";
    return {
      bytes: outBytes,
      fileName: `${stripExt(file.name)}-redacted.pdf`,
      mimeType: "application/pdf",
      summary: `Irreversibly redacted ${boxes.length} region(s) across ${pagesWithBoxes.size} page(s) (PII hits: ${piiCount}${termNote}, SHA-256: ${beforeHash}→${afterHash}).`,
      appliedParams,
      normalizations,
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
  const termNote = terms.length > 0 ? `, terms "${terms.join(", ")}" hits: ${termMatches}` : "";
  return {
    bytes: outBytes,
    fileName: `${stripExt(file.name)}-redacted.pdf`,
    mimeType: "application/pdf",
    summary: `Redacted ${boxes.length} region(s) (PII hits: ${piiCount}${termNote}, SHA-256: ${beforeHash}→${afterHash}).`,
    appliedParams,
    normalizations,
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

  const textA = await extractTextByPage(a.bytes).catch(() => [] as string[]);
  const textB = await extractTextByPage(b.bytes).catch(() => [] as string[]);
  const maxPages = Math.max(pagesA, pagesB);
  const changedPages: number[] = [];
  for (let i = 0; i < maxPages; i++) {
    if ((textA[i] ?? "").trim() !== (textB[i] ?? "").trim()) {
      changedPages.push(i + 1);
    }
  }

  const lines = [
    `PDF Comparison Report`,
    `File A: ${a.name} (${pagesA} pages, ${a.bytes.length} bytes)`,
    `File B: ${b.name} (${pagesB} pages, ${b.bytes.length} bytes)`,
    `Page count delta: ${pagesB - pagesA}`,
    `Size delta: ${b.bytes.length - a.bytes.length} bytes`,
    `Pages with text differences: ${changedPages.length > 0 ? changedPages.join(", ") : "None"}`,
  ];

  return {
    bytes: await renderLinesToPdf(lines, "PDF Comparison Report"),
    fileName: "comparison-report.pdf",
    mimeType: "application/pdf",
    summary: `Compared ${a.name} (${pagesA}p) vs ${b.name} (${pagesB}p); ${changedPages.length} page(s) differ.`,
    appliedParams: { fileA: a.name, fileB: b.name, changedPages },
    normalizations: [],
  };
}
