# I-Luv-PDF — Master Implementation Plan

> **Note:** This `docs/` folder is intentionally untracked via `.gitignore`.
> Repo-wide AI and design rules live in [`../AGENTS.md`](../AGENTS.md), [`../CLAUDE.md`](../CLAUDE.md), and [`../DESIGN.md`](../DESIGN.md).

---

## 1. Vision & Differentiation

Build an open-source, ultra-fast, privacy-first **iLovePDF clone** with **all 25+ PDF tools**, **Google AdSense**, and a **Buy Me a Coffee** funding section — engineered with:
- **Better UI/UX:** Universal dropzone on `/`, `Cmd/Ctrl + K` tool command palette, live client-side page thumbnails, dark mode, tool-chaining (Merge → Compress → Protect without re-uploading), and zero dark patterns.
- **Better Architecture:** Hybrid **Client-First WebAssembly/Web Workers** (instant, zero-upload for ~70% of tools) + **Ephemeral Cloud Workers** (for Office/HTML/OCR conversions with 15-minute auto-delete).
- **Better Performance & Caching:** 4-layer caching (Cloudflare CDN + IndexedDB LRU client cache + Redis SHA-256 job cache + WASM module caching).
- **Professional AI-Native Workflow:** Governed by `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `.agents/skills/`, and GitHub Actions CI.

---

## 2. Target Tech Stack

| Layer | Technology | Why |
|---|---|---|
| **Frontend & Edge API** | Next.js 15+ (App Router), `@opennextjs/cloudflare`, TypeScript (strict) | 100% Cloudflare Workers hosting, SEO for `/tools/<slug>`, SSR/SSG |
| **Styling & UI** | Tailwind CSS v4, Radix UI / Shadcn primitives, Lucide Icons | Accessible, token-driven (`DESIGN.md`), zero runtime CSS bloat |
| **Client PDF Engine** | `pdf-lib`, `pdfjs-dist`, `qpdf-wasm`, `tesseract.js`, `jszip` | Runs in Web Workers; zero server cost & 100% privacy for core tools |
| **Client Cache** | IndexedDB (`idb`) + Web Crypto SHA-256 | Instant tool chaining & repeat-action caching |
| **Cloudflare Edge Services** | Cloudflare Browser Rendering (`@cloudflare/puppeteer`), KV, Queues | 100% serverless HTML/Office→PDF, rate limiting, and job dedup |
| **Ephemeral Storage** | Cloudflare R2 (presigned URLs + 15m lifecycle rule) | Zero-egress direct browser→R2 uploads & auto-cleanup |
| **Monetization** | Google AdSense (Consent Mode v2) + Buy Me a Coffee | Sustainable ad revenue + voluntary community funding |
| **Testing & CI** | Vitest, Playwright, Ruff, Pytest, GitHub Actions | Automated quality gates on every PR |

---

## 3. Target Repository Structure

```text
i-luv-pdf/
├── .agents/skills/              # Project-specific AI skills
├── .github/workflows/ci.yml     # CI pipeline (lint, typecheck, test, build)
├── docs/                        # Untracked local planning docs (this folder)
├── public/
│   ├── ads.txt                  # Google AdSense publisher verification
│   └── wasm/                    # Self-hosted qpdf/pdfjs WASM binaries (immutable cache)
├── src/
│   ├── app/
│   │   ├── page.tsx             # Universal dropzone + categorized tool grid
│   │   ├── tools/[slug]/        # SEO-optimized individual tool pages
│   │   ├── support/             # Buy Me a Coffee & server-cost transparency page
│   │   ├── privacy/ & terms/    # Required for Google AdSense approval
│   ├── components/
│   │   ├── dropzone/            # UniversalDropzone, FileList, PageThumbnailGrid
│   │   ├── monetization/        # AdSlot (CLS=0), ConsentBanner, SupportBmcCard
│   │   ├── layout/              # Navbar, CommandPalette (Cmd+K), Footer
│   ├── lib/
│   │   ├── cache/               # IndexedDB LRU cache + SHA-256 hashing
│   │   ├── pdf/                 # Pure PDF processors + Zod schemas
│   │   ├── tools/               # Unified PdfToolDefinition registry
│   ├── workers/                 # Comlink-wrapped Web Workers for client tools
├── wrangler.jsonc               # Cloudflare Workers, R2, KV & Browser Rendering config
├── open-next.config.ts          # @opennextjs/cloudflare adapter config
├── AGENTS.md
├── CLAUDE.md
├── DESIGN.md
└── .gitignore
```

---

## 4. Phased Execution Roadmap

### Phase 0: Foundation & Dev Environment (Current → Week 1)
- [x] Configure `.gitignore` (keeping `docs/` untracked), `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`.
- [x] Configure `.agents/skills/` and `.github/workflows/ci.yml`.
- [ ] Scaffold Next.js App Router (`pnpm create next-app`), Tailwind v4, TypeScript strict, Vitest, Playwright.
- [ ] Set up `DESIGN.md` CSS variables, fonts (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`), and dark mode toggle.

