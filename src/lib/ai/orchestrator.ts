import { z } from "zod";
import { parsePageSpec } from "../pdf/utils";
import {
  DESTRUCTIVE_TOOLS,
  getClarifyingQuestionForMissingParams,
  orderActionsByDependencies,
  resolveCanonicalToolSlug,
  TOOL_SPEC_BY_NAME,
  validateToolOptions,
} from "./tool-specs";
import type { PlannedToolAction } from "./planner";
import { TOOL_RETRIEVER } from "./retriever";

export const INSPECT_TOOLS = new Set(["search_pdf", "read_page", "search_tools"]);

export interface InspectionRequest {
  tool: "search_pdf" | "read_page" | "search_tools";
  params: Record<string, unknown>;
}

export interface OrchestrationContext {
  prompt: string;
  pageCount: number;
  fileCount: number;
  hasImages?: boolean;
  officeExts?: string[];
  confirmed?: boolean;
}

export type OrchestrationStatus =
  | "ready"
  | "chat"
  | "needs_clarification"
  | "needs_confirmation"
  | "needs_inspection"
  | "validation_error"
  | "no_match";

export interface ClarificationChoice {
  label: string;
  value: string;
}

export interface ClarificationSpec {
  question: string;
  toolSlug?: string;
  missingParam?: string;
  inputType: "text" | "password" | "number" | "choice";
  placeholder?: string;
  submitLabel?: string;
  choices?: ClarificationChoice[];
  originalPrompt: string;
}

export interface ClarificationReply {
  originalPrompt: string;
  toolSlug?: string;
  missingParam?: string;
  answer: string;
}

export interface OrchestrationResponse {
  status: OrchestrationStatus;
  source: string;
  model?: string;
  actions: PlannedToolAction[];
  reply?: string;
  question?: string;
  clarification?: ClarificationSpec;
  confirmationReason?: string;
  errors?: string[];
  retrievedTools: string[];
  inspectionRequests?: InspectionRequest[];
  dagReordered?: boolean;
}

const MUTATION_VERB_RE =
  /\b(merge|combine|split|remove|delete|extract|keep|rotate|turn|flip|compress|shrink|resize|scale|crop|watermark|stamp|redact|blur|pixelate|blackout|protect|encrypt|unlock|decrypt|sign|repair|ocr|convert|export|strip|filter|grayscale|sepia|invert|add\s+page\s+numbers|number\s+pages)\b/i;

export function isDocumentQuestion(prompt: string, hasImages?: boolean): boolean {
  if (hasImages) return false;
  if (MUTATION_VERB_RE.test(prompt)) return false;
  return /\b(summarize|summary|what\s+is\s+(?:this|it)|about|explain|describe|tell\s+me|what\s+does|what(?:'s|s)\s+on|read\s+page|key\s+points?|topics?|questions?|contents?)\b/i.test(
    prompt
  );
}

export function extractChatReplyText(rawText: string): string | null {
  const cleaned = stripThinking(rawText);
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    if (typeof parsed?.chat === "string" && parsed.chat.trim()) {
      return parsed.chat.trim();
    }
    if (typeof parsed?.reply === "string" && parsed.reply.trim()) {
      return parsed.reply.trim();
    }
  } catch {
    // Plain prose response
  }
  if (cleaned.startsWith("[") || cleaned.startsWith("{")) return null;
  return cleaned;
}

export function buildConversationalReply(ctx: {
  prompt: string;
  pageCount: number;
  fileCount: number;
  hasImages?: boolean;
  observations?: { tool: string; result: string }[];
}): string | null {
  const trimmed = ctx.prompt.trim();
  const lower = trimmed.toLowerCase();

  if (
    /^(?:hi|hello|hey|yo|hiya|good\s+(?:morning|afternoon|evening)|howdy)(?:\s+(?:there|ai|assistant|bot|buddy|friend))?[!.?\s]*$/i.test(
      trimmed
    )
  ) {
    const fileNote = ctx.hasImages
      ? `You have ${ctx.fileCount} image${ctx.fileCount === 1 ? "" : "s"} loaded.`
      : `You have ${ctx.fileCount} PDF${ctx.fileCount === 1 ? "" : "s"} loaded (${ctx.pageCount} page${ctx.pageCount === 1 ? "" : "s"}).`;
    return `Hi! ${fileNote} You can chat with me about your file, or tell me what edits you want (for example: "remove prime numbered pages", "compress balanced", "watermark with DRAFT", or "resize width 800px and convert to webp").`;
  }

  if (/^(?:thanks?|thank\s+you|thx|ty|awesome|great|nice|cool)[!.?\s]*$/i.test(trimmed)) {
    return "You're welcome! Let me know if you want to make any other edits or ask anything else about your files.";
  }

  if (/\b(who\s+are\s+you|what\s+can\s+you\s+do|help|capabilities|what\s+tools|features)\b/i.test(lower) && !MUTATION_VERB_RE.test(lower)) {
    return "I can chat about your uploaded PDFs and run 39 local PDF & image tools directly in your browser (merge, split, remove/extract/reorder pages, rotate, compress, watermark, redact, protect/unlock, convert to Word/Excel/PPT/JPG, resize, crop, blur, filters, and strip EXIF). Just tell me what you need in plain English.";
  }

  if (/\b(how\s+many\s+pages|page\s+count|number\s+of\s+pages)\b/i.test(lower) && !MUTATION_VERB_RE.test(lower)) {
    return ctx.hasImages
      ? `You currently have ${ctx.fileCount} image file${ctx.fileCount === 1 ? "" : "s"} loaded.`
      : `The active PDF currently has ${ctx.pageCount} page${ctx.pageCount === 1 ? "" : "s"}.`;
  }

  if (ctx.observations && ctx.observations.length > 0 && isDocumentQuestion(trimmed, ctx.hasImages)) {
    const obsText = ctx.observations
      .map((o) => o.result)
      .join("\n")
      .slice(0, 1200)
      .trim();
    return `Here is what I found in your document:\n\n${obsText}`;
  }

  return null;
}

interface RawToolCall {
  tool?: unknown;
  toolSlug?: unknown;
  action?: unknown;
  name?: unknown;
  label?: unknown;
  reason?: unknown;
  params?: unknown;
  arguments?: unknown;
  options?: unknown;
  clarify?: unknown;
}

export function stripThinking(text: string): string {
  let cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const openIdx = cleaned.indexOf("<think>");
  if (openIdx !== -1) {
    cleaned = cleaned.slice(0, openIdx);
  }
  return cleaned.trim();
}

function hasToolOrClarifyKey(obj: Record<string, unknown>): boolean {
  return (
    "toolSlug" in obj ||
    "tool" in obj ||
    "action" in obj ||
    "name" in obj ||
    "clarify" in obj
  );
}

/**
 * Tolerant JSON array/object extractor ported from src-working/app/llm_agent.py.
 */
