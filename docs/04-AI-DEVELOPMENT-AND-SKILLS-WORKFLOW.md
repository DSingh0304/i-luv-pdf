# Professional AI Development & Agentic Coding Workflow

This project is structured so that **any AI coding agent** (Claude Code, Antigravity, Cursor, Codex, etc.) operates like a senior engineering team.

---

## 1. The 4 Pillars of Agentic Setup in This Repo

1. **[`AGENTS.md`](../AGENTS.md)** — Universal engineering contract (hybrid client/server architecture, 4-layer caching, security, verification gates).
2. **[`CLAUDE.md`](../CLAUDE.md)** — Claude-specific entry point & working style rules.
3. **[`DESIGN.md`](../DESIGN.md)** — Visual & UX design system (CSS tokens, typography, component specs, AdSense CLS=0 rules, Buy Me a Coffee UX).
4. **[`.agents/skills/`](../.agents/skills/)** — Modular, reusable domain skills loaded on-demand:
   - `pdf-tool-builder/SKILL.md` — Exact recipe to build, cache, and test any new PDF tool.
   - `adsense-bmc-compliance/SKILL.md` — Exact recipe to add AdSense slots and BMC UI safely.

---

## 2. Learning & Authoring New Skills Over Time

As you build I-Luv-PDF, whenever you solve a non-trivial technical problem (or correct an AI mistake), **codify it into a skill** under `.agents/skills/<skill-name>/SKILL.md`:
- *Example future skills to create:*
  - `wasm-worker-debugging/SKILL.md` — Handling `COOP`/`COEP` headers, Vite/Next.js WASM bundling, and `Transferable` `ArrayBuffer`s.
  - `python-pdf-worker/SKILL.md` — Writing idempotent FastAPI + Celery/ARQ tasks with `PyMuPDF`, `Ghostscript`, and `LibreOffice` timeouts.
  - `playwright-pdf-e2e/SKILL.md` — Generating fixture PDFs in tests and asserting downloaded PDF page counts/bytes.

**Rule of thumb:** If you explain a pattern to an AI agent twice, turn it into a `SKILL.md`.

---

## 3. Recommended Agentic Execution Loop (Per Feature / Tool)

1. **Spec & Plan:** Point the agent to `docs/02-TOOLS-CATALOG.md` + `DESIGN.md` + `pdf-tool-builder` skill. Ask for a brief plan (files to touch, client vs server, cache key).
2. **TDD Core First:** Have the agent write the Zod options schema + pure processor (`src/lib/pdf/<tool>/process.ts`) + Vitest unit tests with real fixture PDFs *before* building the UI.
3. **Worker & Cache Wiring:** Wrap in Web Worker (or FastAPI endpoint) and wire IndexedDB/Redis caching.
4. **UI & Design Review:** Build the tool UI strictly using `DESIGN.md` tokens. Use a browser subagent or Playwright to visually inspect light/dark mode, mobile layout, and `CLS = 0`.
5. **CI Verification Gate:** Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` before committing.

---

## 4. Parallel Subagent Strategy for Speed

When building out the 28 tools in Phase 1 & Phase 2:
- **Architect/Coordinator (You + Main Agent):** Owns `registry.ts`, `UniversalDropzone`, `IndexedDB` cache, and shared layout.
- **Parallel Worker Agents (Isolated Workspaces/Branches):** Assign independent tools in batches (e.g., Agent A: `merge-pdf` + `split-pdf`; Agent B: `rotate-pdf` + `add-watermark`; Agent C: `protect-pdf` + `unlock-pdf`).
- **Reviewer Agent:** Checks every PR against `AGENTS.md` and `DESIGN.md` before merging to `main`.
