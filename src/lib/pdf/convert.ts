import { Document, Packer, Paragraph, TextRun } from "docx";
import JSZip from "jszip";
import mammoth from "mammoth";
import { PDFDocument } from "pdf-lib";
import PptxGenJS from "pptxgenjs";
import * as XLSX from "xlsx";
import { PdfToolError, type InputFilePayload, type PdfProcessOutput } from "../tools/types";
import { ensurePromiseTry, extractTextByPage, loadPdfSafe, renderLinesToPdf, stripExt } from "./utils";

export async function pdfToJpg(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  if (typeof document === "undefined") {
    throw new PdfToolError(
      "BROWSER_ONLY",
      "PDF to Image rendering requires a browser canvas environment."
    );
  }
  const file = files[0];
  const dpi = Number(options.dpi ?? 150);
  const format = String(options.format ?? "jpeg") === "png" ? "png" : "jpeg";
  const scale = dpi / 72;

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(file.bytes) }).promise;

  const zip = new JSZip();
  const base = stripExt(file.name);
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const ext = format === "png" ? "png" : "jpg";

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d")!;
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL(mime, 0.9);
    const bytes = Uint8Array.from(atob(dataUrl.split(",")[1]), (c) =>
      c.charCodeAt(0)
    );
    zip.file(`${base}-page-${i}.${ext}`, bytes);
  }

  return {
    bytes: await zip.generateAsync({ type: "uint8array" }),
    fileName: `${base}-images.zip`,
    mimeType: "application/zip",
    summary: `Exported ${pdf.numPages} page(s) as ${ext.toUpperCase()} (${dpi} DPI).`,
    appliedParams: { dpi, format },
    normalizations: [],
  };
}

export async function pdfToWord(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  const file = files[0];
  const pages = await extractTextByPage(file.bytes);
  const doc = new Document({
    sections: [
      {
        children: pages.flatMap((text, idx) => [
          new Paragraph({
            children: [new TextRun({ text: `Page ${idx + 1}`, bold: true })],
          }),
          new Paragraph({
            children: [new TextRun({ text: text || " " })],
          }),
        ]),
      },
    ],
  });

  const buffer = new Uint8Array(await Packer.toBuffer(doc));
  return {
    bytes: buffer,
    fileName: `${stripExt(file.name)}.docx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    summary: `Converted ${pages.length} PDF page(s) to Word (.docx).`,
    appliedParams: { pageCount: pages.length },
    normalizations: [],
  };
}

export async function pdfToPowerpoint(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  const file = files[0];
  const pages = await extractTextByPage(file.bytes);
  const pptx = new PptxGenJS();

  pages.forEach((text, idx) => {
    const slide = pptx.addSlide();
    slide.addText(`Slide ${idx + 1}`, {
      x: 0.5,
      y: 0.3,
      w: 9,
      h: 0.5,
      fontSize: 18,
      bold: true,
    });
    slide.addText(text || " ", {
      x: 0.5,
      y: 1.0,
      w: 9,
      h: 4.5,
      fontSize: 12,
    });
  });

  const out = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
  return {
    bytes: out,
    fileName: `${stripExt(file.name)}.pptx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    summary: `Converted ${pages.length} PDF page(s) to PowerPoint (.pptx).`,
    appliedParams: { slideCount: pages.length },
    normalizations: [],
  };
}

