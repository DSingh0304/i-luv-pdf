# AGENTS.md — Repository Engineering & Agentic Workflow Guide

This file defines the engineering standards, architecture boundaries, and verification rules for AI coding agents and human contributors working on **I-Luv-PDF**.

---

## 1. Project Overview

**I-Luv-PDF** is a privacy-first, high-performance, open-source PDF utility suite (25+ tools) built with:
- **Frontend:** Next.js (App Router, TypeScript strict mode), Tailwind CSS, Web Workers + WebAssembly (`pdf-lib`, `pdfjs-dist`, `qpdf-wasm`, `tesseract.js`).
- **Backend Worker API (Heavy Conversions):** FastAPI (Python) or Node worker service with Redis (BullMQ/Celery) + LibreOffice / Ghostscript / PyMuPDF / Pandoc, plus ephemeral S3/R2 storage (15-minute auto-TTL).
- **Monetization & Funding:** Google AdSense (GDPR Consent Mode v2 + `ads.txt` + zero-CLS slots) and Buy Me a Coffee (non-blocking support CTA).
- **Design System:** Strictly governed by [`DESIGN.md`](./DESIGN.md).

---

## 2. Non-Negotiable Architecture Rules

1. **Client-First Processing:** Any operation possible in-browser (Merge, Split, Rotate, Remove/Extract/Organize pages, Watermark, Page Numbers, Protect/Unlock with `qpdf-wasm`, JPG↔PDF, basic Compress) MUST run client-side inside a **Web Worker** — never block the main UI thread and never upload user files unnecessarily.
2. **Ephemeral Cloud Processing:** Server-side tools (Word/Excel/PPT↔PDF, HTML→PDF, PDF/A, heavy OCR) MUST:
   - Validate magic bytes (never trust file extensions alone).
   - Enforce strict file size & timeout limits.
   - Deduplicate/cache by SHA-256 content hash + tool options in Redis (short TTL) only when safe, and delete source/output objects within 15 minutes.
3. **Multi-Layer Caching:**
   - **Static & WASM assets:** Immutable `Cache-Control: public, max-age=31536000, immutable`.
   - **Client Result Cache:** IndexedDB store (`iluvpdf-cache`) with LRU eviction (max 50MB or 24h) for chaining tools without re-processing.
   - **Server Job Cache:** Redis key `job:{tool}:{sha256}:{optionsHash}` with short TTL (e.g., 15m) to avoid redundant worker runs on retries/refreshes.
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
