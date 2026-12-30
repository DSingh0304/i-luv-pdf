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
  question?: string;
  clarification?: ClarificationSpec;
  confirmationReason?: string;
  errors?: string[];
  retrievedTools: string[];
  inspectionRequests?: InspectionRequest[];
  dagReordered?: boolean;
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
  validatedActions: PlannedToolAction[];
  dagReordered: boolean;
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
  // Must appear explicitly near a password/protect/encrypt/lock/secure/with/using keyword
  const patterns = [
    new RegExp(`\\b(?:password|pass|pwd|passcode|pin)\\s*(?:is|=|:|of)?\\s*["']?${escaped}["']?`, "i"),
    new RegExp(`\\b(?:protect|encrypt|lock|secure)(?:\\s+(?:it|this|the|my|pdf|file|document)){0,3}\\s+(?:with|using|as|by)\\s+(?:password\\s+)?["']?${escaped}["']?`, "i"),
  ];
  return patterns.some((re) => re.test(userPrompt));
}

/**
 * Pure structural, schema-strict, and environment-grounded Reflexion validator.
 * Rejects unknown option keys (e.g. `watermarkText` instead of `text`) so an LLM
 * or caller can NEVER silently drop user parameters and fall back to "CONFIDENTIAL".
 */
export function reflexionValidateActions(
  actionCalls: CanonicalizedTurn["actionCalls"],
  ctx: Pick<OrchestrationContext, "pageCount" | "fileCount"> & {
    userPrompt?: string;
    skipPasswordGrounding?: boolean;
  },
  idPrefix: string
): ReflexionOutcome {
  const errors: string[] = [];
  const validated: PlannedToolAction[] = [];

  for (let i = 0; i < actionCalls.length; i++) {
    const call = actionCalls[i];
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

    // 1b. Guard against hallucinated passwords from other clauses (e.g. "recursion")
    if (
      call.toolSlug === "protect-pdf" &&
      ctx.userPrompt &&
      !ctx.skipPasswordGrounding
    ) {
      const pw = typeof call.options.password === "string" ? call.options.password : "";
      if (!pw.trim() || !isPasswordGroundedInPrompt(pw, ctx.userPrompt)) {
        return {
          ok: false,
          errors: [],
          clarification: "What exact password should I use to protect this PDF?",
          clarificationTool: "protect-pdf",
          clarificationParam: "password",
          validatedActions: [],
          dagReordered: false,
        };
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
    let label = call.label || call.toolSlug;
    if (call.toolSlug === "add-watermark" && typeof opts.text === "string") {
      label = `Watermark "${opts.text}"`;
    } else if (call.toolSlug === "remove-pages" && typeof opts.pages === "string") {
      label = `Remove pages (${opts.pages})`;
    } else if (call.toolSlug === "extract-pages" && typeof opts.pages === "string") {
      label = `Extract pages (${opts.pages})`;
    } else if (call.toolSlug === "organize-pdf" && opts.order === "reverse") {
      label = "Reverse pages";
    } else if (call.toolSlug === "rotate-pdf") {
      label = `Rotate ${String(opts.angle)}°`;
    } else if (call.toolSlug === "protect-pdf") {
      label = "Protect PDF";
    } else if (call.toolSlug === "redact-pdf") {
      const terms = Array.isArray(opts.terms) ? opts.terms.map(String) : [];
      label = terms.length > 0 ? `Redact "${terms.join(", ")}"` : opts.autoDetectPii ? "Redact PII" : "Redact region";
    } else if (call.toolSlug === "pdf-to-word") {
      label = "Convert to Word (.docx)";
    } else if (call.toolSlug === "pdf-to-excel") {
      label = "Convert to Excel (.xlsx)";
    } else if (call.toolSlug === "pdf-to-powerpoint") {
      label = "Convert to PowerPoint (.pptx)";
    } else if (call.toolSlug === "pdf-to-jpg") {
      label = `Export to ${String(opts.format ?? "jpeg").toUpperCase()} (ZIP)`;
    }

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
      const lower = answer.toLowerCase();
      const pages =
        lower === "last page" && pageCount > 0
          ? String(pageCount)
          : lower === "first page"
            ? "1"
            : answer.replace(/\s+/g, "");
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
      const lower = answer.toLowerCase();
      const pages =
        lower === "last page" && pageCount > 0
          ? String(pageCount)
          : lower === "first page"
            ? "1"
            : answer.replace(/\s+/g, "");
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