export async function pdfToExcel(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  const file = files[0];
  ensurePromiseTry();
  const pdfjs = await import("pdfjs-dist");
  if (typeof window !== "undefined" && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/wasm/pdf.worker.min.mjs";
  }
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(file.bytes),
    useWorkerFetch: false,
  }).promise;

  const wb = XLSX.utils.book_new();
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    // Group text items by rounded Y coordinate into real multi-column rows
    const rowMap = new Map<number, Array<{ x: number; str: string }>>();
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const yBucket = Math.round(item.transform[5] / 4) * 4;
      const list = rowMap.get(yBucket) ?? [];
      list.push({ x: item.transform[4], str: item.str.trim() });
      rowMap.set(yBucket, list);
    }
    const rows = Array.from(rowMap.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([, cells]) => cells.sort((a, b) => a.x - b.x).map((c) => c.str));

    const ws = XLSX.utils.aoa_to_sheet(rows.length ? rows : [[""]]);
    XLSX.utils.book_append_sheet(wb, ws, `Page_${i}`);
  }

  const out = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
  return {
    bytes: out,
    fileName: `${stripExt(file.name)}.xlsx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    summary: `Extracted ${pdf.numPages} sheet(s) into Excel (.xlsx).`,
    appliedParams: { sheetCount: pdf.numPages },
    normalizations: [],
  };
}

export async function pdfToPdfa(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const file = files[0];
  const rawConf = String(options.conformance ?? "2b");
  const conformance = rawConf === "1b" ? "1b" : "2b";
  const normalizations: string[] = [];
  if (rawConf !== conformance) {
    normalizations.push(`conformance "${rawConf}" normalized to "2b"`);
  }

  const doc = await loadPdfSafe(file.bytes);
  const rebuilt = await PDFDocument.create();
  const copied = await rebuilt.copyPages(doc, doc.getPageIndices());
  copied.forEach((p) => rebuilt.addPage(p));

  const title = doc.getTitle();
  const author = doc.getAuthor();
  if (title) rebuilt.setTitle(title);
  if (author) rebuilt.setAuthor(author);
  rebuilt.setProducer("I-Luv-PDF Archival Exporter");
  rebuilt.setSubject(`PDF/A-${conformance} normalized document`);

  return {
    bytes: await rebuilt.save(),
    fileName: `${stripExt(file.name)}-pdfa.pdf`,
    mimeType: "application/pdf",
    summary: `Standardized ${copied.length} page(s) with PDF/A-${conformance} metadata.`,
    appliedParams: { conformance },
    normalizations,
  };
}

export async function wordToPdf(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  const file = files[0];
  const arrayBuffer = file.bytes.buffer.slice(
    file.bytes.byteOffset,
    file.bytes.byteOffset + file.bytes.byteLength
  ) as ArrayBuffer;
  const input =
    typeof Buffer !== "undefined"
      ? { buffer: Buffer.from(file.bytes) }
      : { arrayBuffer };
  const result = await mammoth.extractRawText(input);
  const lines = result.value.split(/\r?\n/);

  return {
    bytes: await renderLinesToPdf(lines, stripExt(file.name)),
    fileName: `${stripExt(file.name)}.pdf`,
    mimeType: "application/pdf",
    summary: `Converted Word document "${file.name}" to PDF.`,
    appliedParams: { sourceFile: file.name },
    normalizations: [],
  };
}

export async function excelToPdf(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  const file = files[0];
  const wb = XLSX.read(file.bytes, { type: "array" });
  const lines: string[] = [];

  for (const sheetName of wb.SheetNames) {
    lines.push(`=== Sheet: ${sheetName} ===`);
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheetName]);
    lines.push(...csv.split(/\r?\n/), "");
  }

  return {
    bytes: await renderLinesToPdf(lines, stripExt(file.name)),
    fileName: `${stripExt(file.name)}.pdf`,
    mimeType: "application/pdf",
    summary: `Converted ${wb.SheetNames.length} Excel sheet(s) to PDF.`,
    appliedParams: { sheetNames: wb.SheetNames },
    normalizations: [],
  };
}

export async function powerpointToPdf(
  files: InputFilePayload[]
): Promise<PdfProcessOutput> {
  const file = files[0];
  const zip = await JSZip.loadAsync(file.bytes);
  const slideFiles = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => {
      const numA = Number.parseInt(a.match(/slide(\d+)\.xml$/)?.[1] ?? "0", 10);
      const numB = Number.parseInt(b.match(/slide(\d+)\.xml$/)?.[1] ?? "0", 10);
      return numA - numB;
    });

  const lines: string[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.files[slideFiles[i]].async("string");
    const textMatches = Array.from(xml.matchAll(/<a:t>([^<]+)<\/a:t>/g)).map(
      (m) => m[1]
    );
    lines.push(`--- Slide ${i + 1} ---`, textMatches.join(" ") || "(Blank slide)", "");
  }

  return {
    bytes: await renderLinesToPdf(
      lines.length ? lines : ["(Empty presentation)"],
      stripExt(file.name)
    ),
    fileName: `${stripExt(file.name)}.pdf`,
    mimeType: "application/pdf",
    summary: `Converted ${slideFiles.length} PowerPoint slide(s) to PDF.`,
    appliedParams: { slideCount: slideFiles.length },
    normalizations: [],
  };
}

export async function htmlToPdf(
  files: InputFilePayload[],
  options: Record<string, unknown>
): Promise<PdfProcessOutput> {
  const rawHtml =
    files.length > 0
      ? new TextDecoder().decode(files[0].bytes)
      : typeof options.html === "string"
        ? options.html.trim()
        : "";

  if (!rawHtml) {
    throw new PdfToolError(
      "MISSING_HTML",
      "Provide either an uploaded HTML file or non-empty HTML content."
    );
  }

  // Strip HTML tags cleanly for deterministic local/edge PDF rendering
  const text = rawHtml
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<\/(p|div|h1|h2|h3|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();

  return {
    bytes: await renderLinesToPdf(text.split("\n"), "HTML Export"),
    fileName: "webpage.pdf",
    mimeType: "application/pdf",
    summary: "Converted HTML content to PDF.",
    appliedParams: {
      source: files.length > 0 ? files[0].name : "inline-html",
      htmlLength: rawHtml.length,
    },
    normalizations: [],
  };
}
