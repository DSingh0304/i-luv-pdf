import { PDFDocument } from "pdf-lib";
import { validateToolOptions, TOOL_VERSION } from "../ai/tool-specs";
import {
  computeCacheKey,
  getCachedResult,
  putCachedResult,
  sha256Hex,
} from "../cache/result-cache";
import {
  PdfToolError,
  type InputFilePayload,
  type PdfProcessOutput,
  type ProcessExecutionContext,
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
import {
  blurRedactImage,
  compressImages,
  convertImages,
  cropImage,
  filterImages,
  resizeImages,
  rotateFlipImages,
  stripImageMetadata,
  svgToImages,
  watermarkImages,
} from "../image/processors";

type ProcessorFn = (
  files: InputFilePayload[],
  options: Record<string, unknown>
) => Promise<PdfProcessOutput>;

export const PROCESSOR_MAP: Record<string, ProcessorFn> = {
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
  "unlock-pdf": unlockPdf,
  "protect-pdf": protectPdf,
  "sign-pdf": signPdf,
  "redact-pdf": redactPdf,
  "compare-pdf": (files) => comparePdf(files),
  "image-converter": convertImages,
  "compress-image": compressImages,
  "resize-image": resizeImages,
  "crop-image": cropImage,
  "rotate-flip-image": rotateFlipImages,
  "watermark-image": watermarkImages,
  "blur-redact-image": blurRedactImage,
  "image-filters": filterImages,
  "strip-image-metadata": stripImageMetadata,
  "svg-to-image": svgToImages,
};

async function safeCountPdfPages(bytes: Uint8Array, mimeType: string): Promise<number> {
  if (mimeType !== "application/pdf") return 0;
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return doc.getPageCount();
  } catch {
    return 0;
  }
}

export async function processTool(
  slug: string,
  files: InputFilePayload[],
  options: Record<string, unknown> = {},
  onProgress?: (p: ProcessProgress) => void,
  context?: ProcessExecutionContext
): Promise<PdfProcessOutput> {
  const fn = PROCESSOR_MAP[slug];
  if (!fn) {
    throw new PdfToolError("UNKNOWN_TOOL", `Unknown PDF tool "${slug}".`);
  }

  // Strict schema validation when invoked by the AI orchestrator (rejects unknown keys!)
  if (context?.strictValidation) {
    const check = validateToolOptions(slug, options);
    if (!check.ok) {
      throw new PdfToolError("VALIDATION_ERROR", check.error);
    }
    options = check.data;
  }

  const startedAt = performance.now();
  const sizeBefore = files.reduce((sum, f) => sum + f.bytes.length, 0);
  const inputHashes = await Promise.all(files.map((f) => sha256Hex(f.bytes)));
  const inputSha256 = inputHashes.join("|");
  const pagesBefore =
    files.length === 1
      ? await safeCountPdfPages(files[0].bytes, files[0].mimeType)
      : (
          await Promise.all(
            files.map((f) => safeCountPdfPages(f.bytes, f.mimeType))
          )
        ).reduce((s, n) => s + n, 0);

  onProgress?.({ percent: 15, stage: "Checking local cache..." });

  const cacheKey = await computeCacheKey(
    slug,
    files.map((f) => f.bytes),
    options
  );
  const cached = await getCachedResult(cacheKey);
  if (cached) {
    const outputSha256 = cached.sha256 ?? (await sha256Hex(cached.bytes));
    const pagesAfter =
      cached.pagesAfter ?? (await safeCountPdfPages(cached.bytes, cached.mimeType));
    onProgress?.({ percent: 100, stage: "Loaded from instant cache" });
    return {
      bytes: cached.bytes,
      fileName: cached.fileName,
      mimeType: cached.mimeType,
      summary: cached.summary ?? "Loaded instant result from local IndexedDB cache.",
      fromCache: true,
      durationMs: Math.round(performance.now() - startedAt),
      toolSlug: slug,
      toolVersion: TOOL_VERSION,
      inputArtifactIds: context?.inputArtifactIds,
      outputArtifactId: context?.outputArtifactId,
      inputSha256,
      sha256: outputSha256,
      appliedParams: cached.appliedParams ?? options,
      normalizations: cached.normalizations ?? [],
      pagesBefore,
      pagesAfter,
      sizeBefore,
      sizeAfter: cached.bytes.length,
    };
  }

  onProgress?.({ percent: 45, stage: `Running ${slug}...` });
  const result = await fn(files, options);
  onProgress?.({ percent: 85, stage: "Verifying output & caching..." });

  const outputSha256 = await sha256Hex(result.bytes);
  const pagesAfter = await safeCountPdfPages(result.bytes, result.mimeType);

  await putCachedResult({
    key: cacheKey,
    bytes: result.bytes,
    fileName: result.fileName,
    mimeType: result.mimeType,
    sizeBytes: result.bytes.length,
    summary: result.summary,
    appliedParams: result.appliedParams,
    normalizations: result.normalizations,
    sha256: outputSha256,
    inputSha256,
    pagesBefore,
    pagesAfter,
  });

  onProgress?.({ percent: 100, stage: "Complete" });
  return {
    ...result,
    fromCache: false,
    durationMs: Math.round(performance.now() - startedAt),
    toolSlug: slug,
    toolVersion: TOOL_VERSION,
    inputArtifactIds: context?.inputArtifactIds,
    outputArtifactId: context?.outputArtifactId,
    inputSha256,
    sha256: outputSha256,
    appliedParams: result.appliedParams ?? options,
    normalizations: result.normalizations ?? [],
    pagesBefore,
    pagesAfter,
    sizeBefore,
    sizeAfter: result.bytes.length,
  };
}
