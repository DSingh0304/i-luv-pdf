import { z } from "zod";
import { TOOL_CATALOG } from "../tools/registry";

export const TOOL_VERSION = "1.0.0";

const PAGE_SPEC_REGEX =
  /^(?:all|odd|even|\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)$/i;

const HEX_COLOR_REGEX = /^#?[0-9a-fA-F]{6}$/;

const pageSpecString = z
  .string()
  .trim()
  .min(1, "Page specification cannot be empty.")
  .refine((v) => PAGE_SPEC_REGEX.test(v), {
    message: 'Use "all", "odd", "even", or page ranges like "1,3-5".',
  });

const redactionBoxSchema = z
  .object({
    page: z.number().int().min(1),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    w: z.number().positive().max(100),
    h: z.number().positive().max(100),
    label: z.string().max(80).optional(),
  })
  .strict();

export const TOOL_OPTION_SCHEMAS: Record<string, z.ZodType<Record<string, unknown>>> = {
  "merge-pdf": z.object({}).strict(),

  "split-pdf": z
    .object({
      mode: z.enum(["every_n", "each_page", "ranges"]),
      everyN: z.number().int().min(1).max(500).optional(),
      ranges: pageSpecString.optional(),
    })
    .strict()
    .superRefine((val, ctx) => {
      if (val.mode === "ranges" && !val.ranges) {
        ctx.addIssue({
          code: "custom",
          path: ["ranges"],
          message: 'When mode is "ranges", a page range like "1-3,5" is required.',
        });
      }
      if (val.mode === "every_n" && val.everyN === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["everyN"],
          message: 'When mode is "every_n", everyN (positive integer) is required.',
        });
      }
    }),

  "remove-pages": z
    .object({
      pages: pageSpecString,
    })
    .strict(),

  "extract-pages": z
    .object({
      pages: pageSpecString,
      asZip: z.boolean().optional(),
    })
    .strict(),

  "organize-pdf": z
    .object({
      order: z
        .string()
        .trim()
        .min(1, "Page order is required.")
        .refine(
          (v) =>
            v.toLowerCase() === "reverse" ||
            /^\d+(?:\s*,\s*\d+)*$/.test(v),
          { message: 'Provide "reverse" or a comma-separated page sequence like "3,1,2".' }
        ),
    })
    .strict(),

  "scan-to-pdf": z
    .object({
      pageSize: z.enum(["A4", "Letter", "fit"]).optional(),
      margin: z.number().min(0).max(100).optional(),
    })
    .strict(),

  "compress-pdf": z
    .object({
      level: z.enum(["extreme", "balanced", "high"]).optional(),
      targetKB: z.number().min(0).max(50_000).optional(),
    })
    .strict(),

  "repair-pdf": z.object({}).strict(),

  "ocr-pdf": z
    .object({
      language: z.enum(["eng", "spa", "fra", "deu"]).optional(),
    })
    .strict(),

  "jpg-to-pdf": z
    .object({
      pageSize: z.enum(["A4", "Letter", "fit"]).optional(),
      margin: z.number().min(0).max(100).optional(),
    })
    .strict(),

  "word-to-pdf": z.object({}).strict(),
  "powerpoint-to-pdf": z.object({}).strict(),
  "excel-to-pdf": z.object({}).strict(),

  "html-to-pdf": z
    .object({
      html: z.string().trim().min(1, "HTML content cannot be empty.").optional(),
    })
    .strict(),

  "pdf-to-jpg": z
    .object({
      dpi: z.union([z.literal("72"), z.literal("150"), z.literal("300"), z.literal(72), z.literal(150), z.literal(300)]).optional(),
      format: z.enum(["jpeg", "png"]).optional(),
    })
    .strict(),

  "pdf-to-word": z.object({}).strict(),
  "pdf-to-powerpoint": z.object({}).strict(),
  "pdf-to-excel": z.object({}).strict(),

  "pdf-to-pdfa": z
    .object({
      conformance: z.enum(["1b", "2b"]).optional(),
    })
    .strict(),

  "rotate-pdf": z
    .object({
      angle: z.union([
        z.literal("90"),
        z.literal("180"),
        z.literal("270"),
        z.literal(90),
        z.literal(180),
        z.literal(270),
        z.literal(-90),
      ]),
      pages: pageSpecString.optional(),
    })
    .strict(),

  "add-page-numbers": z
    .object({
      position: z
        .enum([
          "bottom-center",
          "bottom-right",
          "bottom-left",
          "top-center",
          "top-right",
          "top-left",
        ])
        .optional(),
      startAt: z.number().int().min(1).max(9999).optional(),
      format: z.string().min(1).max(60).optional(),
      pages: pageSpecString.optional(),
    })
    .strict(),

  "add-watermark": z
    .object({
      text: z.string().trim().min(1, "Watermark text cannot be empty.").max(200).optional(),
      opacity: z.number().finite().min(0.05).max(1).optional(),
      angle: z.number().finite().min(-180).max(180).optional(),
      color: z
        .string()
        .trim()
        .refine((v) => HEX_COLOR_REGEX.test(v), {
          message: "Color must be a 6-digit hex code like #D91E47.",
        })
        .optional(),
      position: z
        .enum([
          "top-left",
          "top-center",
          "top-right",
          "center-left",
          "center",
          "center-right",
          "bottom-left",
          "bottom-center",
          "bottom-right",
        ])
        .optional(),
      tiled: z.boolean().optional(),
      tileGap: z.number().finite().min(80).max(400).optional(),
      fontSize: z.number().finite().min(10).max(140).optional(),
      pages: pageSpecString.optional(),
      imageDataUrl: z.string().startsWith("data:image/").nullable().optional(),
      imageScale: z.number().finite().min(0.05).max(1.5).optional(),
    })
    .strict()
    .superRefine((val, ctx) => {
      if (!val.text && !val.imageDataUrl) {
        ctx.addIssue({
          code: "custom",
          path: ["text"],
          message: 'Watermark requires explicit "text" (verbatim user string) or "imageDataUrl".',
        });
      }
    }),

  "crop-pdf": z
    .object({
      marginPt: z.number().finite().min(0).max(200),
      pages: pageSpecString.optional(),
    })
    .strict(),

  "edit-pdf": z
    .object({
      text: z.string().trim().min(1).max(500).optional(),
      page: z.number().int().min(1).optional(),
      x: z.number().finite().min(0).optional(),
      y: z.number().finite().min(0).optional(),
      findText: z.string().min(1).max(500).optional(),
      replaceText: z.string().max(500).optional(),
    })
    .strict()
    .superRefine((val, ctx) => {
      const hasInsert = Boolean(val.text);
      const hasReplace = val.findText !== undefined && val.replaceText !== undefined;
      if (!hasInsert && !hasReplace) {
        ctx.addIssue({
          code: "custom",
          path: ["text"],
          message: 'Provide either "text" to insert or both "findText" and "replaceText".',
        });
      }
    }),

  "unlock-pdf": z
    .object({
      password: z.string().max(256).optional(),
    })
    .strict(),

  "protect-pdf": z
    .object({
      password: z.string().trim().min(1, "Password cannot be empty.").max(256),
    })
    .strict(),

  "sign-pdf": z
    .object({
      signerName: z.string().trim().min(1, "Signature text cannot be empty.").max(120),
      page: z.number().int().refine((n) => n === -1 || n >= 1, {
        message: "Page must be >= 1 or -1 for last page.",
      }).optional(),
      position: z.enum(["bottom-right", "bottom-left", "bottom-center"]).optional(),
    })
    .strict(),

  "redact-pdf": z
    .object({
      page: z.number().int().min(1).optional(),
      box: z
        .string()
        .trim()
        .refine(
          (v) => {
            const parts = v.split(",").map((p) => Number(p.trim()));
            return parts.length === 4 && parts.every((n) => Number.isFinite(n) && n >= 0 && n <= 100);
          },
          { message: 'Box must be "x,y,width,height" percentages (0–100).' }
        )
        .optional(),
      boxes: z.array(redactionBoxSchema).min(1).optional(),
      terms: z.array(z.string().trim().min(1).max(120)).min(1).max(20).optional(),
      fillColor: z
        .string()
        .trim()
        .refine((v) => HEX_COLOR_REGEX.test(v), {
          message: "fillColor must be a 6-digit hex code like #000000.",
        })
        .optional(),
      labelText: z.string().max(60).optional(),
      rasterScale: z.number().min(1).max(2.5).optional(),
      autoDetectPii: z.boolean().optional(),
    })
    .strict()
    .superRefine((val, ctx) => {
      if (!val.boxes && !val.box && !val.terms?.length && !val.autoDetectPii) {
        ctx.addIssue({
          code: "custom",
          path: ["terms"],
          message: 'Provide "terms" (words to redact), "boxes", "box", or set "autoDetectPii": true.',
        });
      }
    }),

  "compare-pdf": z.object({}).strict(),

  "image-converter": z
    .object({
      targetFormat: z.enum(["png", "jpeg", "webp", "avif", "bmp"]).optional(),
      quality: z.number().min(10).max(100).optional(),
      background: z.string().max(20).optional(),
    })
    .strict(),

  "compress-image": z
    .object({
      quality: z.number().min(10).max(95).optional(),
      maxWidth: z.number().int().min(0).max(8000).optional(),
      outputFormat: z.enum(["auto", "jpeg", "webp"]).optional(),
    })
    .strict(),

  "resize-image": z
    .object({
      mode: z.enum(["dimensions", "percent"]).optional(),
      width: z.number().int().min(0).max(10000).optional(),
      height: z.number().int().min(0).max(10000).optional(),
      scalePercent: z.number().min(5).max(400).optional(),
      maintainAspect: z.boolean().optional(),
    })
    .strict(),

  "crop-image": z
    .object({
      xPct: z.number().min(0).max(95).optional(),
      yPct: z.number().min(0).max(95).optional(),
      wPct: z.number().min(5).max(100).optional(),
      hPct: z.number().min(5).max(100).optional(),
    })
    .strict(),

  "rotate-flip-image": z
    .object({
      angle: z.enum(["0", "90", "180", "270"]).optional(),
      flipHorizontal: z.boolean().optional(),
      flipVertical: z.boolean().optional(),
    })
    .strict(),

  "watermark-image": z
    .object({
      text: z.string().max(160).optional(),
      position: z
        .enum(["center", "bottom-right", "bottom-left", "top-right", "top-left"])
        .optional(),
      opacity: z.number().min(0.05).max(1).optional(),
      fontSize: z.number().min(10).max(200).optional(),
      color: z.string().max(20).optional(),
    })
    .strict(),

  "blur-redact-image": z
    .object({
      mode: z.enum(["pixelate", "blur", "blackout"]).optional(),
      xPct: z.number().min(0).max(95).optional(),
      yPct: z.number().min(0).max(95).optional(),
      wPct: z.number().min(2).max(100).optional(),
      hPct: z.number().min(2).max(100).optional(),
      intensity: z.number().min(4).max(48).optional(),
    })
    .strict(),

  "image-filters": z
    .object({
      brightness: z.number().min(25).max(200).optional(),
      contrast: z.number().min(25).max(200).optional(),
      saturation: z.number().min(0).max(200).optional(),
      grayscale: z.boolean().optional(),
      sepia: z.boolean().optional(),
      invert: z.boolean().optional(),
    })
    .strict(),

  "strip-image-metadata": z
    .object({
      mode: z.enum(["lossless", "reencode"]).optional(),
    })
    .strict(),

  "svg-to-image": z
    .object({
      format: z.enum(["png", "jpeg", "webp"]).optional(),
      scale: z.number().min(1).max(4).optional(),
      background: z.string().max(20).optional(),
    })
    .strict(),
};