export function extractJsonActions(raw: string): RawToolCall[] {
  const cleaned = stripThinking(raw)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (candidate: string): RawToolCall[] | null => {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (Array.isArray(parsed)) {
        const items = parsed.filter(
          (x): x is Record<string, unknown> =>
            typeof x === "object" && x !== null && !Array.isArray(x) && hasToolOrClarifyKey(x)
        );
        return items.length > 0 ? items : null;
      }
      if (typeof parsed === "object" && parsed !== null) {
        const rec = parsed as Record<string, unknown>;
        if (Array.isArray(rec.actions)) {
          return rec.actions.filter(
            (x): x is Record<string, unknown> =>
              typeof x === "object" && x !== null && !Array.isArray(x) && hasToolOrClarifyKey(x)
          );
        }
        if (hasToolOrClarifyKey(rec)) {
          return [rec];
        }
      }
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start !== -1 && end > start) {
    const sub = cleaned.slice(start, end + 1);
    const parsedSub = tryParse(sub) ?? tryParse(sub.replace(/}\]/g, "}}]"));
    if (parsedSub) return parsedSub;
  }

  const startObj = cleaned.indexOf("{");
  const endObj = cleaned.lastIndexOf("}");
  if (startObj !== -1 && endObj > startObj) {
    const parsedObj = tryParse(cleaned.slice(startObj, endObj + 1));
    if (parsedObj) return parsedObj;
  }

  return [];
}

export interface CanonicalizedTurn {
  clarification?: string;
  inspectCalls: InspectionRequest[];
  actionCalls: Array<{
    toolSlug: string;
    label?: string;
    reason?: string;
    options: Record<string, unknown>;
  }>;
  unknownTools: string[];
}

export function canonicalizeRawCalls(rawCalls: RawToolCall[]): CanonicalizedTurn {
  const inspectCalls: InspectionRequest[] = [];
  const actionCalls: CanonicalizedTurn["actionCalls"] = [];
  const unknownTools: string[] = [];

  for (const item of rawCalls) {
    if (typeof item.clarify === "string" && item.clarify.trim()) {
      return {
        clarification: item.clarify.trim(),
        inspectCalls: [],
        actionCalls: [],
        unknownTools: [],
      };
    }

    const rawTool = String(
      item.toolSlug ?? item.tool ?? item.action ?? item.name ?? ""
    )
      .trim()
      .toLowerCase();

    if (!rawTool) continue;

    let rawOptions: unknown = item.options ?? item.params ?? item.arguments ?? {};
    if (typeof rawOptions === "string") {
      try {
        rawOptions = JSON.parse(rawOptions) as unknown;
      } catch {
        rawOptions = {};
      }
    }
    const options =
      typeof rawOptions === "object" && rawOptions !== null && !Array.isArray(rawOptions)
        ? (rawOptions as Record<string, unknown>)
        : {};

    if (INSPECT_TOOLS.has(rawTool)) {
      inspectCalls.push({
        tool: rawTool as InspectionRequest["tool"],
        params: options,
      });
      continue;
    }

    const canonical = resolveCanonicalToolSlug(rawTool);
    if (!canonical) {
      unknownTools.push(rawTool);
      continue;
    }

    // Handle alias pdf_to_png -> pdf-to-jpg with format: "png"
    const finalOptions = { ...options };
    if (rawTool === "pdf_to_png" && finalOptions.format === undefined) {
      finalOptions.format = "png";
    }
    if (rawTool === "reverse_pages" && finalOptions.order === undefined) {
      finalOptions.order = "reverse";
    }

    actionCalls.push({
      toolSlug: canonical,
      label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : undefined,
      reason: typeof item.reason === "string" && item.reason.trim() ? item.reason.trim() : undefined,
      options: finalOptions,
    });
  }

  return { inspectCalls, actionCalls, unknownTools };
}

export interface ReflexionOutcome {
  ok: boolean;
  errors: string[];
  clarification?: string;
  clarificationTool?: string;
  clarificationParam?: string;
  groundingRejection?: string;
  validatedActions: PlannedToolAction[];
  dagReordered: boolean;
}

/**
 * Single source of truth for human-readable verified action labels derived
 * strictly from canonicalized options (never stale LLM text).
 */
export function buildVerifiedActionLabel(
  toolSlug: string,
  opts: Record<string, unknown>,
  fallback?: string
): string {
  if (toolSlug === "add-watermark" && typeof opts.text === "string" && opts.text.trim()) {
    return `Watermark "${opts.text}"`;
  }
  if (toolSlug === "remove-pages" && typeof opts.pages === "string" && opts.pages.trim()) {
    return `Remove pages (${opts.pages})`;
  }
  if (toolSlug === "extract-pages" && typeof opts.pages === "string" && opts.pages.trim()) {
    return `Extract pages (${opts.pages})`;
  }
  if (toolSlug === "organize-pdf") {
    return opts.order === "reverse"
      ? "Reverse pages"
      : typeof opts.order === "string" && opts.order.trim()
        ? `Reorder pages (${opts.order})`
        : "Organize pages";
  }
  if (toolSlug === "split-pdf") {
    if (opts.mode === "each_page") return "Split each page (ZIP)";
    if (opts.mode === "every_n") return `Split every ${String(opts.everyN ?? 1)} page(s)`;
    if (opts.mode === "ranges" && typeof opts.ranges === "string") {
      return `Split range (${opts.ranges})`;
    }
    return "Split PDF";
  }
  if (toolSlug === "rotate-pdf") {
    return `Rotate ${String(opts.angle ?? 90)}°`;
  }
  if (toolSlug === "protect-pdf") return "Protect PDF";
  if (toolSlug === "unlock-pdf") return "Unlock PDF";
  if (toolSlug === "crop-pdf" && opts.marginPt !== undefined) {
    return `Crop ${String(opts.marginPt)}pt margins`;
  }
  if (toolSlug === "sign-pdf" && typeof opts.signerName === "string" && opts.signerName.trim()) {
    return `Sign as "${opts.signerName}"`;
  }
  if (toolSlug === "redact-pdf") {
    const terms = Array.isArray(opts.terms) ? opts.terms.map(String) : [];
    return terms.length > 0
      ? `Redact "${terms.join(", ")}"`
      : opts.autoDetectPii
        ? "Redact PII"
        : "Redact region";
  }
  if (toolSlug === "pdf-to-word") return "Convert to Word (.docx)";
  if (toolSlug === "pdf-to-excel") return "Convert to Excel (.xlsx)";
  if (toolSlug === "pdf-to-powerpoint") return "Convert to PowerPoint (.pptx)";
  if (toolSlug === "pdf-to-jpg") {
    return `Export to ${String(opts.format ?? "jpeg").toUpperCase()} (ZIP)`;
  }
  return fallback || toolSlug;
}

/**
 * Verifies an LLM-supplied password actually came from a password/protect clause
 * in the user prompt — preventing hallucinations like grabbing "recursion" from
 * "redact the word recursion" when the user only wrote "secure it".
 */
export function isPasswordGroundedInPrompt(
  password: string,
  userPrompt: string
): boolean {
  const pw = password.trim();
  if (!pw) return false;
  const escaped = pw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`\\b(?:password|pass|pwd|passcode|pin)\\s*(?:is|=|:|of)?\\s*["']?${escaped}["']?`, "i"),
    new RegExp(`\\b(?:protect|encrypt|lock|secure|unlock|decrypt)(?:\\s+(?:it|this|the|my|pdf|file|document)){0,3}\\s+(?:with|using|as|by)\\s+(?:password\\s+)?["']?${escaped}["']?`, "i"),
  ];
  return patterns.some((re) => re.test(userPrompt));
}

