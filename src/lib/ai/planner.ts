import { TOOL_CATALOG } from "../tools/registry";

export interface PlannedToolAction {
  id: string;
  toolSlug: string;
  label: string;
  reason: string;
  options: Record<string, unknown>;
}

export interface PlanContext {
  prompt: string;
  pageCount: number;
  fileCount: number;
}

function makeActionId(): string {
  return `act_${Math.random().toString(36).slice(2, 9)}`;
}

function extractPageExpression(prompt: string, pageCount: number): string {
  const lower = prompt.toLowerCase();
  if (lower.includes("last page") && pageCount > 0) return String(pageCount);
  if (lower.includes("first page")) return "1";
  if (lower.includes("odd")) return "odd";
  if (lower.includes("even")) return "even";

  const pageClause = lower.match(
    /\bpages?\s+(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)/
  );
  if (pageClause?.[1]) {
    return pageClause[1].replace(/\s+/g, "");
  }

  const matches = lower.match(/\b\d+(?:\s*-\s*\d+)?\b/g);
  if (matches && matches.length > 0) {
    return matches.map((m) => m.replace(/\s+/g, "")).join(",");
  }
  return "1";
}

/**
 * Deterministic, zero-latency natural-language planner.
 * Used both as an instant fallback when no LLM is configured and to
 * normalize multi-step user prompts into executable tool actions.
 */
export function planActionsLocally(ctx: PlanContext): PlannedToolAction[] {
  const lower = ctx.prompt.toLowerCase();
  const actions: PlannedToolAction[] = [];

  if (/\b(merge|combine|join|unite)\b/.test(lower) && ctx.fileCount >= 2) {
    actions.push({
      id: makeActionId(),
      toolSlug: "merge-pdf",
      label: "Merge PDFs",
      reason: "Combine uploaded PDFs into one document.",
      options: {},
    });
  }

  if (/\b(remove|delete|drop|omit)\b.*\bpage/.test(lower)) {
    const pages = extractPageExpression(ctx.prompt, ctx.pageCount);
    actions.push({
      id: makeActionId(),
      toolSlug: "remove-pages",
      label: `Remove pages (${pages})`,
      reason: `Delete page(s) ${pages} from the document.`,
      options: { pages },
    });
  } else if (/\b(keep|extract|only want|just want)\b.*\bpage/.test(lower)) {
    const pages = extractPageExpression(ctx.prompt, ctx.pageCount);
    actions.push({
      id: makeActionId(),
      toolSlug: "extract-pages",
      label: `Extract pages (${pages})`,
      reason: `Keep only page(s) ${pages}.`,
      options: { pages, asZip: false },
    });
  }

  if (/\b(reverse|reorder|rearrange)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "organize-pdf",
      label: "Reverse / Reorder pages",
      reason: "Reorganize document page order.",
      options: { order: "reverse" },
    });
  }

  if (/\b(rotate|turn|upside down)\b/.test(lower)) {
    const angle = lower.includes("180")
      ? "180"
      : lower.includes("270") || lower.includes("counter")
        ? "270"
        : "90";
    actions.push({
      id: makeActionId(),
      toolSlug: "rotate-pdf",
      label: `Rotate ${angle}°`,
      reason: `Rotate pages by ${angle} degrees.`,
      options: { angle, pages: "all" },
    });
  }

  if (/\b(compress|shrink|smaller|reduce size|optimize)\b/.test(lower)) {
    const level = lower.includes("extreme")
      ? "extreme"
      : lower.includes("high")
        ? "high"
        : "balanced";
    actions.push({
      id: makeActionId(),
      toolSlug: "compress-pdf",
      label: `Compress (${level})`,
      reason: `Optimize PDF size with ${level} preset.`,
      options: { level },
    });
  }

  if (/\b(page number|number pages|numbering)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "add-page-numbers",
      label: "Add Page Numbers",
      reason: "Stamp page numbers at the bottom center.",
      options: { position: "bottom-center", startAt: 1 },
    });
  }

  if (/\b(watermark|confidential|draft)\b/.test(lower)) {
    const quoted = ctx.prompt.match(/["']([^"']+)["']/);
    const text = quoted?.[1] || (lower.includes("draft") ? "DRAFT" : "CONFIDENTIAL");
    actions.push({
      id: makeActionId(),
      toolSlug: "add-watermark",
      label: `Watermark "${text}"`,
      reason: `Overlay "${text}" watermark across pages.`,
      options: { text, opacity: 0.25 },
    });
  }

  if (/\b(protect|encrypt|password)\b/.test(lower)) {
    const quoted = ctx.prompt.match(/["']([^"']+)["']/);
    actions.push({
      id: makeActionId(),
      toolSlug: "protect-pdf",
      label: "Protect PDF",
      reason: "Apply document protection flags.",
      options: { password: quoted?.[1] || "protected" },
    });
  }

  if (/\b(unlock|decrypt)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "unlock-pdf",
      label: "Unlock PDF",
      reason: "Remove owner restrictions.",
      options: { password: "" },
    });
  }

  if (/\b(ocr|searchable|scan text)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "ocr-pdf",
      label: "OCR PDF",
      reason: "Run Tesseract WASM text recognition.",
      options: { language: "eng" },
    });
  }

  if (/\b(split|every \d+ page)\b/.test(lower)) {
    const numMatch = lower.match(/every\s+(\d+)\s+page/);
    actions.push({
      id: makeActionId(),
      toolSlug: "split-pdf",
      label: "Split PDF",
      reason: "Split document into multiple PDFs (ZIP).",
      options: {
        mode: numMatch ? "every_n" : "each_page",
        everyN: numMatch ? Number.parseInt(numMatch[1], 10) : 1,
      },
    });
  }

  if (/\b(word|docx)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "pdf-to-word",
      label: "Convert to Word (.docx)",
      reason: "Export PDF text into an editable Word document.",
      options: {},
    });
  }

  if (/\b(excel|xlsx|spreadsheet|table)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "pdf-to-excel",
      label: "Convert to Excel (.xlsx)",
      reason: "Extract tabular data into Excel.",
      options: {},
    });
  }

  if (/\b(jpg|jpeg|png|image)\b/.test(lower)) {
    actions.push({
      id: makeActionId(),
      toolSlug: "pdf-to-jpg",
      label: "Export to Images (ZIP)",
      reason: "Render PDF pages as high-resolution images.",
      options: { dpi: "150", format: lower.includes("png") ? "png" : "jpeg" },
    });
  }

  // Fallback: match against tool catalog names
  if (actions.length === 0) {
    for (const tool of TOOL_CATALOG) {
      if (lower.includes(tool.name.toLowerCase())) {
        actions.push({
          id: makeActionId(),
          toolSlug: tool.slug,
          label: tool.name,
          reason: tool.description,
          options: {},
        });
        break;
      }
    }
  }

  return actions;
}
