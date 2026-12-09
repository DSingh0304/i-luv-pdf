# AGENTS.md — Repository Engineering & Agentic Workflow Guide

This file defines the engineering standards, architecture boundaries, and verification rules for AI coding agents and human contributors working on **I-Luv-PDF**.

---

## 1. Project Overview

**I-Luv-PDF** is a privacy-first, high-performance, open-source PDF utility suite (25+ tools) built with:
- **Frontend & Edge Hosting:** Next.js (App Router, TypeScript strict mode) deployed 100% on **Cloudflare Workers** (`@opennextjs/cloudflare`), Tailwind CSS, Web Workers + WebAssembly (`pdf-lib`, `pdfjs-dist`, `qpdf-wasm`, `tesseract.js`).
- **Cloudflare Edge Services:** **Cloudflare Browser Rendering** (`@cloudflare/puppeteer`) for HTML/Office→PDF, **Cloudflare R2** for ephemeral storage (15-minute auto-TTL, zero egress), and **Cloudflare KV** for rate limiting and job deduplication.
- **Monetization & Funding:** Google AdSense (GDPR Consent Mode v2 + `ads.txt` + zero-CLS slots) and Buy Me a Coffee (non-blocking support CTA).
- **Design System:** Strictly governed by [`DESIGN.md`](./DESIGN.md).

---

## 2. Non-Negotiable Architecture Rules

1. **Client-First Processing:** Every operation possible in-browser (Merge, Split, Rotate, Remove/Extract/Organize pages, Watermark, Page Numbers, Protect/Unlock/Repair with `qpdf-wasm`, JPG↔PDF, Compress, OCR with `tesseract.js`, PDF→Word/Excel/PPT, Rasterized Redact) MUST run client-side inside a **Web Worker** — never block the main UI thread and never upload user files unnecessarily.
2. **Ephemeral Edge Processing:** Cloudflare Edge tools (HTML→PDF, Office→HTML→PDF via Cloudflare Browser Rendering) MUST:
   - Validate magic bytes (never trust file extensions alone) and block SSRF/private IPs on URL inputs.
   - Enforce strict file size & timeout limits.
   - Deduplicate/cache by SHA-256 content hash + tool options in **Cloudflare KV** (15m TTL) and delete R2 objects via 15-minute lifecycle rules.
3. **Multi-Layer Caching:**
   - **Static & WASM assets:** Immutable `Cache-Control: public, max-age=31536000, immutable`.
   - **Client Result Cache:** IndexedDB store (`iluvpdf-cache`) with LRU eviction (max 50MB or 24h) for chaining tools without re-processing.
   - **Edge Job Cache:** Cloudflare KV key `job:{tool}:{sha256}:{optionsHash}` with 15m TTL to avoid redundant Browser Rendering runs on retries/refreshes.
4. **Zero-CLS & AdSense Policy Compliance:**
   - All `<AdSlot />` components must reserve fixed height (`min-h`), stay >= 24px away from primary CTAs, and never load before CMP consent state is resolved.
5. **No Secret Leaks:** Never commit `.env`, AdSense publisher IDs if private, API keys, or S3 credentials. Use `.env.example` for documentation.

---

## 3. Coding Standards

- **TypeScript:** `strict: true`, no `any` (use `unknown` + Zod validation at boundaries).
- **Python (if worker service):** Type hints everywhere, `ruff` for lint/format, `pytest` for unit tests.
- **Component Structure:**
  - Keep UI components pure and presentational where possible.
  - Isolate PDF engine logic in `src/lib/pdf/<tool-name>.ts` and Web Worker wrappers in `src/workers/`.
  - Every tool must implement a unified `PdfToolDefinition` contract (metadata, accepted MIME types, `client` vs `server` mode, options schema, processor function).
- **Error Handling:** Always surface human-readable errors (e.g., *"This PDF is password-protected. Unlock it first."*), never raw stack traces.

---

## 4. Verification & CI Gates

Before marking any task complete, run the relevant checks:
- `pnpm lint` (ESLint / Biome)
- `pnpm typecheck` (`tsc --noEmit`)
- `pnpm test` (Vitest unit tests for PDF engines, caching, and utilities)
- `pnpm build` (Next.js production build check)
- `pnpm test:e2e` (Playwright smoke tests for critical flows when UI/routes change)

If a check cannot run yet (e.g., before project scaffolding), explicitly state what was not run.

---

## 5. Git & Docs Hygiene

- `docs/` is **intentionally untracked** in `.gitignore` for local planning and scratch architecture notes. Do not force-add `docs/`.
- Keep commits atomic and conventional (`feat:`, `fix:`, `chore:`, `docs:`, `ci:`).
- Always check `DESIGN.md` before building or modifying UI components.
