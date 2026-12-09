---
name: pdf-tool-builder
description: Step-by-step guide for implementing any new PDF tool in I-Luv-PDF with Web Worker processing, IndexedDB/Redis caching, DESIGN.md compliance, and automated tests.
---

# Skill: PDF Tool Builder

Use this skill whenever adding or refactoring a PDF tool (e.g., Merge, Split, Compress, Convert, Rotate, Protect, OCR).

## 1. Decide Execution Mode
- **Client-Side (Web Worker + WASM):** Default for Merge, Split, Remove/Extract/Organize Pages, Rotate, Watermark, Page Numbers, Crop, JPG↔PDF, Protect/Unlock (`qpdf-wasm`), and client-side Compress.
- **Server-Side (Ephemeral Worker):** Only when browser WASM is impractical or low-fidelity (Word/Excel/PPT↔PDF via LibreOffice, HTML→PDF via headless Chromium, PDF/A validation, multi-language heavy OCR).

## 2. Implementation Checklist
1. **Register Tool Metadata** in `src/lib/tools/registry.ts`:
   - `id`, `slug`, `name`, `description`, `category`, `mode` (`'client' | 'server'`), `acceptedMimeTypes`, `maxFileSizeMB`, `icon`.
2. **Define Options Schema** with Zod in `src/lib/pdf/<tool>/schema.ts`.
3. **Implement Core Processor** in `src/lib/pdf/<tool>/process.ts`:
   - Pure function taking `Uint8Array[]` (or `File[]`) + validated options + `onProgress(pct, stage)` callback.
   - Must validate PDF/image magic bytes before processing.
   - Must throw typed `PdfToolError` with user-friendly messages (e.g., `ENCRYPTED_PDF`, `CORRUPT_FILE`, `SIZE_LIMIT`).
4. **Wrap in Web Worker** (if `client` mode) in `src/workers/<tool>.worker.ts` using Comlink or typed `postMessage` with transferable `ArrayBuffer`s to avoid memory copies.
5. **Integrate Caching:**
   - Compute SHA-256 of input bytes + serialized options.
   - Check IndexedDB cache (`iluvpdf-cache`) before running; store output blob with LRU eviction on completion.
   - For `server` mode, check Redis `job:{tool}:{sha256}:{optionsHash}` before enqueueing.
6. **Build Route & UI** at `src/app/tools/[slug]/page.tsx` (or tool-specific route):
   - Follow `DESIGN.md` tokens, privacy badge (`Local` vs `Cloud`), keyboard accessibility, and zero-CLS `<AdSlot />` placement.
   - Render post-download `<SupportBmcCard />` and "Chain with another tool" quick actions.
7. **Write Tests:**
   - Unit test in `src/lib/pdf/<tool>/process.test.ts` with real minimal fixture PDFs (happy path, encrypted PDF, corrupt bytes).
   - E2E smoke test in `e2e/tools/<tool>.spec.ts`.
