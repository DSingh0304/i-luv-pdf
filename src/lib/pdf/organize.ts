import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { PdfToolError, type InputFilePayload, type PdfProcessOutput } from "../tools/types";
import { loadPdfSafe, PAGE_DIMENSIONS, parsePageSpec, stripExt } from "./utils";

export async function mergePdfs(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  if (files.length < 2) {
    throw new PdfToolError("MIN_FILES", "Please select at least 2 PDF files to merge.");
  }
  const merged = await PDFDocument.create();
  let totalPages = 0;

  for (const file of files) {
    const src = await loadPdfSafe(file.bytes);
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    for (const page of copied) {
      merged.addPage(page);
    }
    totalPages += indices.length;
  }

  const out = await merged.save();
  return {
    bytes: out,
    fileName: "merged.pdf",
    mimeType: "application/pdf",
    summary: `Merged ${files.length} PDFs (${totalPages} total pages).`,
    appliedParams: { fileCount: files.length, files: files.map((f) => f.name) },
    normalizations: [],
  };
}

export async function splitPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const src = await loadPdfSafe(file.bytes);
  const total = src.getPageCount();
  const mode = String(options.mode ?? "every_n");
  const base = stripExt(file.name);
  const normalizations: string[] = [];

  if (mode === "ranges") {
    const rawRanges = typeof options.ranges === "string" ? options.ranges.trim() : "";
    if (!rawRanges) {
      throw new PdfToolError("MISSING_RANGES", 'Split mode "ranges" requires a non-empty "ranges" parameter (e.g. "1-3,5").');
    }
    const pages = parsePageSpec(rawRanges, total);
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(
      src,
      pages.map((p) => p - 1)
    );
    copied.forEach((p) => outDoc.addPage(p));
    return {
      bytes: await outDoc.save(),
      fileName: `${base}-split.pdf`,
      mimeType: "application/pdf",
      summary: `Extracted ${pages.length} page(s) into ${base}-split.pdf.`,
      appliedParams: { mode, ranges: rawRanges, extractedPages: pages },
      normalizations,
    };
  }

  const rawEveryN = Number(options.everyN ?? 1);
  const step = mode === "each_page" ? 1 : Math.max(1, Math.round(rawEveryN));
  if (mode === "every_n" && step !== rawEveryN) {
    normalizations.push(`everyN clamped from ${rawEveryN} to ${step}`);
  }
  const zip = new JSZip();
  let part = 1;

  for (let i = 0; i < total; i += step) {
    const chunkDoc = await PDFDocument.create();
    const indices = Array.from(
      { length: Math.min(step, total - i) },
      (_, idx) => i + idx
    );
    const copied = await chunkDoc.copyPages(src, indices);
    copied.forEach((p) => chunkDoc.addPage(p));
    zip.file(`${base}-part-${part}.pdf`, await chunkDoc.save());
    part++;
  }

  const zipBytes = await zip.generateAsync({ type: "uint8array" });
  return {
    bytes: zipBytes,
    fileName: `${base}-split.zip`,
    mimeType: "application/zip",
    summary: `Split ${total} pages into ${part - 1} PDF files (ZIP).`,
    appliedParams: { mode, everyN: step, parts: part - 1 },
    normalizations,
  };
}

export async function removePages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const src = await loadPdfSafe(file.bytes);
  const total = src.getPageCount();
  const pageSpec = typeof options.pages === "string" ? options.pages.trim() : "";
  if (!pageSpec) {
    throw new PdfToolError("MISSING_PAGES", 'Specify which page(s) to remove (e.g. "2", "1,3-4", "odd", or "even").');
  }
  const removedList = parsePageSpec(pageSpec, total);
  const toRemove = new Set(removedList);
  const keepIndices = Array.from({ length: total }, (_, i) => i + 1)
    .filter((p) => !toRemove.has(p))
    .map((p) => p - 1);

  if (keepIndices.length === 0) {
    throw new PdfToolError("EMPTY_RESULT", "Cannot remove all pages from a PDF.");
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, keepIndices);
  copied.forEach((p) => outDoc.addPage(p));

  return {
    bytes: await outDoc.save(),
    fileName: `${stripExt(file.name)}-trimmed.pdf`,
    mimeType: "application/pdf",
    summary: `Removed ${toRemove.size} page(s); ${keepIndices.length} page(s) remaining.`,
    appliedParams: { pages: pageSpec, removedPages: removedList },
    normalizations: [],
  };
}