export interface AiToolSpec {
  name: string;
  version: string;
  category: string;
  schemaHint: string;
  rule: string;
  keywords: string[];
  examples: string[];
  aliases: string[];
  phaseRank: number;
  destructive: boolean;
  schema: z.ZodType<Record<string, unknown>>;
}

export const PHASE_RANK: Record<string, number> = {
  "unlock-pdf": 5,
  "word-to-pdf": 10,
  "excel-to-pdf": 10,
  "powerpoint-to-pdf": 10,
  "jpg-to-pdf": 10,
  "html-to-pdf": 10,
  "scan-to-pdf": 10,
  "merge-pdf": 20,
  "extract-pages": 23,
  "remove-pages": 24,
  "organize-pdf": 25,
  "rotate-pdf": 28,
  "crop-pdf": 29,
  "repair-pdf": 30,
  "ocr-pdf": 31,
  "edit-pdf": 32,
  "redact-pdf": 34,
  "add-watermark": 36,
  "add-page-numbers": 38,
  "sign-pdf": 40,
  "compress-pdf": 50,
  "pdf-to-pdfa": 52,
  "pdf-to-word": 55,
  "pdf-to-excel": 55,
  "pdf-to-powerpoint": 55,
  "pdf-to-jpg": 56,
  "split-pdf": 58,
  "protect-pdf": 80,
  "compare-pdf": 90,
};

