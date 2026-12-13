export interface SeoUseCase {
  slug: string;
  title: string;
  metaDescription: string;
  toolSlug: string;
  presetOptions: Record<string, unknown>;
  badge: string;
  intro: string;
  steps: string[];
  tips: string[];
  faqs: { q: string; a: string }[];
}

export const SEO_USE_CASES: SeoUseCase[] = [
  {
    slug: "compress-pdf-under-100kb",
    title: "Compress PDF Under 100KB Online Free",
    metaDescription:
      "Reduce PDF file size under 100KB in your browser for government, visa, and exam portals without uploading files.",
    toolSlug: "compress-pdf",
    presetOptions: { level: "extreme", targetKB: 100 },
    badge: "Target ≤ 100 KB",
    intro:
      "Government, scholarship, and visa portals frequently enforce a strict 100KB PDF upload limit. I-Luv-PDF automatically downsamples and optimizes your PDF locally until it fits cleanly under 100KB.",
    steps: [
      "Drop your PDF into the workspace above (Target Max Size is pre-set to 100 KB).",
      "Click Run Compress PDF — our local engine tests quality presets in your browser.",
      "Download your sub-100KB PDF immediately with zero server uploads.",
    ],
    tips: [
      "If your PDF has 10+ scanned pages, split it first with Split PDF before compressing under 100KB.",
      "Text-heavy documents compress much smaller than full-page color scans.",
    ],
    faqs: [
      {
        q: "How does compressing under 100KB work without uploading?",
        a: "Your browser renders and re-encodes embedded page bitmaps locally using WebAssembly and HTML5 Canvas, keeping private IDs and forms on your device.",
      },
      {
        q: "What if my multi-page scan is still over 100KB?",
        a: "Use Split PDF or Remove Pages first to keep only the required pages, then run Compress PDF under 100KB.",
      },
    ],
  },
  {
    slug: "compress-pdf-under-200kb",
    title: "Compress PDF Under 200KB Online Free",
    metaDescription:
      "Shrink PDF files under 200KB locally in your browser for job applications, HR forms, and university portals.",
    toolSlug: "compress-pdf",
    presetOptions: { level: "balanced", targetKB: 200 },
    badge: "Target ≤ 200 KB",
    intro:
      "Many HR, university admission, and banking portals cap uploads at 200KB. This preset balances sharp text legibility while guaranteeing your output stays under 200KB.",
    steps: [
      "Select your PDF file (pre-configured for 200 KB target size).",
      "Click Run Compress PDF to optimize locally.",
      "Download the compressed file and verify the KB readout.",
    ],
    tips: [
      "200KB is ideal for 1–3 page resumes, transcripts, and signed offer letters.",
    ],
    faqs: [
      {
        q: "Will my resume text stay readable under 200KB?",
        a: "Yes. Our binary-search quality presets start at higher clarity and only step down if needed to meet 200KB.",
      },
    ],
  },
  {
    slug: "compress-pdf-under-500kb",
    title: "Compress PDF Under 500KB for Email & Portals",
    metaDescription:
      "Reduce PDF size under 500KB with high visual quality directly in your browser.",
    toolSlug: "compress-pdf",
    presetOptions: { level: "balanced", targetKB: 500 },
    badge: "Target ≤ 500 KB",
    intro:
      "500KB is the sweet spot for multi-page invoices, portfolios, and client proposals that need crisp diagrams while loading fast on mobile.",
    steps: [
      "Drop your PDF into the dropzone.",
      "Run Compress PDF with the 500 KB target pre-selected.",
      "Download or chain into Protect PDF.",
    ],
    tips: ["Great for 5–15 page business reports and slide decks."],
    faqs: [
      {
        q: "Is there a daily file limit?",
        a: "No. Because compression runs locally in your browser, you can compress unlimited PDFs for free.",
      },
    ],
  },
  {
    slug: "compress-pdf-under-1mb",
    title: "Compress PDF Under 1MB Without Losing Quality",
    metaDescription:
      "Shrink large PDFs under 1MB locally for fast email attachments and cloud sharing.",
    toolSlug: "compress-pdf",
    presetOptions: { level: "balanced", targetKB: 1024 },
    badge: "Target ≤ 1 MB",
    intro:
      "Large PDFs bounce in corporate email filters and stall mobile downloads. Compress any PDF under 1MB in seconds with zero server wait times.",
    steps: [
      "Upload your PDF (Target Max Size is pre-set to 1024 KB).",
      "Click Run Compress PDF.",
      "Download your optimized sub-1MB document.",
    ],
    tips: ["Combine with Remove Pages if you have blank cover sheets."],
    faqs: [
      {
        q: "Does this work offline?",
        a: "Yes, once the page is loaded, compression runs 100% locally in your browser.",
      },
    ],
  },
  {
    slug: "jpg-to-pdf-under-200kb",
    title: "Convert JPG to PDF Under 200KB (Pipeline)",
    metaDescription:
      "Convert JPG or PNG photos to PDF and compress under 200KB for IDs, passports, and exam uploads.",
    toolSlug: "jpg-to-pdf",
    presetOptions: { pageSize: "A4", margin: 16 },
    badge: "ID & Passport Ready",
    intro:
      "Convert scanned photos of IDs, signatures, or certificates into an A4 PDF cleanly, then chain directly into Compress PDF under 200KB if needed.",
    steps: [
      "Drop your JPG, PNG, or WebP images.",
      "Click Run JPG to PDF to generate a clean A4 document.",
      "Use Chain in Pipeline to compress to an exact KB target.",
    ],
    tips: ["Crop excess background on your phone before converting for smaller file sizes."],
    faqs: [
      {
        q: "Are my ID photos uploaded?",
        a: "Never. Both image-to-PDF conversion and compression run locally in your browser.",
      },
    ],
  },
  {
    slug: "merge-bank-statements-pdf",
    title: "Merge Bank Statements into One PDF Privately",
    metaDescription:
      "Combine monthly bank statements into one PDF locally in your browser with zero uploads.",
    toolSlug: "merge-pdf",
    presetOptions: {},
    badge: "100% Local Privacy",
    intro:
      "Mortgage lenders, visa officers, and accountants often ask for 3 to 6 months of bank statements in a single PDF. Because bank statements contain sensitive financial data, merging them locally in your browser ensures zero third-party exposure.",
    steps: [
      "Select all monthly statement PDFs in chronological order.",
      "Click Run Merge PDF — files never leave your computer.",
      "Download the combined statement PDF or add page numbers.",
    ],
    tips: [
      "If any statement is password-protected, unlock it first with Unlock PDF.",
    ],
    faqs: [
      {
        q: "Is it safe to merge financial statements here?",
        a: "Yes. Merge PDF executes 100% locally in browser memory with zero network uploads.",
      },
    ],
  },
  {
    slug: "redact-ssn-from-pdf",
    title: "Redact SSN, Emails & Sensitive PII from PDF",
    metaDescription:
      "Irreversibly black out Social Security Numbers, emails, and phone numbers from PDFs with SHA-256 verification.",
    toolSlug: "redact-pdf",
    presetOptions: { page: 1, box: "10,10,80,15", autoDetectPii: true },
    badge: "Irreversible Raster Redaction",
    intro:
      "Drawing a black rectangle in a standard PDF editor does NOT remove the underlying text—anyone can copy-paste it. I-Luv-PDF rasterizes pages containing PII and generates a before/after SHA-256 hash receipt.",
    steps: [
      "Drop your PDF with Auto-scan PII enabled.",
      "Specify any additional region coordinates if needed.",
      "Download the irreversibly flattened PDF.",
    ],
    tips: ["Test the downloaded PDF by trying to select text over the redacted area."],
    faqs: [
      {
        q: "Can redacted text be recovered?",
        a: "No. The page is converted to a flat bitmap image after applying the redaction mask, destroying the underlying text layer.",
      },
    ],
  },
  {
    slug: "make-scanned-pdf-searchable-ocr",
    title: "Make Scanned PDF Searchable (Free Browser OCR)",
    metaDescription:
      "Run Tesseract WASM OCR on scanned PDFs directly in your browser to extract searchable text.",
    toolSlug: "ocr-pdf",
    presetOptions: { language: "eng" },
    badge: "Tesseract WASM OCR",
    intro:
      "Scanned contracts, receipts, and books are just flat images. Run browser-based Tesseract OCR to extract text into a searchable PDF without uploading confidential scans.",
    steps: [
      "Drop your scanned PDF and pick the document language.",
      "Click Run OCR PDF.",
      "Download the searchable text PDF.",
    ],
    tips: ["Higher-contrast scans yield near-100% OCR accuracy."],
    faqs: [
      {
        q: "Which languages are supported?",
        a: "English, Spanish, French, and German are pre-configured via Tesseract WASM.",
      },
    ],
  },
  {
    slug: "pdf-to-pdfa-for-court-filing",
    title: "Convert PDF to PDF/A for Court & Legal Archiving",
    metaDescription:
      "Standardize PDFs to PDF/A-1b or PDF/A-2b archival format locally in your browser.",
    toolSlug: "pdf-to-pdfa",
    presetOptions: { conformance: "2b" },
    badge: "ISO Archival Standard",
    intro:
      "Courts, government agencies, and enterprise archives require PDF/A conformance so documents render identically decades from now.",
    steps: [
      "Upload your PDF and choose PDF/A-2b (recommended) or PDF/A-1b.",
      "Click Run PDF to PDF/A.",
      "Download the standardized archival PDF.",
    ],
    tips: ["Use PDF/A-2b for modern documents with transparency or JPEG2000 images."],
    faqs: [
      {
        q: "What is the difference between PDF/A-1b and PDF/A-2b?",
        a: "PDF/A-2b is newer, supports better compression, and produces smaller archival files.",
      },
    ],
  },
  {
    slug: "split-large-pdf-for-email",
    title: "Split Large PDF into Smaller Parts for Email",
    metaDescription:
      "Divide oversized PDFs every N pages into a ZIP archive to bypass email attachment limits.",
    toolSlug: "split-pdf",
    presetOptions: { mode: "every_n", everyN: 5 },
    badge: "Bypass 25MB Email Cap",
    intro:
      "Most email providers block attachments larger than 20–25 MB. Split your large PDF into smaller 5-page chunks bundled cleanly in a ZIP file.",
    steps: [
      "Upload your large PDF.",
      "Adjust Pages per file (default 5) and click Run Split PDF.",
      "Download the ZIP archive containing all split PDF parts.",
    ],
    tips: ["Need even smaller files? Run Compress PDF first."],
    faqs: [
      {
        q: "Does splitting reduce image or text quality?",
        a: "No. Splitting copies exact page objects without re-encoding.",
      },
    ],
  },
];

export function getUseCaseBySlug(slug: string): SeoUseCase | undefined {
  return SEO_USE_CASES.find((u) => u.slug === slug);
}
