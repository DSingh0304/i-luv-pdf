import {
  computeCacheKey,
  getCachedResult,
  putCachedResult,
} from "../cache/result-cache";
import {
  PdfToolError,
  type InputFilePayload,
  type PdfProcessOutput,
  type ProcessProgress,
} from "../tools/types";
import {
  excelToPdf,
  htmlToPdf,
  pdfToExcel,
  pdfToJpg,
  pdfToPdfa,
  pdfToPowerpoint,
  pdfToWord,
  powerpointToPdf,
  wordToPdf,
} from "./convert";
import {
  addPageNumbers,
  addWatermark,
  cropPdf,
  editPdf,
  rotatePdf,
} from "./edit";
import {
  compressPdf,
  comparePdf,
  ocrPdf,
  protectPdf,
  redactPdf,
  repairPdf,
  signPdf,
  unlockPdf,
} from "./optimize-security";
import {
  extractPages,
  imagesToPdf,
  mergePdfs,
  organizePdf,
  removePages,
  splitPdf,
} from "./organize";

type ProcessorFn = (
  files: InputFilePayload[],
  options: Record<string, unknown>
) => Promise<PdfProcessOutput>;

const PROCESSOR_MAP: Record<string, ProcessorFn> = {
  "merge-pdf": (files) => mergePdfs(files),
  "split-pdf": splitPdf,
  "remove-pages": removePages,
  "extract-pages": extractPages,
  "organize-pdf": organizePdf,
  "scan-to-pdf": (files, opts) => imagesToPdf(files, opts, "scanned.pdf"),
  "compress-pdf": compressPdf,
  "repair-pdf": (files) => repairPdf(files),
  "ocr-pdf": ocrPdf,
  "jpg-to-pdf": (files, opts) => imagesToPdf(files, opts, "images.pdf"),
  "word-to-pdf": (files) => wordToPdf(files),
  "powerpoint-to-pdf": (files) => powerpointToPdf(files),
  "excel-to-pdf": (files) => excelToPdf(files),
  "html-to-pdf": htmlToPdf,
  "pdf-to-jpg": pdfToJpg,
  "pdf-to-word": (files) => pdfToWord(files),
  "pdf-to-powerpoint": (files) => pdfToPowerpoint(files),
  "pdf-to-excel": (files) => pdfToExcel(files),
  "pdf-to-pdfa": pdfToPdfa,
  "rotate-pdf": rotatePdf,
  "add-page-numbers": addPageNumbers,
  "add-watermark": addWatermark,
  "crop-pdf": cropPdf,
  "edit-pdf": editPdf,
  "unlock-pdf": (files) => unlockPdf(files),
  "protect-pdf": protectPdf,
  "sign-pdf": signPdf,
  "redact-pdf": redactPdf,
  "compare-pdf": (files) => comparePdf(files),
};

export async function processTool(
  slug: string,
  files: InputFilePayload[],
  options: Record<string, unknown> = {},
  onProgress?: (p: ProcessProgress) => void
): Promise<PdfProcessOutput> {
  const fn = PROCESSOR_MAP[slug];
  if (!fn) {
    throw new PdfToolError("UNKNOWN_TOOL", `Unknown PDF tool "${slug}".`);
  }

  const startedAt = performance.now();
  onProgress?.({ percent: 15, stage: "Checking local cache..." });

  const cacheKey = await computeCacheKey(
    slug,
    files.map((f) => f.bytes),
    options
  );
  const cached = await getCachedResult(cacheKey);
  if (cached) {
    onProgress?.({ percent: 100, stage: "Loaded from instant cache" });
    return {
      bytes: cached.bytes,
      fileName: cached.fileName,
      mimeType: cached.mimeType,
      summary: "Loaded instant result from local IndexedDB cache.",
      fromCache: true,
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  onProgress?.({ percent: 45, stage: `Running ${slug}...` });
  const result = await fn(files, options);
  onProgress?.({ percent: 85, stage: "Saving to local cache..." });

  await putCachedResult({
    key: cacheKey,
    bytes: result.bytes,
    fileName: result.fileName,
    mimeType: result.mimeType,
    sizeBytes: result.bytes.length,
  });

  onProgress?.({ percent: 100, stage: "Complete" });
  return {
    ...result,
    fromCache: false,
    durationMs: Math.round(performance.now() - startedAt),
  };
}