export const DESTRUCTIVE_TOOLS = new Set<string>([
  "redact-pdf",
  "remove-pages",
  "unlock-pdf",
]);

/**
 * Side-output export tools produce non-PDF downloads (.docx, .xlsx, .pptx, .zip, diff report).
 * They must fork from the active PDF without overwriting the PDF pipeline input.
 */
export const EXPORT_TOOLS = new Set<string>([
  "pdf-to-word",
  "pdf-to-excel",
  "pdf-to-powerpoint",
  "pdf-to-jpg",
  "split-pdf",
  "compare-pdf",
]);

export function isExportTool(slug: string): boolean {
  return EXPORT_TOOLS.has(slug);
}

interface ToolMetadataOverride {
  schemaHint: string;
  rule: string;
  keywords: string[];
  examples: string[];
  aliases: string[];
}

const TOOL_METADATA: Record<string, ToolMetadataOverride> = {
  "merge-pdf": {
    schemaHint: "{}",
    rule: "Combine 2+ uploaded PDFs into one PDF.",
    keywords: ["merge", "combine", "join", "concatenate", "unite", "append pdfs"],
    examples: ['"merge all pdfs"->[{"toolSlug":"merge-pdf","options":{}}]'],
    aliases: ["merge_pdfs", "merge_pdf", "combine_pdfs"],
  },
  "split-pdf": {
    schemaHint: '{"mode":"every_n"|"each_page"|"ranges","everyN":2,"ranges":"1-3,5"}',
    rule: "Split PDF into separate files. Ask user if mode/range/everyN missing.",
    keywords: ["split", "divide", "separate", "break", "chunk", "burst", "every n pages"],
    examples: ['"split every 2 pages"->[{"toolSlug":"split-pdf","options":{"mode":"every_n","everyN":2}}]'],
    aliases: ["split_pdf"],
  },
  "remove-pages": {
    schemaHint: '{"pages":"2,4-6"|"odd"|"even"}',
    rule: "Delete specified pages (destructive). Must keep at least 1 page.",
    keywords: ["remove pages", "delete pages", "drop pages", "omit pages", "cut pages"],
    examples: ['"delete page 2 and 4"->[{"toolSlug":"remove-pages","options":{"pages":"2,4"}}]'],
    aliases: ["remove_pages", "delete_pages"],
  },
  "extract-pages": {
    schemaHint: '{"pages":"1,3-5"|"odd"|"even","asZip":false}',
    rule: "Keep only specified pages, dropping all others.",
    keywords: ["extract pages", "keep only", "only want", "just want", "last page", "first page", "odd", "even"],
    examples: ['"keep last page"(7p)->[{"toolSlug":"extract-pages","options":{"pages":"7","asZip":false}}]'],
    aliases: ["extract_pages", "keep_pages"],
  },
  "organize-pdf": {
    schemaHint: '{"order":"3,1,2"|"reverse"}',
    rule: "Reorder pages into an explicit sequence or reverse.",
    keywords: ["organize", "reorder", "rearrange", "reverse", "sort", "swap pages", "backwards"],
    examples: ['"reverse pages"->[{"toolSlug":"organize-pdf","options":{"order":"reverse"}}]'],
    aliases: ["organize_pdf", "reorder_pages", "reverse_pages"],
  },
  "scan-to-pdf": {
    schemaHint: '{"pageSize":"A4"|"Letter"|"fit","margin":24}',
    rule: "Convert scanned photos into a clean PDF.",
    keywords: ["scan to pdf", "scanned photos", "camera capture"],
    examples: ['"scan photos to A4 pdf"->[{"toolSlug":"scan-to-pdf","options":{"pageSize":"A4"}}]'],
    aliases: ["scan_to_pdf"],
  },
  "compress-pdf": {
    schemaHint: '{"level":"extreme"|"balanced"|"high","targetKB":0}',
    rule: "Reduce PDF file size using preset or target KB.",
    keywords: ["compress", "shrink", "smaller", "reduce size", "optimize", "target kb"],
    examples: ['"compress balanced"->[{"toolSlug":"compress-pdf","options":{"level":"balanced"}}]'],
    aliases: ["compress_pdf"],
  },
  "repair-pdf": {
    schemaHint: "{}",
    rule: "Rebuild corrupted PDF cross-reference table.",
    keywords: ["repair", "fix pdf", "corrupt", "recover", "broken pdf"],
    examples: ['"repair pdf"->[{"toolSlug":"repair-pdf","options":{}}]'],
    aliases: ["repair_pdf"],
  },
  "ocr-pdf": {
    schemaHint: '{"language":"eng"|"spa"|"fra"|"deu"}',
    rule: "Run OCR to make scanned PDF searchable.",
    keywords: ["ocr", "searchable", "scan text", "recognize text", "tesseract"],
    examples: ['"run ocr english"->[{"toolSlug":"ocr-pdf","options":{"language":"eng"}}]'],
    aliases: ["ocr_pdf"],
  },
  "jpg-to-pdf": {
    schemaHint: '{"pageSize":"A4"|"Letter"|"fit","margin":24}',
    rule: "Convert JPG/PNG images into a PDF.",
    keywords: ["jpg to pdf", "png to pdf", "images to pdf", "photos to pdf"],
    examples: ['"convert images to A4 pdf"->[{"toolSlug":"jpg-to-pdf","options":{"pageSize":"A4"}}]'],
    aliases: ["jpg_to_pdf", "png_to_pdf", "images_to_pdf"],
  },
  "word-to-pdf": {
    schemaHint: "{}",
    rule: "Convert uploaded .docx Word file to PDF.",
    keywords: ["word to pdf", "docx to pdf", "convert word"],
    examples: ['"word to pdf"->[{"toolSlug":"word-to-pdf","options":{}}]'],
    aliases: ["word_to_pdf", "docx_to_pdf"],
  },
  "powerpoint-to-pdf": {
    schemaHint: "{}",
    rule: "Convert uploaded .pptx slides to PDF.",
    keywords: ["powerpoint to pdf", "pptx to pdf", "slides to pdf"],
    examples: ['"pptx to pdf"->[{"toolSlug":"powerpoint-to-pdf","options":{}}]'],
    aliases: ["powerpoint_to_pdf", "pptx_to_pdf"],
  },
  "excel-to-pdf": {
    schemaHint: "{}",
    rule: "Convert uploaded .xlsx spreadsheet to PDF.",
    keywords: ["excel to pdf", "xlsx to pdf", "spreadsheet to pdf"],
    examples: ['"excel to pdf"->[{"toolSlug":"excel-to-pdf","options":{}}]'],
    aliases: ["excel_to_pdf", "xlsx_to_pdf"],
  },
  "html-to-pdf": {
    schemaHint: '{"html":"<h1>Title</h1>"}',
    rule: "Convert HTML markup or uploaded HTML file to PDF.",
    keywords: ["html to pdf", "webpage to pdf", "render html"],
    examples: ['"convert html <h1>Hi</h1> to pdf"->[{"toolSlug":"html-to-pdf","options":{"html":"<h1>Hi</h1>"}}]'],
    aliases: ["html_to_pdf"],
  },
  "pdf-to-jpg": {
    schemaHint: '{"dpi":"72"|"150"|"300","format":"jpeg"|"png"}',
    rule: "Export PDF pages as JPG/PNG images in ZIP.",
    keywords: ["pdf to jpg", "pdf to png", "export images", "render pages", "jpeg", "png"],
    examples: ['"export as png 150 dpi"->[{"toolSlug":"pdf-to-jpg","options":{"dpi":"150","format":"png"}}]'],
    aliases: ["pdf_to_jpg", "pdf_to_png", "pdf_to_images"],
  },
  "pdf-to-word": {
    schemaHint: "{}",
    rule: "Export PDF text into an editable .docx Word file.",
    keywords: ["pdf to word", "docx", "word document", "editable word"],
    examples: ['"convert to word"->[{"toolSlug":"pdf-to-word","options":{}}]'],
    aliases: ["pdf_to_word", "pdf_to_docx"],
  },
  "pdf-to-powerpoint": {
    schemaHint: "{}",
    rule: "Export PDF pages to .pptx PowerPoint slides.",
    keywords: ["pdf to powerpoint", "pptx", "slides", "presentation"],
    examples: ['"convert to pptx"->[{"toolSlug":"pdf-to-powerpoint","options":{}}]'],
    aliases: ["pdf_to_powerpoint", "pdf_to_pptx"],
  },
  "pdf-to-excel": {
    schemaHint: "{}",
    rule: "Extract tables/rows from PDF into .xlsx Excel.",
    keywords: ["pdf to excel", "xlsx", "spreadsheet", "extract tables", "tables"],
    examples: ['"extract tables to excel"->[{"toolSlug":"pdf-to-excel","options":{}}]'],
    aliases: ["pdf_to_excel", "pdf_to_xlsx", "extract_tables"],
  },
  "pdf-to-pdfa": {
    schemaHint: '{"conformance":"1b"|"2b"}',
    rule: "Normalize PDF with ISO PDF/A archival metadata.",
    keywords: ["pdf/a", "pdfa", "archival", "archive"],
    examples: ['"convert to pdf/a-2b"->[{"toolSlug":"pdf-to-pdfa","options":{"conformance":"2b"}}]'],
    aliases: ["pdf_to_pdfa"],
  },
  "rotate-pdf": {
    schemaHint: '{"angle":"90"|"180"|"270","pages":"all"|"1,3"}',
    rule: "Rotate pages clockwise by 90, 180, or 270 degrees.",
    keywords: ["rotate", "turn", "orientation", "upside down", "90", "180", "270", "clockwise"],
    examples: ['"rotate page 2 90 degrees"->[{"toolSlug":"rotate-pdf","options":{"angle":"90","pages":"2"}}]'],
    aliases: ["rotate_pdf"],
  },
  "add-page-numbers": {
    schemaHint: '{"position":"bottom-center"|"bottom-right"|"top-right","startAt":1,"format":"{n}","pages":"all"}',
    rule: "Stamp page numbers across PDF pages.",
    keywords: ["page number", "number pages", "pagination", "numbering"],
    examples: ['"add page numbers bottom right"->[{"toolSlug":"add-page-numbers","options":{"position":"bottom-right","startAt":1}}]'],
    aliases: ["add_page_numbers", "page_numbers"],
  },
  "add-watermark": {
    schemaHint: '{"text":"EXACT_USER_TEXT","opacity":0.25,"angle":35,"color":"#D91E47","position":"center","tiled":false,"pages":"all"}',
    rule: 'Overlay/mark/stamp text watermark. Use exact key "text" with VERBATIM user string. NEVER invent CONFIDENTIAL.',
    keywords: [
      "watermark", "mark", "mark as", "label", "tag", "stamp", "seal", "badge",
      "stamp text", "overlay", "diagonal text", "confidential", "draft", "official",
      "government", "copy", "internal",
    ],
    examples: [
      '"watermark with 24429"->[{"toolSlug":"add-watermark","options":{"text":"24429","opacity":0.25}}]',
      '"mark this as government"->[{"toolSlug":"add-watermark","options":{"text":"government","opacity":0.25}}]',
    ],
    aliases: ["add_watermark", "watermark_pdf", "watermark", "stamp_pdf", "label_pdf"],
  },
  "crop-pdf": {
    schemaHint: '{"marginPt":36,"pages":"all"}',
    rule: "Trim margins from PDF pages by points.",
    keywords: ["crop", "trim margins", "cut borders", "margins"],
    examples: ['"crop 20pt margins"->[{"toolSlug":"crop-pdf","options":{"marginPt":20}}]'],
    aliases: ["crop_pdf"],
  },
  "edit-pdf": {
    schemaHint: '{"text":"str","page":1,"x":50,"y":740} OR {"findText":"old","replaceText":"new"}',
    rule: "Insert text at coordinates OR replace existing findText with replaceText verbatim.",
    keywords: ["edit pdf", "replace text", "change text", "insert text", "annotate", "fix typo", "correct date"],
    examples: ['"replace Draft with Final"->[{"toolSlug":"edit-pdf","options":{"findText":"Draft","replaceText":"Final"}}]'],
    aliases: ["edit_pdf", "replace_text"],
  },
  "unlock-pdf": {
    schemaHint: '{"password":"str"}',
    rule: "Remove owner restrictions or decrypt PDF (destructive).",
    keywords: ["unlock", "decrypt", "remove password", "unprotect"],
    examples: ['"unlock with pass123"->[{"toolSlug":"unlock-pdf","options":{"password":"pass123"}}]'],
    aliases: ["unlock_pdf", "decrypt_pdf"],
  },
  "protect-pdf": {
    schemaHint: '{"password":"EXACT_USER_PASSWORD"}',
    rule: 'Apply protection using exact user-supplied "password". Ask if missing.',
    keywords: ["protect", "encrypt", "password protect", "lock pdf", "secure"],
    examples: ['"protect with 29092005"->[{"toolSlug":"protect-pdf","options":{"password":"29092005"}}]'],
    aliases: ["protect_pdf", "encrypt_pdf"],
  },
  "sign-pdf": {
    schemaHint: '{"signerName":"EXACT_NAME","page":1,"position":"bottom-right"}',
    rule: "Stamp visual signature text onto a PDF page (-1 = last page).",
    keywords: ["sign", "signature", "autograph", "signed by"],
    examples: ['"sign last page as Alex"->[{"toolSlug":"sign-pdf","options":{"signerName":"Alex","page":-1}}]'],
    aliases: ["sign_pdf"],
  },
  "redact-pdf": {
    schemaHint: '{"terms":["word"],"page":1,"box":"x,y,w,h","autoDetectPii":true}',
    rule: "Irreversibly redact exact terms/words, regions, or PII (destructive).",
    keywords: ["redact", "censor", "black out", "pii", "email", "ssn", "phone", "remove sensitive", "word"],
    examples: ['"redact word recursion"->[{"toolSlug":"redact-pdf","options":{"terms":["recursion"]}}]'],
    aliases: ["redact_pdf"],
  },
  "compare-pdf": {
    schemaHint: "{}",
    rule: "Compare 2 uploaded PDFs and generate a diff report.",
    keywords: ["compare", "diff", "difference", "changes between"],
    examples: ['"compare the two pdfs"->[{"toolSlug":"compare-pdf","options":{}}]'],
    aliases: ["compare_pdf", "diff_pdf"],
  },
  "image-converter": {
    schemaHint: '{"targetFormat":"webp"|"png"|"jpeg"|"avif"|"bmp","quality":88}',
    rule: "Convert images between PNG, JPG, WebP, AVIF, and BMP.",
    keywords: ["convert image", "png to jpg", "jpg to webp", "webp to png", "avif"],
    examples: [],
    aliases: ["convert_image"],
  },
  "compress-image": {
    schemaHint: '{"quality":75,"maxWidth":0,"outputFormat":"auto"}',
    rule: "Compress images to reduce file size.",
    keywords: ["compress image", "shrink image", "reduce image size"],
    examples: [],
    aliases: ["compress_image"],
  },
  "resize-image": {
    schemaHint: '{"mode":"dimensions"|"percent","width":1200,"height":0,"scalePercent":50}',
    rule: "Resize images by pixel dimensions or percentage.",
    keywords: ["resize image", "scale image", "dimensions"],
    examples: [],
    aliases: ["resize_image"],
  },
  "crop-image": {
    schemaHint: '{"xPct":10,"yPct":10,"wPct":80,"hPct":80}',
    rule: "Crop an image to a rectangular region.",
    keywords: ["crop image", "trim image"],
    examples: [],
    aliases: ["crop_image"],
  },
  "rotate-flip-image": {
    schemaHint: '{"angle":"0"|"90"|"180"|"270","flipHorizontal":false,"flipVertical":false}',
    rule: "Rotate and flip images.",
    keywords: ["rotate image", "flip image"],
    examples: [],
    aliases: ["rotate_image"],
  },
  "watermark-image": {
    schemaHint: '{"text":"...","position":"bottom-right","opacity":0.45,"fontSize":32}',
    rule: "Add a text watermark onto images.",
    keywords: ["watermark image"],
    examples: [],
    aliases: ["watermark_image"],
  },
  "blur-redact-image": {
    schemaHint: '{"mode":"pixelate"|"blur"|"blackout","xPct":20,"yPct":20,"wPct":40,"hPct":25}',
    rule: "Blur, pixelate, or black out a region in an image.",
    keywords: ["blur image", "pixelate image", "redact image"],
    examples: [],
    aliases: ["blur_image"],
  },
  "image-filters": {
    schemaHint: '{"brightness":100,"contrast":100,"saturation":100,"grayscale":false}',
    rule: "Apply brightness, contrast, saturation, grayscale, sepia, or invert filters.",
    keywords: ["image filters", "grayscale", "sepia"],
    examples: [],
    aliases: ["image_filters"],
  },
  "strip-image-metadata": {
    schemaHint: '{"mode":"lossless"|"reencode"}',
    rule: "Strip EXIF, GPS, and camera metadata from images.",
    keywords: ["strip exif", "remove metadata", "exif"],
    examples: [],
    aliases: ["strip_exif"],
  },
  "svg-to-image": {
    schemaHint: '{"format":"png"|"jpeg"|"webp","scale":2}',
    rule: "Rasterize SVG vectors to PNG, JPG, or WebP.",
    keywords: ["svg to png", "svg to jpg"],
    examples: [],
    aliases: ["svg_to_png"],
  },
};