export async function extractPages(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const src = await loadPdfSafe(file.bytes);
  const total = src.getPageCount();
  const pageSpec = typeof options.pages === "string" ? options.pages.trim() : "";
  if (!pageSpec) {
    throw new PdfToolError("MISSING_PAGES", 'Specify which page(s) to extract (e.g. "1,3-5", "odd", or "even").');
  }
  const pages = parsePageSpec(pageSpec, total);
  const asZip = Boolean(options.asZip);
  const base = stripExt(file.name);

  if (asZip) {
    const zip = new JSZip();
    for (const p of pages) {
      const single = await PDFDocument.create();
      const [copied] = await single.copyPages(src, [p - 1]);
      single.addPage(copied);
      zip.file(`${base}-page-${p}.pdf`, await single.save());
    }
    return {
      bytes: await zip.generateAsync({ type: "uint8array" }),
      fileName: `${base}-extracted.zip`,
      mimeType: "application/zip",
      summary: `Extracted ${pages.length} individual PDF page(s) into a ZIP.`,
      appliedParams: { pages: pageSpec, extractedPages: pages, asZip },
      normalizations: [],
    };
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(
    src,
    pages.map((p) => p - 1)
  );
  copied.forEach((p) => outDoc.addPage(p));

  return {
    bytes: await outDoc.save(),
    fileName: `${base}-extracted.pdf`,
    mimeType: "application/pdf",
    summary: `Extracted ${pages.length} page(s) into ${base}-extracted.pdf.`,
    appliedParams: { pages: pageSpec, extractedPages: pages, asZip },
    normalizations: [],
  };
}

export async function organizePdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const src = await loadPdfSafe(file.bytes);
  const total = src.getPageCount();
  const rawOrder = String(options.order ?? "reverse").trim().toLowerCase();

  let order: number[];
  if (rawOrder === "reverse") {
    order = Array.from({ length: total }, (_, i) => total - i);
  } else {
    const tokens = rawOrder.split(",").map((s) => s.trim()).filter(Boolean);
    if (tokens.length === 0) {
      throw new PdfToolError("INVALID_ORDER", "Provide a valid comma-separated page order or 'reverse'.");
    }
    order = [];
    const invalid: string[] = [];
    for (const token of tokens) {
      const n = Number(token);
      if (!Number.isInteger(n) || n < 1 || n > total) {
        invalid.push(token);
      } else {
        order.push(n);
      }
    }
    if (invalid.length > 0) {
      throw new PdfToolError(
        "INVALID_ORDER",
        `Invalid or out-of-range page number(s): ${invalid.join(", ")} (document has ${total} pages).`
      );
    }
  }

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(
    src,
    order.map((p) => p - 1)
  );
  copied.forEach((p) => outDoc.addPage(p));

  return {
    bytes: await outDoc.save(),
    fileName: `${stripExt(file.name)}-organized.pdf`,
    mimeType: "application/pdf",
    summary: `Reorganized document (${order.length} pages: ${order.join(",")}).`,
    appliedParams: { order: rawOrder, resolvedOrder: order },
    normalizations: [],
  };
}

export async function imagesToPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>,
  defaultName = "images.pdf"
): Promise<PdfProcessOutput> {
  if (files.length === 0) {
    throw new PdfToolError("NO_FILES", "Please upload at least one image file.");
  }
  const doc = await PDFDocument.create();
  const pageSize = String(options.pageSize ?? "A4");
  const rawMargin = Number(options.margin ?? 24);
  const margin = Number.isFinite(rawMargin) ? Math.max(0, Math.min(100, rawMargin)) : 24;
  const normalizations: string[] = [];
  if (options.margin !== undefined && margin !== rawMargin) {
    normalizations.push(`margin clamped from ${rawMargin} to ${margin}`);
  }

  for (const file of files) {
    let embedded;
    if (file.mimeType === "image/png") {
      embedded = await doc.embedPng(file.bytes);
    } else if (file.mimeType === "image/jpeg" || file.mimeType === "image/jpg") {
      embedded = await doc.embedJpg(file.bytes);
    } else {
      throw new PdfToolError(
        "UNSUPPORTED_IMAGE",
        `Image "${file.name}" must be JPEG or PNG (received "${file.mimeType || "unknown"}").`
      );
    }

    const imgW = embedded.width;
    const imgH = embedded.height;

    if (pageSize === "fit") {
      const page = doc.addPage([imgW, imgH]);
      page.drawImage(embedded, { x: 0, y: 0, width: imgW, height: imgH });
    } else {
      const [pageW, pageH] = PAGE_DIMENSIONS[pageSize] ?? PAGE_DIMENSIONS.A4;
      const page = doc.addPage([pageW, pageH]);
      const availW = Math.max(10, pageW - margin * 2);
      const availH = Math.max(10, pageH - margin * 2);
      const scale = Math.min(availW / imgW, availH / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      page.drawImage(embedded, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return {
    bytes: await doc.save(),
    fileName: defaultName,
    mimeType: "application/pdf",
    summary: `Converted ${files.length} image(s) into ${defaultName}.`,
    appliedParams: { pageSize, margin, imageCount: files.length },
    normalizations,
  };
}
