export interface EditorialGuide {
  slug: string;
  title: string;
  description: string;
  category: string;
  readTime: string;
  publishedAt: string;
  relatedToolSlug: string;
  sections: { heading: string; paragraphs: string[] }[];
}

export const EDITORIAL_GUIDES: EditorialGuide[] = [
  {
    slug: "how-to-compress-pdf-under-100kb",
    title: "How to Compress a PDF Under 100KB Without Losing Readability",
    description:
      "Practical guide to hitting strict 100KB and 200KB portal upload limits using DPI scaling, object streams, and page trimming.",
    category: "Optimization",
    readTime: "4 min read",
    publishedAt: "2026-12-10",
    relatedToolSlug: "compress-pdf",
    sections: [
      {
        heading: "Why Portals Enforce 100KB Limits",
        paragraphs: [
          "Visa, scholarship, and government recruitment portals process millions of PDFs and enforce strict 100KB or 200KB ceilings to keep storage fast and predictable.",
          "Most generic compressors only offer 'Low / Medium / High' presets, leaving you guessing whether the output will actually pass the portal validator.",
        ],
      },
      {
        heading: "The 3-Step Formula for Sub-100KB PDFs",
        paragraphs: [
          "First, remove any unnecessary cover sheets or blank pages using Remove Pages. Second, use I-Luv-PDF's Target Max Size (KB) field set to 100 KB so the browser automatically tests scale and JPEG quality presets until the file fits.",
          "Finally, zoom to 100% on the downloaded file to confirm signatures, dates, and ID numbers remain sharp.",
        ],
      },
    ],
  },
  {
    slug: "irreversible-pdf-redaction-gdpr-hipaa",
    title: "How to Irreversibly Redact PII (SSN, Emails) for GDPR & HIPAA",
    description:
      "Why drawing black boxes in standard PDF editors leaks confidential data, and how rasterized redaction destroys hidden text layers.",
    category: "Security & Compliance",
    readTime: "5 min read",
    publishedAt: "2026-12-11",
    relatedToolSlug: "redact-pdf",
    sections: [
      {
        heading: "The Black-Rectangle Trap",
        paragraphs: [
          "A common mistake in legal, HR, and healthcare workflows is covering sensitive text with a black shape in a PDF viewer. The underlying text stream remains intact—anyone can highlight, copy, or search the hidden SSN or salary.",
        ],
      },
      {
        heading: "How True Rasterized Redaction Protects You",
        paragraphs: [
          "I-Luv-PDF's Redact PDF tool scans for PII patterns (emails, phone numbers, SSNs), renders the page onto an isolated canvas, burns in the redaction mask, and rebuilds the page as a flat image.",
          "It also outputs a before/after SHA-256 hash so your compliance audit log can prove the document was sanitized locally without ever leaving your device.",
        ],
      },
    ],
  },
  {
    slug: "pdfa-1b-vs-pdfa-2b-archival-guide",
    title: "PDF/A-1b vs PDF/A-2b: Complete Legal & Enterprise Archival Guide",
    description:
      "Understand ISO-19005 archival standards for court filings, tax records, and long-term enterprise document retention.",
    category: "Compliance",
    readTime: "4 min read",
    publishedAt: "2026-12-12",
    relatedToolSlug: "pdf-to-pdfa",
    sections: [
      {
        heading: "What Makes PDF/A Different from Standard PDF?",
        paragraphs: [
          "Standard PDFs can reference external fonts, JavaScript, or encryption that break decades later. PDF/A standardizes metadata and structure so files remain self-contained and reproducible.",
        ],
      },
      {
        heading: "Choosing Between PDF/A-1b and PDF/A-2b",
        paragraphs: [
          "PDF/A-1b is the oldest baseline required by some legacy court portals. PDF/A-2b is recommended for modern workflows because it supports transparency layers and smaller file sizes.",
        ],
      },
    ],
  },
  {
    slug: "client-wasm-vs-cloud-pdf-tools",
    title: "Browser WebAssembly vs Cloud PDF Tools: Privacy & Speed Benchmarks",
    description:
      "Why running PDF tools locally in Web Workers eliminates upload wait times and protects sensitive financial and legal documents.",
    category: "Architecture",
    readTime: "4 min read",
    publishedAt: "2026-12-13",
    relatedToolSlug: "merge-pdf",
    sections: [
      {
        heading: "The Hidden Cost of Upload-First PDF Sites",
        paragraphs: [
          "Traditional PDF websites upload your 30MB contract to a remote server, queue it behind other users, and make you download it back. That wastes time and exposes sensitive data.",
        ],
      },
      {
        heading: "Local Processing + IndexedDB Tool Chaining",
        paragraphs: [
          "By running pdf-lib, pdfjs-dist, and Tesseract WASM directly in your browser and caching outputs in IndexedDB, I-Luv-PDF completes merges and rotations in milliseconds and lets you chain multiple tools without re-uploading.",
        ],
      },
    ],
  },
];

export function getGuideBySlug(slug: string): EditorialGuide | undefined {
  return EDITORIAL_GUIDES.find((g) => g.slug === slug);
}