export const AI_TOOL_SPECS: AiToolSpec[] = TOOL_CATALOG.map((tool) => {
  const meta = TOOL_METADATA[tool.slug];
  const schema = TOOL_OPTION_SCHEMAS[tool.slug] ?? z.object({}).strict();
  return {
    name: tool.slug,
    version: TOOL_VERSION,
    category: tool.category,
    schemaHint: meta?.schemaHint ?? "{}",
    rule: meta?.rule ?? tool.description,
    keywords: meta?.keywords ?? [tool.name.toLowerCase()],
    examples: meta?.examples ?? [],
    aliases: meta?.aliases ?? [],
    phaseRank: PHASE_RANK[tool.slug] ?? 50,
    destructive: DESTRUCTIVE_TOOLS.has(tool.slug),
    schema,
  };
});

export const TOOL_SPEC_BY_NAME = new Map<string, AiToolSpec>(
  AI_TOOL_SPECS.map((s) => [s.name, s])
);

export const TOOL_ALIAS_MAP = new Map<string, string>();
for (const spec of AI_TOOL_SPECS) {
  TOOL_ALIAS_MAP.set(spec.name, spec.name);
  TOOL_ALIAS_MAP.set(spec.name.replace(/-/g, "_"), spec.name);
  for (const alias of spec.aliases) {
    TOOL_ALIAS_MAP.set(alias.toLowerCase(), spec.name);
    TOOL_ALIAS_MAP.set(alias.toLowerCase().replace(/_/g, "-"), spec.name);
  }
}

