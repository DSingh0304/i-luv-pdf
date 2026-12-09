# Complete iLovePDF Tools Catalog (28 Tools)

Every tool implements the unified `PdfToolDefinition` interface and displays a **Local (Zero Upload)** or **Cloud (Auto-deleted in 15m)** privacy badge.

---

## 1. Organize PDF (6 Tools)
| Tool | Slug | Mode | Engine | UX Upgrade over iLovePDF |
|---|---|---|---|---|
| **Merge PDF** | `merge-pdf` | Client | `pdf-lib` + `pdfjs-dist` | Live drag-and-drop file & page-level preview |
| **Split PDF** | `split-pdf` | Client | `pdf-lib` + `jszip` | Visual range selector + "Split every N pages" + ZIP |
| **Remove Pages** | `remove-pages` | Client | `pdf-lib` | Click thumbnails to mark red; Shift-click ranges |
| **Extract Pages** | `extract-pages` | Client | `pdf-lib` + `jszip` | Extract as single merged PDF or separate ZIP |
| **Organize PDF** | `organize-pdf` | Client | `pdf-lib` | Reorder, rotate, duplicate, and insert blank pages |
| **Scan to PDF** | `scan-to-pdf` | Client | Camera API + `pdf-lib` | Mobile camera capture + auto-contrast/perspective |

## 2. Optimize PDF (3 Tools)
| Tool | Slug | Mode | Engine | UX Upgrade |
|---|---|---|---|---|
| **Compress PDF** | `compress-pdf` | Client | `pdfjs-dist` + OffscreenCanvas + `qpdf-wasm` | Instant before/after size estimate & 3 quality presets |
| **Repair PDF** | `repair-pdf` | Client | `qpdf-wasm` | Rebuilds XRef tables locally; shows structural issues fixed |
| **OCR PDF** | `ocr-pdf` | Client | `tesseract.js` (Web Worker WASM) | Multi-language selector + searchable text layer |

## 3. Convert to PDF (5 Tools)
| Tool | Slug | Mode | Engine | UX Upgrade |
|---|---|---|---|---|
| **JPG to PDF** | `jpg-to-pdf` | Client | `pdf-lib` | Supports JPG, PNG, WebP; margin & orientation presets |
| **WORD to PDF** | `word-to-pdf` | Hybrid | `mammoth` → HTML → **Cloudflare Browser Rendering** | Direct R2 presigned upload + live job status |
| **POWERPOINT to PDF** | `powerpoint-to-pdf` | Hybrid | Client/Edge PPTX→HTML → **Cloudflare Browser Rendering** | Preserves slide layout & notes option |
| **EXCEL to PDF** | `excel-to-pdf` | Hybrid | `xlsx` (SheetJS) → HTML table → **Cloudflare Browser Rendering** | Fit-to-page width option to prevent cut tables |
| **HTML to PDF** | `html-to-pdf` | Edge | **Cloudflare Browser Rendering** (`@cloudflare/puppeteer`) | URL or raw HTML input + viewport/print CSS toggle |

## 4. Convert from PDF (5 Tools)
| Tool | Slug | Mode | Engine | UX Upgrade |
|---|---|---|---|---|
| **PDF to JPG** | `pdf-to-jpg` | Client | `pdfjs-dist` + `jszip` | DPI selector (72 / 150 / 300) + PNG/WebP option |
| **PDF to WORD** | `pdf-to-word` | Client | `pdfjs-dist` text/layout extraction + `docx` (JS) | Reconstructs paragraphs, headings, and embedded images |
| **PDF to POWERPOINT** | `pdf-to-powerpoint` | Client | `pdfjs-dist` + `pptxgenjs` | Converts pages into slides with editable text/images |
| **PDF to EXCEL** | `pdf-to-excel` | Client | `pdfjs-dist` coordinate table detector + `xlsx` | Auto-detects multi-page tables into sheets |
| **PDF to PDF/A** | `pdf-to-pdfa` | Client | `pdf-lib` + embedded sRGB ICC profile & XMP metadata | Archival PDF/A-1b/2b metadata & font embedding |

## 5. Edit PDF (5 Tools)
| Tool | Slug | Mode | Engine | UX Upgrade |
|---|---|---|---|---|
| **Rotate PDF** | `rotate-pdf` | Client | `pdf-lib` | Rotate all or individual pages (90°/180°/270°) |
| **Add Page Numbers** | `add-page-numbers` | Client | `pdf-lib` | Live position grid (6 corners/centers), format & start # |
| **Add Watermark** | `add-watermark` | Client | `pdf-lib` | Text or image watermark, opacity, rotation, tile mode |
| **Crop PDF** | `crop-pdf` | Client | `pdf-lib` | Interactive visual crop box applied to all/current page |
| **Edit PDF** | `edit-pdf` | Client | `pdfjs-dist` + `pdf-lib` | Add text, highlights, shapes, freehand & images |

## 6. PDF Security (4 Tools)
| Tool | Slug | Mode | Engine | UX Upgrade |
|---|---|---|---|---|
| **Unlock PDF** | `unlock-pdf` | Client | `qpdf-wasm` | Password never leaves the user's browser |
| **Protect PDF** | `protect-pdf` | Client | `qpdf-wasm` | AES-256 encryption + granular print/copy permissions |
| **Sign PDF** | `sign-pdf` | Client | `pdf-lib` + Canvas | Draw, type, or upload signature + place on any page |
| **Redact PDF** | `redact-pdf` | Client | `pdfjs-dist` + OffscreenCanvas rasterization + `pdf-lib` | True irreversible rasterized removal (not black boxes) |
| **Compare PDF** | `compare-pdf` | Client | `pdfjs-dist` + pixel/text diff | Side-by-side & overlay diff view |
