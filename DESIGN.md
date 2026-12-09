# DESIGN.md — I-Luv-PDF Design System & UX Specification

> **Purpose:** Single source of truth for visual design, UI/UX patterns, accessibility, and monetization layout. All UI components and pages MUST conform to these tokens and rules.

---

## 1. Aesthetic Direction & Brand Personality

- **Theme:** *Swiss Paper & Ink Utility* — fast, calm, high-trust document workspace.
- **Core UX Principle:** **Zero-friction utility.** A user should drop a file and complete a PDF task in under 10 seconds with zero dark patterns, zero fake progress bars, and zero intrusive popups.
- **Key UX Upgrades over Legacy PDF Tools:**
  1. **Universal Dropzone First:** Drop any file on the homepage and immediately see compatible tools, or pick a tool first and drop files.
  2. **Command Palette (`Cmd/Ctrl + K`):** Instant keyboard navigation to any of the 25+ PDF tools.
  3. **Privacy Transparency Badge:** Every tool clearly displays either `Local Browser Processing (Zero Upload)` or `Encrypted Ephemeral Worker (Auto-deleted in 15m)`.
  4. **Client-Side Page Thumbnails:** Visual drag-and-drop grid for Merge, Split, Organize, Rotate, Remove, and Extract pages.
  5. **Recent Local History (IndexedDB):** Optional local-only "Recent Files" drawer so users can chain tools (e.g., Merge → Compress → Protect) without re-uploading.

---

## 2. Color Tokens (Light & Dark Mode)

Define all colors as CSS custom properties in `globals.css` and map them in Tailwind v4 `@theme`.

### Light Mode (Default)
| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` | `#F8FAFC` | Page background |
| `--bg-surface` | `#FFFFFF` | Cards, dropzones, modals |
| `--bg-subtle` | `#F1F5F9` | Tool icon wells, table headers, secondary surfaces |
| `--text-primary` | `#0F172A` | Headings, primary copy |
| `--text-secondary` | `#475569` | Descriptions, metadata |
| `--text-muted` | `#64748B` | Hints, file sizes, timestamps |
| `--border-default` | `#E2E8F0` | Card borders, dividers |
| `--border-strong` | `#CBD5E1` | Dropzone dashed border, inputs |
| `--brand-primary` | `#E11D48` | Primary CTA, active states (Rose 600 — energetic, distinct from generic blue) |
| `--brand-hover` | `#BE123C` | Primary CTA hover |
| `--brand-tint` | `#FFF1F2` | Active dropzone background, subtle highlights |
| `--accent-bmc` | `#FFDD00` | Buy Me a Coffee button background (with `#0F172A` text) |
| `--status-success` | `#16A34A` | Completed state, local-processing badge |
| `--status-warning` | `#D97706` | Large file / server-worker notice |
| `--status-error` | `#DC2626` | Invalid file, encrypted PDF error |

### Dark Mode (`[data-theme="dark"]` / `prefers-color-scheme: dark`)
| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` | `#0B0F19` | Page background |
| `--bg-surface` | `#111827` | Cards, dropzones, modals |
| `--bg-subtle` | `#1E293B` | Tool icon wells, secondary surfaces |
| `--text-primary` | `#F8FAFC` | Headings, primary copy |
| `--text-secondary` | `#94A3B8` | Descriptions, metadata |
| `--border-default` | `#1E293B` | Card borders |
| `--border-strong` | `#334155` | Inputs, dashed dropzone |
| `--brand-primary` | `#F43F5E` | Primary CTA |
| `--brand-tint` | `#4C0519` | Active dropzone tint |

---

## 3. Typography

- **Display / UI Font:** `Plus Jakarta Sans` (weights: 500, 600, 700, 800) via `next/font/google`.
- **Body / Dense UI:** `Inter` (weights: 400, 500, 600).
- **Monospace (file sizes, page ranges, hashes):** `JetBrains Mono` (weights: 400, 500).
- **Scale:**
  - Hero H1: `clamp(2rem, 4vw, 3rem)` / `line-height: 1.1` / `tracking: -0.02em`
  - Tool Title H1: `1.875rem` (30px) / `line-height: 1.2`
  - Card Title: `1rem` (16px) / `font-weight: 600`
  - Body: `0.9375rem` (15px) / `line-height: 1.6`
  - Caption / Meta: `0.75rem` (12px)

---

## 4. Layout, Spacing & Elevation

- **Max Container Width:** `1280px` (`max-w-7xl`), horizontal padding `16px` mobile / `24px` tablet / `32px` desktop.
- **Border Radius:**
  - Cards & Dropzones: `16px` (`rounded-2xl`)
  - Buttons & Inputs: `10px` (`rounded-xl`)
  - Badges & Pills: `9999px` (`rounded-full`)
- **Elevation:** Prefer crisp `1px solid var(--border-default)` borders over heavy drop shadows. Use `shadow-sm` on interactive cards and `shadow-lg` only on modals/popovers/sticky action bars.

---

## 5. Core Component Specifications

### 5.1 Universal File Dropzone
- **Min height:** `260px` on tool pages, `180px` on homepage hero.
- **States:** `idle` (dashed 2px `--border-strong`), `drag-over` (solid 2px `--brand-primary`, `--brand-tint` background, subtle scale `1.01`), `processing` (determinate progress bar + stage label), `error` (inline alert with actionable recovery).
- **Keyboard & A11y:** Must be focusable, triggerable via `Enter`/`Space`, and announce file count via `aria-live="polite"`.

### 5.2 Tool Grid & Category Tabs
- Categories: `All`, `Organize`, `Optimize`, `Convert to PDF`, `Convert from PDF`, `Edit`, `Security`.
- Each Tool Card shows: Category color-coded icon, Tool Name, 1-line description, and a subtle `Local` or `Cloud` indicator dot.
- Hover state: `translateY(-2px)` + border highlight (`150ms ease-out`).

### 5.3 AdSense Slots (Zero-CLS & Policy-Compliant)
- **Rule 1 (Zero CLS):** Every `<AdSlot />` MUST reserve exact minimum dimensions (`min-h-[90px]` for leaderboard, `min-h-[250px]` for rectangle/sidebar) with a subtle `Advertisement` label (`11px`, `--text-muted`).
- **Rule 2 (Safe Distance):** Never place an ad within `24px` of a primary CTA (`Upload`, `Process`, `Download`) to prevent accidental clicks (Google AdSense policy requirement).
- **Rule 3 (Graceful Fallback):** If an ad blocker is active or consent is declined, collapse cleanly or show a lightweight "Support free tools — Buy Me a Coffee" banner without broken boxes.

### 5.4 Buy Me a Coffee (BMC) Funding Section
- **Header Pill:** Compact coffee icon + `Support` link in top navbar.
- **Post-Download Card:** After a user downloads a processed PDF, show a non-blocking gratitude card: *"Saved you time? Help keep I-Luv-PDF free, fast, and ad-light."* with a `#FFDD00` Buy Me a Coffee CTA button.
- **Dedicated Support Section / Footer:** Transparent monthly server-cost meter (optional static/config-driven), link to BMC page, and GitHub Star CTA.

---

## 6. Motion & Performance Rules

- Respect `prefers-reduced-motion: reduce` globally.
- Animate only `transform` and `opacity` (`150ms–220ms cubic-bezier(0.16, 1, 0.3, 1)`).
- **Core Web Vitals Targets:** `LCP < 1.8s`, `INP < 100ms`, `CLS = 0.00`.
