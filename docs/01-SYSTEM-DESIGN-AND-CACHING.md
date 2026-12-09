# System Design & Multi-Layer Caching Architecture

## 1. High-Level Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         USER BROWSER (Client)                           │
│                                                                         │
│  Next.js UI  ──▶  SHA-256 Hasher  ──▶  IndexedDB LRU Cache (50MB/24h)   │
│                         │                                               │
│         ┌───────────────┴───────────────┐                               │
│         ▼ (~75% of tools)               ▼ (~25% edge/heavy tools)       │
│  Web Worker + WASM               Presigned URL Upload                   │
│  (pdf-lib, pdfjs, qpdf-wasm,            │                               │
│   tesseract.js)                         │                               │
└─────────────────────────────────────────┼───────────────────────────────┘
                                          ▼
┌─────────────────────────────────────────────────────────────────────────┐
│               100% CLOUDFLARE SERVERLESS EDGE LAYER                     │
│  - Next.js on Cloudflare Workers (@opennextjs/cloudflare)               │
│  - CDN Immutable Cache (/wasm/*, /_next/static/*)                       │
│  - Cloudflare KV / Durable Objects (Rate Limit + SHA-256 Job Cache)     │
└─────────────────────────────────────────┼───────────────────────────────┘
                                          │
                    ┌─────────────────────┴─────────────────────┐
                    ▼                                           ▼
         ┌────────────────────┐                      ┌────────────────────┐
         │   Cloudflare R2    │                      │ Cloudflare Browser │
         │  (15m Auto-TTL,    │◀────────────────────▶│ Rendering (Chromium│
         │   Zero Egress)     │                      │ for HTML/Doc→PDF)  │
         └────────────────────┘                      └────────────────────┘
```

---

## 2. Why Hybrid Processing Beats Pure-Server Clones

1. **Zero Bandwidth & Instant Speed for Core Tools:** Merging a 40MB PDF in a Web Worker takes ~300ms locally vs 15+ seconds uploading/downloading.
2. **Zero Server Cost Scaling:** 70% of traffic (Merge, Split, Rotate, Watermark, JPG↔PDF, Unlock/Protect) costs **$0** in compute.
3. **True Privacy:** Sensitive documents (bank statements, contracts) never leave the user's device for local tools.

---

## 3. Four-Layer Caching Strategy

### Layer 1: CDN & Browser Immutable Asset Cache
- Self-host `pdf.worker.min.mjs`, `qpdf.wasm`, and `tesseract-core.wasm` under `/public/wasm/`.
- Serve with `Cache-Control: public, max-age=31536000, immutable` so repeat visits load WASM engines in 0ms from disk cache.

### Layer 2: Client-Side IndexedDB Result Cache (`iluvpdf-cache`)
- **Key:** `sha256(concat(inputFileHashes) + toolSlug + stableStringify(options))`.
- **Value:** `{ blob, fileName, mimeType, sizeBytes, createdAt, lastAccessedAt }`.
- **Eviction:** LRU eviction capped at **50 MB** total or **24 hours** max age.
- **UX Win:** Enables instant **Tool Chaining** (e.g., user merges 3 PDFs → clicks "Compress this output" → reads directly from IndexedDB without re-downloading/re-uploading).

### Layer 3: Cloudflare KV Job Deduplication Cache
- Before running an edge conversion in Cloudflare Workers / Browser Rendering:
  - Compute `jobKey = job:{tool}:{inputSha256}:{optionsHash}`.
  - If `jobKey` exists in **Cloudflare KV** (with 15m TTL) and the R2 output object is still alive, return the cached R2 presigned download URL immediately.
- Prevents duplicate Browser Rendering runs on accidental double-clicks or page refreshes.

### Layer 4: Next.js Route & Metadata Cache
- All `/tools/[slug]` pages are statically generated (`generateStaticParams`) at build time for instant TTFB (`< 50ms`) and maximum SEO crawlability.

---

## 4. Security & Ephemeral Data Lifecycle

- **Magic-Byte Validation:** Always inspect file headers (`%PDF-`, `PK\x03\x04` for Office OOXML, `\xFF\xD8\xFF` for JPEG, `\x89PNG` for PNG) in both browser and Cloudflare Workers.
- **Edge Sandboxing:** Cloudflare Workers + Browser Rendering run in isolated V8/Chromium sandboxes with strict CPU/memory limits and URL SSRF validation (blocking private/metadata IPs on HTML→PDF).
- **Auto-Deletion:** Cloudflare R2 bucket lifecycle rule deletes all objects after 15 minutes.
- **True Redaction:** Never "redact" by drawing a black rectangle in `pdf-lib` (the underlying text remains selectable!). True redaction rasterizes the affected page region into a clean image via `pdfjs-dist` + OffscreenCanvas and rebuilds the page in `pdf-lib`, making underlying text 100% unrecoverable.

---

## 5. Clean-Room Pipeline Engine & Commercial-Safe Licensing

> **Clean-Room Rule:** Never copy code from GPL/AGPL/source-available PDF suites (e.g., Stirling-PDF). Adopt only high-level architectural patterns implemented from scratch using permissively licensed libraries (`MIT`, `Apache-2.0`, `BSD-2-Clause`) so the product can legally run **Google AdSense**, **Buy Me a Coffee**, or future commercial tiers.

### A. Declarative Multi-Step Pipeline Engine (Clean-Room)
Instead of forcing users to download and re-upload between tools, every tool implements a pure, composable `PdfProcessor` contract:

```typescript
type PipelineStep = {
  toolSlug: string;
  options: Record<string, unknown>;
};
```

- **Execution:** A lightweight Web Worker orchestrator feeds the `Uint8Array` output of Step $N$ directly into Step $N+1$ in memory, checkpointing intermediate results in IndexedDB (`iluvpdf-cache`) only if the user enables "Save intermediate steps".
- **UI:** Users can either run a single tool or click **"Chain with another tool"** on the result screen (or build a saved preset like `Compress → Watermark → Protect`).

### B. Permissive Dependency Policy
- **Allowed:** `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`.
- **Examples in our stack:** `pdf-lib` (MIT), `pdfjs-dist` (Apache-2.0), `qpdf-wasm` (Apache-2.0), `tesseract.js` (Apache-2.0), `mammoth` (BSD-2-Clause), `docx` (MIT), `pptxgenjs` (MIT), `@opennextjs/cloudflare` (MIT).
- **Avoid:** Copyleft (`GPL-3.0`, `AGPL-3.0`) or source-available commercial-restricted dependencies.