export function resolveCanonicalToolSlug(rawName: string): string | null {
  const normalized = rawName.trim().toLowerCase();
  return TOOL_ALIAS_MAP.get(normalized) ?? null;
}

export function orderActionsByDependencies<T extends { toolSlug: string }>(
  actions: T[]
): { ordered: T[]; reordered: boolean } {
  const before = actions.map((a) => a.toolSlug);
  const indexed = actions.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    const rankA = PHASE_RANK[a.item.toolSlug] ?? 50;
    const rankB = PHASE_RANK[b.item.toolSlug] ?? 50;
    if (rankA !== rankB) return rankA - rankB;
    return a.idx - b.idx;
  });
  const ordered = indexed.map((entry) => entry.item);
  const reordered =
    ordered.length > 1 && ordered.some((a, i) => a.toolSlug !== before[i]);
  return { ordered, reordered };
}

export type ValidationResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string; issues: string[] };

export function validateToolOptions(
  slug: string,
  options: unknown
): ValidationResult {
  const spec = TOOL_SPEC_BY_NAME.get(slug);
  if (!spec) {
    return {
      ok: false,
      error: `Unknown tool "${slug}".`,
      issues: [`Unknown tool "${slug}".`],
    };
  }
  const obj =
    options && typeof options === "object" && !Array.isArray(options)
      ? options
      : {};
  const parsed = spec.schema.safeParse(obj);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "options";
      if (issue.code === "unrecognized_keys") {
        const keys = (issue as { keys?: string[] }).keys ?? [];
        return `Unrecognized key(s): ${keys.join(", ")}. Allowed schema for ${slug}: ${spec.schemaHint}`;
      }
      return `${path}: ${issue.message}`;
    });
    return {
      ok: false,
      error: `Validation failed for ${slug} (${issues.join("; ")}). Expected schema: ${spec.schemaHint}`,
      issues,
    };
  }
  return { ok: true, data: parsed.data };
}