function isPageSpecGroundedInPrompt(
  pageSpec: string,
  userPrompt: string,
  pageCount: number
): boolean {
  const spec = pageSpec.trim().toLowerCase();
  const lower = userPrompt.toLowerCase();
  if (!spec) return false;
  if (spec === "all") return /\b(all|every)\s+pages?\b|\bentire\b|\bwhole\b/.test(lower);
  if (spec === "odd") return /\bodd\b/.test(lower);
  if (spec === "even") return /\beven\b/.test(lower);

  const tokens = spec.split(",").map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return false;

  // Allow natural-language references matching document bounds (e.g. "last page" -> pageCount)
  const hasFirst = /\bfirst\b/.test(lower);
  const hasLast = /\blast\b/.test(lower);
  const promptNumbers = new Set(
    (lower.match(/\b\d+\b/g) ?? []).map((n) => Number.parseInt(n, 10))
  );

  for (const token of tokens) {
    if (token.includes("-")) {
      const [aStr, bStr] = token.split("-", 2);
      const a = Number.parseInt(aStr, 10);
      const b = Number.parseInt(bStr, 10);
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      const aGrounded = promptNumbers.has(a) || (hasFirst && a === 1) || (hasLast && pageCount > 0 && a === pageCount);
      const bGrounded = promptNumbers.has(b) || (hasLast && pageCount > 0 && b === pageCount);
      // Also allow "first N pages" (1-N) and "last N pages" ((total-N+1)-total)
      const firstN = lower.match(/\bfirst\s+(\d+)\s+pages?\b/);
      const lastN = lower.match(/\blast\s+(\d+)\s+pages?\b/);
      const isFirstN = Boolean(firstN && a === 1 && b === Number.parseInt(firstN[1], 10));
      const isLastN = Boolean(
        lastN &&
          pageCount > 0 &&
          b === pageCount &&
          a === Math.max(1, pageCount - Number.parseInt(lastN[1], 10) + 1)
      );
      if (!(aGrounded && bGrounded) && !isFirstN && !isLastN) return false;
    } else {
      const p = Number.parseInt(token, 10);
      if (Number.isNaN(p)) return false;
      const ok =
        promptNumbers.has(p) ||
        (hasFirst && p === 1) ||
        (hasLast && pageCount > 0 && p === pageCount);
      if (!ok) return false;
    }
  }
  return true;
}

export interface GroundingCheckResult {
  grounded: boolean;
  missingParam?: string;
  question?: string;
  reason?: string;
}

/**
 * Universal Parameter-Grounding Invariant:
 * Every required user-intent parameter emitted by an LLM MUST be grounded in
 * the actual user prompt. If the model invents a parameter (e.g. pages:"odd"
 * for "hey i want to remove some pages", text:"CONFIDENTIAL" for "watermark it",
 * or password:"recursion" for "secure it"), block execution and return a
 * clarification prompt that opens the tool's visual editor cleanly.
 */
