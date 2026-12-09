# CLAUDE.md — Claude Code & AI Agent Instructions

You are working on **I-Luv-PDF**, an open-source, privacy-first PDF web application.

## Mandatory Reading Order
Before writing code or making architectural decisions, read:
1. [`AGENTS.md`](./AGENTS.md) — Core architecture, caching, privacy, and verification rules.
2. [`DESIGN.md`](./DESIGN.md) — Visual tokens, typography, component specs, AdSense/BMC placement rules.
3. Relevant project skills in `.agents/skills/` (or `.claude/skills/`) before implementing a new PDF tool or monetization component.

## Working Style
- **Plan before large edits:** For new tools or infra changes, outline the exact files, worker/cache strategy, and test plan first.
- **Reuse shared primitives:** Never duplicate dropzone logic, file validation, IndexedDB caching, or worker messaging across tools. Use the shared tool registry and hooks.
- **Verify every change:** Run `pnpm typecheck`, `pnpm lint`, and `pnpm test` after edits. Never claim tests pass without running them.
- **Respect `docs/`:** The `docs/` directory is untracked by design (`.gitignore`). Use it for local planning, but keep repo-level specs in `AGENTS.md` and `DESIGN.md`.

## Key Commands (Once Scaffolded)
- Dev server: `pnpm dev`
- Typecheck: `pnpm typecheck`
- Lint: `pnpm lint`
- Unit tests: `pnpm test`
- E2E tests: `pnpm test:e2e`
- Production build: `pnpm build`