export function getClarifyingQuestionForMissingParams(
  slug: string,
  options: Record<string, unknown>
): string | null {
  switch (slug) {
    case "add-watermark":
    case "watermark-image":
      if (!options.text && !options.imageDataUrl) {
        return "What exact text would you like to use for the watermark?";
      }
      return null;
    case "split-pdf":
      if (!options.mode) {
        return 'How should I split this PDF — every page, every N pages (e.g. "every 2 pages"), or specific ranges (e.g. "1-3,5")?';
      }
      if (options.mode === "ranges" && !options.ranges) {
        return 'Which page ranges should I extract for the split (e.g. "1-3,5")?';
      }
      if (options.mode === "every_n" && !options.everyN) {
        return "How many pages should be in each split file?";
      }
      return null;
    case "remove-pages":
      if (!options.pages) {
        return 'Which page(s) do you want to remove (e.g. "2", "1,3-4", "odd", or "even")?';
      }
      return null;
    case "extract-pages":
      if (!options.pages) {
        return 'Which page(s) do you want to keep/extract (e.g. "1-3", "odd", or "last page")?';
      }
      return null;
    case "protect-pdf":
      if (!options.password || !String(options.password).trim()) {
        return "What exact password should I use to protect this PDF?";
      }
      return null;
    case "edit-pdf":
      if (!options.text && (options.findText === undefined || options.replaceText === undefined)) {
        return "What text should I insert (and on which page), or what existing text should I find and replace?";
      }
      return null;
    case "sign-pdf":
      if (!options.signerName || !String(options.signerName).trim()) {
        return "What name or signature text should I stamp onto the PDF?";
      }
      return null;
    case "redact-pdf":
      if (!options.box && !options.boxes && !options.autoDetectPii && !(Array.isArray(options.terms) && options.terms.length > 0)) {
        return "Which words, region, or PII types should I redact (e.g., 'recursion', auto-detect PII, or page + box coordinates)?";
      }
      return null;
    default:
      return null;
  }
}