export function checkParameterGrounding(
  toolSlug: string,
  opts: Record<string, unknown>,
  userPrompt: string,
  pageCount: number
): GroundingCheckResult {
  const lower = userPrompt.toLowerCase();

  switch (toolSlug) {
    case "remove-pages": {
      const pages = typeof opts.pages === "string" ? opts.pages : "";
      if (!isPageSpecGroundedInPrompt(pages, userPrompt, pageCount)) {
        return {
          grounded: false,
          missingParam: "pages",
          question: 'Which page(s) would you like to remove? Select them on the grid below or enter ranges (e.g., "2", "1,3-4", "odd", or "even").',
          reason: `remove-pages.pages="${pages}" is not grounded in prompt`,
        };
      }
      return { grounded: true };
    }

    case "extract-pages": {
      const pages = typeof opts.pages === "string" ? opts.pages : "";
      if (!isPageSpecGroundedInPrompt(pages, userPrompt, pageCount)) {
        return {
          grounded: false,
          missingParam: "pages",
          question: 'Which page(s) would you like to extract/keep? Select them below or enter ranges (e.g., "1-3", "odd", or "last page").',
          reason: `extract-pages.pages="${pages}" is not grounded in prompt`,
        };
      }
      return { grounded: true };
    }

    case "split-pdf": {
      const mode = String(opts.mode ?? "");
      if (mode === "each_page") {
        if (!/\b(each|every)\s+page\b|\bindividual\b|\bseparate\s+pages?\b|\bburst\b/.test(lower)) {
          return {
            grounded: false,
            missingParam: "mode",
            question: "How would you like to split this PDF: each page separately, every N pages, or custom page ranges?",
            reason: 'split-pdf.mode="each_page" is not grounded in prompt',
          };
        }
        return { grounded: true };
      }
      if (mode === "every_n") {
        const n = Number(opts.everyN ?? 0);
        const hasN = n > 0 && new RegExp(`\\b${n}\\b`).test(lower);
        if (!hasN) {
          return {
            grounded: false,
            missingParam: "everyN",
            question: "How many pages should be in each split file? Configure the split mode below.",
            reason: `split-pdf.everyN=${String(opts.everyN)} is not grounded in prompt`,
          };
        }
        return { grounded: true };
      }
      if (mode === "ranges") {
        const ranges = typeof opts.ranges === "string" ? opts.ranges : "";
        if (!isPageSpecGroundedInPrompt(ranges, userPrompt, pageCount)) {
          return {
            grounded: false,
            missingParam: "ranges",
            question: 'Which page ranges should I split? Select pages below or enter ranges (e.g., "1-3,5").',
            reason: `split-pdf.ranges="${ranges}" is not grounded in prompt`,
          };
        }
        return { grounded: true };
      }
      return {
        grounded: false,
        missingParam: "mode",
        question: "How would you like to split this PDF: each page separately, every N pages, or custom page ranges?",
        reason: `split-pdf.mode="${mode}" is missing/invalid`,
      };
    }

    case "organize-pdf": {
      const order = typeof opts.order === "string" ? opts.order.trim().toLowerCase() : "";
      if (order === "reverse") {
        if (!/\b(reverse|backwards?|flip\s+order|invert\s+order|last\s+to\s+first)\b/.test(lower)) {
          return {
            grounded: false,
            missingParam: "order",
            question: "How would you like to reorder the pages? Drag and arrange them below.",
            reason: 'organize-pdf.order="reverse" is not grounded in prompt',
          };
        }
        return { grounded: true };
      }
      const nums = order.split(",").map((s) => Number.parseInt(s.trim(), 10));
      const allGrounded =
        nums.length > 0 &&
        nums.every((n) => Number.isInteger(n) && new RegExp(`\\b${n}\\b`).test(lower));
      if (!allGrounded) {
        return {
          grounded: false,
          missingParam: "order",
          question: "How would you like to reorder the pages? Drag and arrange them below.",
          reason: `organize-pdf.order="${order}" is not grounded in prompt`,
        };
      }
      return { grounded: true };
    }

    case "add-watermark": {
      const text = typeof opts.text === "string" ? opts.text.trim() : "";
      const hasImage = typeof opts.imageDataUrl === "string" && opts.imageDataUrl.length > 0;
      if (!text && !hasImage) {
        return {
          grounded: false,
          missingParam: "text",
          question: "What exact text would you like to use for the watermark?",
          reason: "add-watermark.text is empty",
        };
      }
      const genericWords = new Set([
        "watermark",
        "watermarks",
        "stamp",
        "pdf",
        "document",
        "file",
        "text",
        "my",
        "the",
      ]);
      const explicitlyQuoted =
        userPrompt.includes(`"${text}"`) || userPrompt.includes(`'${text}'`);
      const echoedWholeCommand =
        text.toLowerCase() === lower.trim() &&
        /\b(watermark|stamp|pdf|add)\b/.test(lower);
      if (
        text &&
        !explicitlyQuoted &&
        (genericWords.has(text.toLowerCase()) || echoedWholeCommand)
      ) {
        return {
          grounded: false,
          missingParam: "text",
          question: "What exact text would you like to use for the watermark?",
          reason: `add-watermark.text="${text}" is not user-specified watermark text`,
        };
      }
      if (text && !lower.includes(text.toLowerCase())) {
        return {
          grounded: false,
          missingParam: "text",
          question: "What exact text would you like to use for the watermark?",
          reason: `add-watermark.text="${text}" is not grounded in prompt`,
        };
      }
      if (
        typeof opts.pages === "string" &&
        opts.pages.trim().toLowerCase() !== "all" &&
        !isPageSpecGroundedInPrompt(opts.pages, userPrompt, pageCount)
      ) {
        opts.pages = "all";
      }
      return { grounded: true };
    }

    case "protect-pdf": {
      const pw = typeof opts.password === "string" ? opts.password : "";
      if (!pw.trim() || !isPasswordGroundedInPrompt(pw, userPrompt)) {
        return {
          grounded: false,
          missingParam: "password",
          question: "What exact password should I use to protect this PDF?",
          reason: "protect-pdf.password is not grounded in a password/protect clause",
        };
      }
      return { grounded: true };
    }

    case "sign-pdf": {
      const name = typeof opts.signerName === "string" ? opts.signerName.trim() : "";
      if (!name || !lower.includes(name.toLowerCase())) {
        return {
          grounded: false,
          missingParam: "signerName",
          question: "What name or signature text should I stamp onto the PDF?",
          reason: `sign-pdf.signerName="${name}" is not grounded in prompt`,
        };
      }
      return { grounded: true };
    }

    case "crop-pdf": {
      const margin = opts.marginPt;
      const numStr = margin !== undefined ? String(margin) : "";
      if (!numStr || !new RegExp(`\\b${numStr.replace(".", "\\.")}\\b`).test(lower)) {
        return {
          grounded: false,
          missingParam: "marginPt",
          question: "How many points should I trim from the margins? Adjust the crop preview below.",
          reason: `crop-pdf.marginPt=${numStr} is not grounded in prompt`,
        };
      }
      return { grounded: true };
    }

    case "redact-pdf": {
      const terms = Array.isArray(opts.terms) ? opts.terms.map(String) : [];
      const hasUngroundedTerm = terms.some((t) => !lower.includes(t.toLowerCase()));
      if (hasUngroundedTerm) {
        return {
          grounded: false,
          missingParam: "terms",
          question: "Which exact word(s) or regions should I redact? Select them in the studio below.",
          reason: "redact-pdf.terms contains value not grounded in prompt",
        };
      }
      if (
        opts.autoDetectPii === true &&
        terms.length === 0 &&
        !opts.box &&
        !opts.boxes &&
        !/\b(pii|email|emails|phone|phones|ssn|credit\s*card|card\s*number|sensitive|personal\s*(?:info|data))\b/.test(lower)
      ) {
        return {
          grounded: false,
          missingParam: "box",
          question: "What should I redact: draw boxes below, enter exact words, or enable Auto-detect PII?",
          reason: "redact-pdf.autoDetectPii=true is not grounded in prompt",
        };
      }
      if (typeof opts.box === "string" && !opts.box.split(",").every((p) => lower.includes(p.trim()))) {
        return {
          grounded: false,
          missingParam: "box",
          question: "Draw the exact region(s) to redact on the page preview below.",
          reason: `redact-pdf.box="${opts.box}" is not grounded in prompt`,
        };
      }
      if (
        terms.length > 0 &&
        opts.page !== undefined &&
        !isPageSpecGroundedInPrompt(String(opts.page), userPrompt, pageCount)
      ) {
        delete opts.page;
      }
      return { grounded: true };
    }

    case "edit-pdf": {
      if (typeof opts.findText === "string" && !lower.includes(opts.findText.toLowerCase())) {
        return {
          grounded: false,
          missingParam: "findText",
          question: "What exact text should I find and replace (or insert)?",
          reason: `edit-pdf.findText="${opts.findText}" is not grounded in prompt`,
        };
      }
      if (typeof opts.text === "string" && !lower.includes(opts.text.toLowerCase())) {
        return {
          grounded: false,
          missingParam: "text",
          question: "What exact text should I insert onto the PDF?",
          reason: `edit-pdf.text="${opts.text}" is not grounded in prompt`,
        };
      }
      return { grounded: true };
    }

    case "pdf-to-jpg": {
      if (!/\b(jpg|jpeg|png|images?|pics?|pictures?|photos?|render|dpi|raster|export\s+(?:as|to)\s+image|convert\s+to\s+image)\b/.test(lower)) {
        return {
          grounded: false,
          question:
            'I did not see a request to export images. What would you like to do with this PDF (for example, add a watermark/label, edit text, rotate, compress, or convert to another format)?',
          reason: "tool_choice: pdf-to-jpg is not grounded in prompt",
        };
      }
      if (opts.dpi !== undefined) {
        const dpiStr = String(opts.dpi);
        if (!new RegExp(`\\b${dpiStr}\\b`).test(lower)) {
          opts.dpi = "150";
        }
      }
      return { grounded: true };
    }

    case "pdf-to-word": {
      if (!/\b(word|docx|doc|editable\s+doc)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to convert this PDF to Word (.docx), or perform a different edit?",
          reason: "tool_choice: pdf-to-word is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "pdf-to-excel": {
      if (!/\b(excel|xlsx|spreadsheet|csv|tables?|tabular|sheet)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to extract data into Excel (.xlsx), or perform a different edit?",
          reason: "tool_choice: pdf-to-excel is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "pdf-to-powerpoint": {
      if (!/\b(powerpoint|pptx|ppt|slides?|presentation|deck)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to convert this PDF to PowerPoint (.pptx), or perform a different edit?",
          reason: "tool_choice: pdf-to-powerpoint is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "pdf-to-pdfa": {
      if (!/\b(pdf\/?a|archiv\w*|iso\s*19005|long[\s-]*term)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to convert this PDF to archival PDF/A format, or perform a different edit?",
          reason: "tool_choice: pdf-to-pdfa is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "word-to-pdf": {
      if (!/\b(word|docx|doc)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Upload a .docx Word file to convert it to PDF, or clarify what you want to do.",
          reason: "tool_choice: word-to-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "excel-to-pdf": {
      if (!/\b(excel|xlsx|xls|spreadsheet|sheet)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Upload an .xlsx Excel file to convert it to PDF, or clarify what you want to do.",
          reason: "tool_choice: excel-to-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "powerpoint-to-pdf": {
      if (!/\b(powerpoint|pptx|ppt|slides?|presentation|deck)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Upload a .pptx PowerPoint file to convert it to PDF, or clarify what you want to do.",
          reason: "tool_choice: powerpoint-to-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "html-to-pdf": {
      if (!/\b(html|htm|webpage|web\s*page|markup|url|https?:)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to convert HTML content to PDF, or perform a different edit?",
          reason: "tool_choice: html-to-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "jpg-to-pdf":
    case "scan-to-pdf": {
      if (!/\b(jpg|jpeg|png|webp|images?|photos?|scans?|scanned|camera|pictures?)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Upload image files to convert them to PDF, or clarify what you want to do with your PDF.",
          reason: `tool_choice: ${toolSlug} is not grounded in prompt`,
        };
      }
      return { grounded: true };
    }

    case "compress-pdf": {
      if (!/\b(compress|shrink|smaller|reduce|size|optimiz\w*|optimis\w*|kb|mb|lightweight|email\s*size)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to compress this PDF to reduce file size, or perform a different edit?",
          reason: "tool_choice: compress-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "repair-pdf": {
      if (!/\b(repair|fix|corrupt\w*|broken|recover|damag\w*|unreadable|xref)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to repair this PDF, or perform a different edit?",
          reason: "tool_choice: repair-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "ocr-pdf": {
      if (!/\b(ocr|searchab\w*|scan\w*|recogni[sz]e|tesseract|extract\s+text|read\s+text)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to run OCR to make this PDF searchable, or perform a different edit?",
          reason: "tool_choice: ocr-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "merge-pdf": {
      if (!/\b(merge|combine|join|unite|concat\w*|append|together)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to merge your PDFs together, or perform a different edit?",
          reason: "tool_choice: merge-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "compare-pdf": {
      if (!/\b(compare|diff|difference\w*|changes?\s+between|versus|vs\b)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to compare two PDFs, or perform a different edit?",
          reason: "tool_choice: compare-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "rotate-pdf": {
      if (!/\b(rotate|turn|orientation|upside\s*down|sideways|landscape|portrait|90|180|270|clockwise)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to rotate pages in this PDF (and by what angle: 90°, 180°, or 270°)?",
          reason: "tool_choice: rotate-pdf is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "add-page-numbers": {
      if (!/\b(number\w*|paginat\w*|page\s*#)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to add page numbers to this PDF, or perform a different edit?",
          reason: "tool_choice: add-page-numbers is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "unlock-pdf": {
      if (!/\b(unlock|decrypt|unprotect|remove\s+password|strip\s+password|restrictions?)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to unlock/decrypt this PDF, or perform a different edit?",
          reason: "tool_choice: unlock-pdf is not grounded in prompt",
        };
      }
      if (typeof opts.password === "string" && opts.password.trim() && !isPasswordGroundedInPrompt(opts.password, userPrompt)) {
        delete opts.password;
      }
      return { grounded: true };
    }

    case "image-converter": {
      if (!/\b(convert|export|save|turn|to|webp|png|jpe?g|avif|bmp)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Which output image format would you like (WebP, PNG, JPG, AVIF, or BMP)?",
          reason: "tool_choice: image-converter is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "compress-image": {
      if (!/\b(compress|shrink|smaller|reduce|optimize|quality)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to compress this image?",
          reason: "tool_choice: compress-image is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "resize-image": {
      if (!/\b(resize|scale|width|height|dimensions?|px|%|\d+\s*[x×]\s*\d+)\b/.test(lower)) {
        return {
          grounded: false,
          question: "What dimensions (width/height) or percentage scale should I resize to?",
          reason: "tool_choice: resize-image is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "crop-image": {
      if (!/\b(crop|trim|cut)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to crop this image?",
          reason: "tool_choice: crop-image is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "rotate-flip-image": {
      if (!/\b(rotate|turn|flip|mirror|90|180|270)\b/.test(lower)) {
        return {
          grounded: false,
          question: "How would you like to rotate or flip this image?",
          reason: "tool_choice: rotate-flip-image is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "watermark-image": {
      if (!/\b(watermark|stamp|mark|label)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to add a watermark to this image?",
          reason: "tool_choice: watermark-image is not grounded in prompt",
        };
      }
      if (typeof opts.text === "string" && opts.text.trim()) {
        if (!lower.includes(opts.text.trim().toLowerCase())) {
          delete opts.text;
        }
      }
      return { grounded: true };
    }

    case "blur-redact-image": {
      if (!/\b(blur|pixelate|blackout|redact|mask|censor)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to blur, pixelate, or black out a region in this image?",
          reason: "tool_choice: blur-redact-image is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "image-filters": {
      if (!/\b(grayscale|greyscale|black\s+and\s+white|sepia|invert|brightness|contrast|saturation|filter|tone)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Which color or tone filter would you like to apply?",
          reason: "tool_choice: image-filters is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "strip-image-metadata": {
      if (!/\b(exif|metadata|strip|clean|privacy|remove\s+(?:exif|metadata))\b/.test(lower)) {
        return {
          grounded: false,
          question: "Did you want to strip EXIF/metadata from this image?",
          reason: "tool_choice: strip-image-metadata is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    case "svg-to-image": {
      if (!/\b(svg|raster|png|jpe?g|webp)\b/.test(lower)) {
        return {
          grounded: false,
          question: "Which format should I rasterize this SVG to (PNG, JPG, or WebP)?",
          reason: "tool_choice: svg-to-image is not grounded in prompt",
        };
      }
      return { grounded: true };
    }

    default:
      // Default-DENY: any unrecognized tool slug must never silently pass grounding!
      return {
        grounded: false,
        question: "I wasn't sure which PDF tool matches your request. Could you clarify what you'd like to do?",
        reason: `tool_choice: ${toolSlug} has no grounding rule`,
      };
  }
}

/**
 * Pure structural, schema-strict, and parameter-grounded Reflexion validator.
 * Rejects unknown option keys AND ungrounded LLM-invented parameters so the
 * agent NEVER executes arbitrary defaults on incomplete instructions.
 */
export function reflexionValidateActions(
  actionCalls: CanonicalizedTurn["actionCalls"],
  ctx: Pick<OrchestrationContext, "pageCount" | "fileCount"> & {
    userPrompt?: string;
    hasImages?: boolean;
    skipPasswordGrounding?: boolean;
    skipGrounding?: boolean;
  },
  idPrefix: string
): ReflexionOutcome {
  const errors: string[] = [];
  const validated: PlannedToolAction[] = [];

  // Strip hallucinated jpg-to-pdf / scan-to-pdf when session has no images and other PDF actions exist
  let filteredCalls =
    ctx.hasImages === false &&
    actionCalls.some((c) => c.toolSlug !== "jpg-to-pdf" && c.toolSlug !== "scan-to-pdf")
      ? actionCalls.filter((c) => c.toolSlug !== "jpg-to-pdf" && c.toolSlug !== "scan-to-pdf")
      : actionCalls;

  // Strip non-PDF export tools when user explicitly asks to keep as PDF / not convert
  if (ctx.userPrompt && isKeepAsPdfCorrection(ctx.userPrompt)) {
    const EXPORT_TOOLS = new Set([
      "pdf-to-word",
      "pdf-to-excel",
      "pdf-to-powerpoint",
      "pdf-to-jpg",
    ]);
    filteredCalls = filteredCalls.filter((c) => !EXPORT_TOOLS.has(c.toolSlug));
  }

  for (let i = 0; i < filteredCalls.length; i++) {
    const call = filteredCalls[i];
    const spec = TOOL_SPEC_BY_NAME.get(call.toolSlug);
    if (!spec) {
      errors.push(`Unknown tool "${call.toolSlug}".`);
      continue;
    }

    // 1. Check underspecified required params BEFORE falling back to schema errors
    if (Object.keys(call.options).length === 0) {
      const clarify = getClarifyingQuestionForMissingParams(call.toolSlug, call.options);
      if (clarify) {
        return {
          ok: false,
          errors: [],
          clarification: clarify,
          clarificationTool: call.toolSlug,
          validatedActions: [],
          dagReordered: false,
        };
      }
    }

    // 1b. Universal Parameter-Grounding Invariant: block ANY ungrounded LLM-invented value!
    if (ctx.userPrompt && !ctx.skipGrounding) {
      const skipThisTool =
        ctx.skipPasswordGrounding && call.toolSlug === "protect-pdf";
      if (!skipThisTool) {
        const grounding = checkParameterGrounding(
          call.toolSlug,
          call.options,
          ctx.userPrompt,
          ctx.pageCount
        );
        if (!grounding.grounded) {
          return {
            ok: false,
            errors: [],
            clarification:
              grounding.question ??
              `Please specify the missing parameter for ${call.toolSlug}.`,
            clarificationTool: call.toolSlug,
            clarificationParam: grounding.missingParam,
            groundingRejection: grounding.reason,
            validatedActions: [],
            dagReordered: false,
          };
        }
      }
    }

    // 2. Strict Zod validation (rejects unrecognized keys like watermarkText!)
    const validation = validateToolOptions(call.toolSlug, call.options);
    if (!validation.ok) {
      errors.push(validation.error);
      continue;
    }

    const opts = validation.data;

    // 3. Structural & PDF-state invariants (mirrors src-working _reflexion_validate)
    if ((call.toolSlug === "merge-pdf" || call.toolSlug === "compare-pdf") && ctx.fileCount < 2) {
      errors.push(
        `${call.toolSlug} requires at least 2 uploaded PDF files (currently ${ctx.fileCount}).`
      );
      continue;
    }

    if (call.toolSlug === "remove-pages" && ctx.pageCount > 0) {
      try {
        const parsedPages = parsePageSpec(String(opts.pages ?? ""), ctx.pageCount);
        if (parsedPages.length >= ctx.pageCount) {
          errors.push(
            `remove-pages(${String(opts.pages)}) would delete all ${ctx.pageCount} pages. At least 1 page must remain; use extract-pages instead.`
          );
          continue;
        }
      } catch (err) {
        errors.push(
          `remove-pages validation failed: ${err instanceof Error ? err.message : String(err)}`
        );
        continue;
      }
    }

    if (call.toolSlug === "extract-pages" && ctx.pageCount > 0) {
      try {
        parsePageSpec(String(opts.pages ?? ""), ctx.pageCount);
      } catch (err) {
        errors.push(
          `extract-pages validation failed: ${err instanceof Error ? err.message : String(err)}`
        );
        continue;
      }
    }

    if (call.toolSlug === "rotate-pdf" && ctx.pageCount > 0 && opts.pages) {
      try {
        parsePageSpec(String(opts.pages), ctx.pageCount);
      } catch (err) {
        errors.push(
          `rotate-pdf validation failed: ${err instanceof Error ? err.message : String(err)}`
        );
        continue;
      }
    }

    if (call.toolSlug === "organize-pdf" && ctx.pageCount > 0) {
      const orderStr = String(opts.order ?? "").trim().toLowerCase();
      if (orderStr !== "reverse") {
        const nums = orderStr.split(",").map((s) => Number.parseInt(s.trim(), 10));
        const outOfRange = nums.filter((n) => !Number.isInteger(n) || n < 1 || n > ctx.pageCount);
        if (outOfRange.length > 0) {
          errors.push(
            `organize-pdf order contains out-of-range page(s): ${outOfRange.join(", ")} (document has ${ctx.pageCount} pages).`
          );
          continue;
        }
      }
    }

    // Build accurate, verified label from canonicalized validated options (never lying!)
    const label = buildVerifiedActionLabel(call.toolSlug, opts, call.label);

    validated.push({
      id: `${idPrefix}_${crypto.randomUUID().slice(0, 8)}_${i}`,
      toolSlug: call.toolSlug,
      label,
      reason: call.reason || spec.rule,
      options: opts,
      destructive: spec.destructive,
    });
  }

  if (errors.length > 0) {
    return {
      ok: false,
      errors,
      validatedActions: [],
      dagReordered: false,
    };
  }

  const { ordered, reordered } = orderActionsByDependencies(validated);
  return {
    ok: true,
    errors: [],
    validatedActions: ordered,
    dagReordered: reordered,
  };
}

export function executeSearchTools(
  query: string,
  ctx: Pick<OrchestrationContext, "fileCount" | "hasImages" | "officeExts">
): { observation: string; names: string[] } {
  const specs = TOOL_RETRIEVER.retrieve(query, {
    topK: 4,
    fileCount: ctx.fileCount,
    hasImages: ctx.hasImages,
    officeExts: ctx.officeExts,
  });
  const lines = specs.map((s) => `- ${s.name}:${s.schemaHint} (${s.rule})`);
  return {
    observation: `Discovered tools:\n${lines.join("\n")}`,
    names: specs.map((s) => s.name),
  };
}

/**
 * Redacts sensitive fields (password, base64 image payloads) before writing
 * structured diagnostic logs to Workers Observability.
 */
export function redactOptionsForLog(
  options: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(options)) {
    if (k.toLowerCase().includes("password")) {
      out[k] = typeof v === "string" && v.length > 0 ? `[REDACTED:${v.length}]` : "";
    } else if (k === "imageDataUrl" && typeof v === "string") {
      out[k] = `[DATA_URL:${v.length}]`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Evaluates whether a validated plan requires explicit user confirmation
 * before mutating the document (Safety Gate for destructive/irreversible tools).
 */
export function buildConfirmationGate(
  actions: PlannedToolAction[],
  confirmed?: boolean
): { required: boolean; reason?: string } {
  if (confirmed) return { required: false };
  const destructive = actions.filter((a) => DESTRUCTIVE_TOOLS.has(a.toolSlug));
  if (destructive.length === 0) return { required: false };

  const summary = destructive
    .map((a) => {
      if (a.toolSlug === "redact-pdf") return `irreversibly redact (${a.label})`;
      if (a.toolSlug === "remove-pages") {
        return `delete page(s) ${String(a.options.pages ?? "")}`;
      }
      if (a.toolSlug === "unlock-pdf") return "decrypt / remove restrictions from the PDF";
      return a.label;
    })
    .join(", ");

  return {
    required: true,
    reason: `This plan includes a destructive or security-sensitive action: ${summary}. Please confirm before executing.`,
  };
}

export const ModelTextResponseSchema = z.union([
  z.object({
    choices: z
      .array(
        z.object({
          message: z.object({ content: z.string().nullable().optional() }).optional(),
        })
      )
      .min(1),
  }),
  z.object({
    response: z.string(),
  }),
]);

export function extractModelText(payload: unknown): string {
  const parsed = ModelTextResponseSchema.safeParse(payload);
  if (!parsed.success) return "";
  if ("response" in parsed.data) return parsed.data.response;
  return parsed.data.choices[0]?.message?.content ?? "";
}

/**
 * Builds structured UI metadata for a clarifying question so the frontend can
 * render an inline input/quick-pick card and bind the follow-up answer verbatim
 * to the pending tool call.
 */
export function buildClarificationSpec(
  question: string,
  originalPrompt: string,
  toolSlug?: string,
  missingParam?: string
): ClarificationSpec {
  const lowerQ = question.toLowerCase();
  const inferredTool =
    toolSlug ??
    (lowerQ.includes("watermark")
      ? "add-watermark"
      : lowerQ.includes("password")
        ? "protect-pdf"
        : lowerQ.includes("split")
          ? "split-pdf"
          : lowerQ.includes("remove") || lowerQ.includes("delete")
            ? "remove-pages"
            : lowerQ.includes("extract") || lowerQ.includes("keep")
              ? "extract-pages"
              : lowerQ.includes("crop") || lowerQ.includes("margin")
                ? "crop-pdf"
                : lowerQ.includes("redact") || lowerQ.includes("pii")
                  ? "redact-pdf"
                  : lowerQ.includes("sign")
                    ? "sign-pdf"
                    : lowerQ.includes("replace") || lowerQ.includes("insert")
                      ? "edit-pdf"
                      : undefined);

  switch (inferredTool) {
    case "add-watermark":
      return {
        question,
        toolSlug: "add-watermark",
        missingParam: missingParam ?? "text",
        inputType: "text",
        placeholder: "e.g. 24429",
        submitLabel: "Apply Watermark",
        choices: [
          { label: "CONFIDENTIAL", value: "CONFIDENTIAL" },
          { label: "DRAFT", value: "DRAFT" },
          { label: "COPY", value: "COPY" },
        ],
        originalPrompt,
      };
    case "protect-pdf":
      return {
        question,
        toolSlug: "protect-pdf",
        missingParam: missingParam ?? "password",
        inputType: "password",
        placeholder: "Enter exact password",
        submitLabel: "Protect PDF",
        originalPrompt,
      };
    case "split-pdf":
      return {
        question,
        toolSlug: "split-pdf",
        missingParam: missingParam ?? "mode",
        inputType: "text",
        placeholder: 'e.g. "every 2 pages" or "1-3,5"',
        submitLabel: "Split PDF",
        choices: [
          { label: "Each page", value: "each_page" },
          { label: "Every 2 pages", value: "every 2 pages" },
          { label: "Every 3 pages", value: "every 3 pages" },
        ],
        originalPrompt,
      };
    case "remove-pages":
      return {
        question,
        toolSlug: "remove-pages",
        missingParam: missingParam ?? "pages",
        inputType: "text",
        placeholder: 'e.g. "2", "1,3-4", "odd", "even"',
        submitLabel: "Continue",
        choices: [
          { label: "Page 1", value: "1" },
          { label: "Odd pages", value: "odd" },
          { label: "Even pages", value: "even" },
        ],
        originalPrompt,
      };
    case "extract-pages":
      return {
        question,
        toolSlug: "extract-pages",
        missingParam: missingParam ?? "pages",
        inputType: "text",
        placeholder: 'e.g. "1-3", "odd", "last page"',
        submitLabel: "Extract Pages",
        choices: [
          { label: "First page", value: "1" },
          { label: "Odd pages", value: "odd" },
          { label: "Even pages", value: "even" },
        ],
        originalPrompt,
      };
    case "crop-pdf":
      return {
        question,
        toolSlug: "crop-pdf",
        missingParam: missingParam ?? "marginPt",
        inputType: "number",
        placeholder: "Margin in pt (e.g. 24)",
        submitLabel: "Crop PDF",
        choices: [
          { label: "18 pt", value: "18" },
          { label: "24 pt", value: "24" },
          { label: "36 pt", value: "36" },
          { label: "48 pt", value: "48" },
        ],
        originalPrompt,
      };
    case "redact-pdf":
      return {
        question,
        toolSlug: "redact-pdf",
        missingParam: missingParam ?? "box",
        inputType: "text",
        placeholder: 'e.g. "auto PII" or "10,10,80,15"',
        submitLabel: "Review Redaction",
        choices: [
          { label: "Auto-detect PII (Email, Phone, SSN)", value: "auto_pii" },
        ],
        originalPrompt,
      };
    case "sign-pdf":
      return {
        question,
        toolSlug: "sign-pdf",
        missingParam: missingParam ?? "signerName",
        inputType: "text",
        placeholder: "Enter exact signer name",
        submitLabel: "Sign PDF",
        originalPrompt,
      };
    case "edit-pdf":
      return {
        question,
        toolSlug: "edit-pdf",
        missingParam: missingParam ?? "text",
        inputType: "text",
        placeholder: 'e.g. Replace "old" with "new"',
        submitLabel: "Apply Edit",
        originalPrompt,
      };
    default:
      return {
        question,
        toolSlug: inferredTool,
        missingParam,
        inputType: "text",
        placeholder: "Type your answer...",
        submitLabel: "Send",
        originalPrompt,
      };
  }
}

export type ClarificationBindingResult =
  | { kind: "action"; action: { toolSlug: string; label?: string; reason?: string; options: Record<string, unknown> } }
  | { kind: "replan"; prompt: string }
  | { kind: "error"; error: string };

/**
 * Deterministically binds a user's clarification reply directly into the
 * pending tool's strict option object — zero regex/LLM drift or preset substitution.
 */
function isPrimeNumber(n: number): boolean {
  if (n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  for (let i = 3; i * i <= n; i += 2) {
    if (n % i === 0) return false;
  }
  return true;
}

/**
 * Resolves natural-language page expressions ("prime numbers", "odd", "even",
 * "last page", "first 3 pages", "remove pages 2, 4-6") into a strict PAGE_SPEC string.
 */
export function resolvePageSelectionExpression(
  input: string,
  pageCount: number
): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  if (/^(?:all|odd|even|\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)$/i.test(trimmed)) {
    return trimmed.replace(/\s+/g, "").toLowerCase();
  }

  if (/\bprime\b/.test(lower)) {
    if (pageCount < 2) return null;
    const primes: number[] = [];
    for (let p = 2; p <= pageCount; p++) {
      if (isPrimeNumber(p)) primes.push(p);
    }
    return primes.length > 0 ? primes.join(",") : null;
  }

  if (/\b(?:composite|non[-\s]?prime)\b/.test(lower)) {
    if (pageCount < 4) return null;
    const comps: number[] = [];
    for (let n = 4; n <= pageCount; n++) {
      if (!isPrimeNumber(n)) comps.push(n);
    }
    return comps.length > 0 ? comps.join(",") : null;
  }

  if (/\blast\s+page\b/.test(lower) && pageCount > 0) return String(pageCount);
  if (/\bfirst\s+page\b/.test(lower)) return "1";
  if (/\bodd\b/.test(lower)) return "odd";
  if (/\beven\b/.test(lower)) return "even";
  if (/\ball\b/.test(lower)) return "all";

  const lastN = lower.match(/\blast\s+(\d+)\s+pages?\b/);
  if (lastN?.[1] && pageCount > 0) {
    const n = Math.min(pageCount, Number.parseInt(lastN[1], 10));
    return `${pageCount - n + 1}-${pageCount}`;
  }

  const firstN = lower.match(/\bfirst\s+(\d+)\s+pages?\b/);
  if (firstN?.[1]) {
    const n = pageCount > 0
      ? Math.min(pageCount, Number.parseInt(firstN[1], 10))
      : Number.parseInt(firstN[1], 10);
    return `1-${n}`;
  }

  const pageClause = lower.match(
    /\bpages?\s+(\d+(?:\s*-\s*\d+)?(?:\s*(?:,|and)\s*\d+(?:\s*-\s*\d+)?)*)/
  );
  if (pageClause?.[1]) {
    return pageClause[1].replace(/\s+and\s+/g, ",").replace(/\s+/g, "");
  }

  const matches = lower.match(/\b\d+(?:\s*-\s*\d+)?\b/g);
  if (matches && matches.length > 0) {
    return matches.map((m) => m.replace(/\s+/g, "")).join(",");
  }

  return null;
}

export function resolveClarificationReply(
  reply: ClarificationReply,
  pageCount: number
): ClarificationBindingResult {
  const answer = reply.answer.trim();
  if (!answer) {
    return { kind: "error", error: "Please provide a non-empty answer." };
  }

  switch (reply.toolSlug) {
    case "add-watermark":
      return {
        kind: "action",
        action: {
          toolSlug: "add-watermark",
          label: `Watermark "${answer}"`,
          reason: `Overlay "${answer}" watermark verbatim across pages.`,
          options: { text: answer, opacity: 0.25 },
        },
      };

    case "protect-pdf":
      return {
        kind: "action",
        action: {
          toolSlug: "protect-pdf",
          label: "Protect PDF",
          reason: "Apply document protection using the supplied password.",
          options: { password: answer },
        },
      };

    case "sign-pdf":
      return {
        kind: "action",
        action: {
          toolSlug: "sign-pdf",
          label: `Sign as "${answer}"`,
          reason: `Stamp signature "${answer}" onto page 1.`,
          options: { signerName: answer, page: 1 },
        },
      };

    case "remove-pages": {
      const pages = resolvePageSelectionExpression(answer, pageCount);
      if (!pages) {
        return {
          kind: "error",
          error: `Could not understand page selection "${answer}". Use numbers/ranges like "1,3-5", "odd", "even", or "prime numbers".`,
        };
      }
      return {
        kind: "action",
        action: {
          toolSlug: "remove-pages",
          label: `Remove pages (${pages})`,
          reason: `Delete page(s) ${pages} from the document.`,
          options: { pages },
        },
      };
    }

    case "extract-pages": {
      const pages = resolvePageSelectionExpression(answer, pageCount);
      if (!pages) {
        return {
          kind: "error",
          error: `Could not understand page selection "${answer}". Use numbers/ranges like "1,3-5", "odd", "even", or "prime numbers".`,
        };
      }
      return {
        kind: "action",
        action: {
          toolSlug: "extract-pages",
          label: `Extract pages (${pages})`,
          reason: `Keep only page(s) ${pages}.`,
          options: { pages, asZip: false },
        },
      };
    }

    case "crop-pdf": {
      const numMatch = answer.match(/-?\d+(?:\.\d+)?/);
      if (!numMatch) {
        return {
          kind: "error",
          error: `Expected a numeric margin in points (e.g. "24"), got "${answer}".`,
        };
      }
      const marginPt = Number.parseFloat(numMatch[0]);
      return {
        kind: "action",
        action: {
          toolSlug: "crop-pdf",
          label: `Crop ${marginPt}pt margins`,
          reason: `Trim ${marginPt}pt from all margins.`,
          options: { marginPt },
        },
      };
    }

    case "split-pdf": {
      const lower = answer.toLowerCase();
      if (lower === "each_page" || /\b(each|every)\s+page\b|\bindividual\b/.test(lower)) {
        return {
          kind: "action",
          action: {
            toolSlug: "split-pdf",
            label: "Split each page (ZIP)",
            reason: "Split document into individual single-page PDFs (ZIP).",
            options: { mode: "each_page" },
          },
        };
      }
      const everyMatch = lower.match(/(?:every\s+)?(\d+)\s*pages?/);
      if (everyMatch?.[1] && /every/.test(lower)) {
        const everyN = Number.parseInt(everyMatch[1], 10);
        return {
          kind: "action",
          action: {
            toolSlug: "split-pdf",
            label: `Split every ${everyN} page(s)`,
            reason: `Split document into chunks of ${everyN} page(s).`,
            options: { mode: "every_n", everyN },
          },
        };
      }
      const ranges = answer.replace(/\s+/g, "");
      return {
        kind: "action",
        action: {
          toolSlug: "split-pdf",
          label: `Split range (${ranges})`,
          reason: `Split custom page range ${ranges}.`,
          options: { mode: "ranges", ranges },
        },
      };
    }

    case "redact-pdf": {
      const lower = answer.toLowerCase();
      if (lower === "auto_pii" || /\b(auto|pii|email|phone|ssn|sensitive)\b/.test(lower)) {
        return {
          kind: "action",
          action: {
            toolSlug: "redact-pdf",
            label: "Redact PII",
            reason: "Auto-scan & irreversibly rasterize pages with PII.",
            options: { autoDetectPii: true },
          },
        };
      }
      const isBox = /^\s*(?:page\s+\d+\s+)?\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*$/i.test(answer);
      if (isBox) {
        const pageMatch = lower.match(/\bpage\s+(\d+)\b/);
        const boxMatch = answer.match(/([\d.,\s]+)\s*$/);
        const box = (boxMatch?.[1] ?? answer).replace(/\s+/g, "");
        const opts: Record<string, unknown> = { box, autoDetectPii: false };
        if (pageMatch?.[1]) opts.page = Number.parseInt(pageMatch[1], 10);
        return {
          kind: "action",
          action: {
            toolSlug: "redact-pdf",
            label: "Redact region",
            reason: `Irreversibly black-out region ${box}.`,
            options: opts,
          },
        };
      }
      // Treat plain text answers as exact word/term redaction (e.g. "recursion")
      const terms = answer
        .split(",")
        .map((t) => t.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
      return {
        kind: "action",
        action: {
          toolSlug: "redact-pdf",
          label: `Redact "${terms.join(", ")}"`,
          reason: `Search & irreversibly redact "${terms.join(", ")}".`,
          options: { terms },
        },
      };
    }

    default:
      return {
        kind: "replan",
        prompt: `${reply.originalPrompt} ${answer}`.trim(),
      };
  }
}

/**
 * Handles conversational follow-ups like "my bad keep it in pdf", "skip word",
 * or "without converting to word" using the previous planned prompt/actions.
 */
export function isKeepAsPdfCorrection(prompt: string): boolean {
  return /\b(?:keep\s+(?:it\s+)?(?:in|as)\s+pdf|stay\s+(?:in|as)\s+pdf|skip\s+(?:the\s+)?(?:word|docx|excel|xlsx|pptx|powerpoint|export|conver(?:t|sion))|don'?t\s+convert|no\s+(?:word|docx|conversion)|without\s+(?:converting|word|docx))\b/i.test(
    prompt
  );
}

/**
 * Strips non-PDF export steps (pdf-to-word/excel/pptx/jpg) when the user asks
 * to keep the output as PDF in a follow-up turn.
 */
export function stripExportStepsFromPrompt(originalPrompt: string): string {
  return originalPrompt
    .replace(/\b(?:and\s+)?convert(?:\s+it)?\s+to\s+(?:word|docx|excel|xlsx|powerpoint|pptx|jpg|jpeg|png|images?)\b/gi, "")
    .replace(/\b(?:and\s+)?export(?:\s+it)?\s+(?:to|as)\s+(?:word|docx|excel|xlsx|powerpoint|pptx|jpg|jpeg|png|images?)\b/gi, "")
    .replace(/\s*,\s*,/g, ",")
    .replace(/\s+/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "")
    .trim();
}