### Phase 1: Core Platform & Client-Side Engine (Week 2)
- [ ] Build `PdfToolDefinition` registry (`src/lib/tools/registry.ts`).
- [ ] Build `<UniversalDropzone />`, `<PageThumbnailGrid />` (via `pdfjs-dist` worker), and `<CommandPalette />` (`Cmd+K`).
- [ ] Implement IndexedDB LRU cache (`iluvpdf-cache`) + SHA-256 content hashing.
- [ ] Ship **Tier 1 Client Tools** (100% browser-side):
  - Merge PDF, Split PDF, Remove Pages, Extract Pages, Organize PDF, Rotate PDF, Add Page Numbers, Add Watermark, JPG to PDF, PDF to JPG.

### Phase 2: Advanced Client WASM + Cloudflare Edge Workers (Weeks 3–4)
- [ ] Integrate `qpdf-wasm` for client-side **Protect PDF**, **Unlock PDF**, and **Repair PDF**.
- [ ] Integrate `pdf-lib` + canvas signature pad + rasterized redaction for **Sign PDF**, **Crop PDF**, **Edit PDF**, and **Redact PDF**.
- [ ] Configure `wrangler.jsonc` with **Cloudflare Browser Rendering**, **R2**, and **KV**.
- [ ] Ship **Tier 2 Edge & Hybrid Tools**:
  - Compress PDF (client image-downsampling + `qpdf-wasm`), HTML to PDF (Cloudflare Browser Rendering), Word/Excel/PowerPoint ↔ PDF (`mammoth`/`xlsx`/`pdfjs` + Browser Rendering or Cloudflare Containers), OCR PDF (`tesseract.js` Web Worker), PDF to PDF/A, Scan to PDF, Compare PDF.

### Phase 3: Caching, Rate Limiting & Performance Hardening (Week 5)
- [ ] Configure Cloudflare R2 presigned uploads + 15-minute lifecycle auto-delete.
- [ ] Implement Cloudflare KV job deduplication (`job:{tool}:{sha256}:{optionsHash}`) and sliding-window rate limiting.
- [ ] Tune Web Vitals: `LCP < 1.8s`, `INP < 100ms`, `CLS = 0.00`, immutable WASM caching.

### Phase 4: Google AdSense & Buy Me a Coffee (Week 6)
- [ ] Add `/privacy`, `/terms`, `/about`, `/contact`, and `/ads.txt` (mandatory for AdSense review).
- [ ] Implement GDPR Consent Mode v2 CMP banner before loading `adsbygoogle.js`.
- [ ] Place zero-CLS `<AdSlot />` components with >= 24px clearance from CTAs.
- [ ] Integrate Buy Me a Coffee: navbar pill, post-download `<SupportBmcCard />`, `/support` page, and ad-blocker fallback.

### Phase 5: SEO, E2E Testing & Production Launch (Week 7)
- [ ] Dynamic `sitemap.xml`, `robots.txt`, JSON-LD `SoftwareApplication` schema per tool page.
- [ ] Full Playwright E2E suite covering all tool categories + mobile responsiveness + dark mode.
- [ ] Deploy 100% to **Cloudflare Workers** (`pnpm run deploy` via OpenNext + Wrangler).
