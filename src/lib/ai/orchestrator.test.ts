import { describe, expect, it } from "vitest";
import { TOOL_CATALOG } from "../tools/registry";
import {
  buildClarificationSpec,
  buildConfirmationGate,
  buildConversationalReply,
  buildVerifiedActionLabel,
  canonicalizeRawCalls,
  checkParameterGrounding,
  executeSearchTools,
  extractChatReplyText,
  extractJsonActions,
  isDocumentQuestion,
  isKeepAsPdfCorrection,
  isPasswordGroundedInPrompt,
  redactOptionsForLog,
  reflexionValidateActions,
  resolveClarificationReply,
  stripExportStepsFromPrompt,
  stripThinking,
} from "./orchestrator";
import { extractWatermarkText, planActionsLocallyDetailed } from "./planner";
import { buildFullCatalogSystemPrompt, TOOL_RETRIEVER } from "./retriever";
import {
  orderActionsByDependencies,
  TOOL_OPTION_SCHEMAS,
  TOOL_SPEC_BY_NAME,
  validateToolOptions,
} from "./tool-specs";

describe("Strict Parameter Fidelity & Watermark 24429 regression", () => {
  it("extracts unquoted numeric watermark text verbatim instead of CONFIDENTIAL", () => {
    expect(extractWatermarkText("watermark a pdf with 24429")).toBe("24429");
    expect(extractWatermarkText("add watermark 24429")).toBe("24429");
    expect(extractWatermarkText("put a 24429 watermark on this pdf")).toBe("24429");
    expect(extractWatermarkText('watermark with "Q4 FINAL"')).toBe("Q4 FINAL");
    expect(extractWatermarkText("watermark this as INTERNAL-ONLY and rotate 90")).toBe(
      "INTERNAL-ONLY"
    );
    expect(extractWatermarkText("watermark it")).toBeNull();
    expect(extractWatermarkText("add watermark")).toBeNull();
  });

  it("plans watermark 24429 verbatim via local planner", () => {
    const outcome = planActionsLocallyDetailed({
      prompt: "watermark a pdf with 24429",
      pageCount: 3,
      fileCount: 1,
    });
    expect(outcome.clarification).toBeUndefined();
    expect(outcome.actions).toHaveLength(1);
    expect(outcome.actions[0].toolSlug).toBe("add-watermark");
    expect(outcome.actions[0].options.text).toBe("24429");
    expect(outcome.actions[0].label).toContain("24429");
    expect(JSON.stringify(outcome.actions)).not.toContain("CONFIDENTIAL");
  });

  it("rejects wrong LLM option keys like watermarkText instead of silently defaulting to CONFIDENTIAL", () => {
    const llmRaw = JSON.stringify([
      {
        toolSlug: "add-watermark",
        label: 'Watermark "24429"',
        options: { watermarkText: "24429" },
      },
    ]);
    const canon = canonicalizeRawCalls(extractJsonActions(llmRaw));
    const check = reflexionValidateActions(
      canon.actionCalls,
      { pageCount: 2, fileCount: 1 },
      "cfai"
    );
    expect(check.ok).toBe(false);
    expect(check.errors.length).toBeGreaterThan(0);
    expect(check.errors[0]).toContain("Unrecognized key(s): watermarkText");
  });

  it("extracts unquoted password verbatim and never invents 'protected'", () => {
    const ok = planActionsLocallyDetailed({
      prompt: "protect this pdf with 29092005",
      pageCount: 3,
      fileCount: 1,
    });
    expect(ok.clarification).toBeUndefined();
    expect(ok.actions[0].toolSlug).toBe("protect-pdf");
    expect(ok.actions[0].options.password).toBe("29092005");

    const missing = planActionsLocallyDetailed({
      prompt: "protect this pdf",
      pageCount: 3,
      fileCount: 1,
    });
    expect(missing.actions).toHaveLength(0);
    expect(missing.clarification).toBeTruthy();
  });
});

describe("Ambiguity & Clarification Gate", () => {
  const underspecifiedPrompts = [
    "watermark it",
    "add a watermark",
    "split this pdf",
    "remove pages",
    "extract pages",
    "protect this pdf",
    "crop margins",
    "redact this pdf",
    "sign this pdf",
  ];

  for (const prompt of underspecifiedPrompts) {
    it(`asks a clarifying question for "${prompt}" before mutating`, () => {
      const outcome = planActionsLocallyDetailed({
        prompt,
        pageCount: 5,
        fileCount: 1,
      });
      expect(outcome.actions).toHaveLength(0);
      expect(outcome.clarification).toBeTruthy();
      expect(outcome.clarificationTool).toBeTruthy();
    });
  }

  it("builds interactive clarification cards and binds multi-turn answers verbatim", () => {
    // 1. Watermark: "watermark it" -> user replies "24429"
    const wmSpec = buildClarificationSpec(
      "What exact text would you like to use for the watermark?",
      "watermark it",
      "add-watermark",
      "text"
    );
    expect(wmSpec.inputType).toBe("text");
    expect(wmSpec.choices?.map((c) => c.value)).toContain("DRAFT");

    const wmBound = resolveClarificationReply(
      {
        originalPrompt: "watermark it",
        toolSlug: wmSpec.toolSlug,
        missingParam: wmSpec.missingParam,
        answer: "24429",
      },
      5
    );
    expect(wmBound.kind).toBe("action");
    if (wmBound.kind === "action") {
      expect(wmBound.action.toolSlug).toBe("add-watermark");
      expect(wmBound.action.options.text).toBe("24429");
      const valid = reflexionValidateActions([wmBound.action], { pageCount: 5, fileCount: 1 }, "c");
      expect(valid.ok).toBe(true);
    }

    // 2. Protect: masked password input
    const pwSpec = buildClarificationSpec(
      "What exact password should I use to protect this PDF?",
      "protect it",
      "protect-pdf",
      "password"
    );
    expect(pwSpec.inputType).toBe("password");
    const pwBound = resolveClarificationReply(
      {
        originalPrompt: "protect it",
        toolSlug: "protect-pdf",
        missingParam: "password",
        answer: "29092005",
      },
      5
    );
    expect(pwBound.kind).toBe("action");
    if (pwBound.kind === "action") {
      expect(pwBound.action.options.password).toBe("29092005");
    }

    // 3. Remove pages: still triggers destructive Safety Gate after binding!
    const rmBound = resolveClarificationReply(
      {
        originalPrompt: "remove pages",
        toolSlug: "remove-pages",
        missingParam: "pages",
        answer: "2",
      },
      5
    );
    expect(rmBound.kind).toBe("action");
    if (rmBound.kind === "action") {
      const valid = reflexionValidateActions([rmBound.action], { pageCount: 5, fileCount: 1 }, "c");
      expect(valid.ok).toBe(true);
      const gate = buildConfirmationGate(valid.validatedActions, false);
      expect(gate.required).toBe(true);
    }

    // 4. Split PDF modes
    const splitEach = resolveClarificationReply(
      { originalPrompt: "split", toolSlug: "split-pdf", answer: "each_page" },
      4
    );
    expect(splitEach.kind === "action" && splitEach.action.options.mode).toBe("each_page");

    const splitN = resolveClarificationReply(
      { originalPrompt: "split", toolSlug: "split-pdf", answer: "every 2 pages" },
      4
    );
    expect(splitN.kind === "action" && splitN.action.options.everyN).toBe(2);

    const splitRange = resolveClarificationReply(
      { originalPrompt: "split", toolSlug: "split-pdf", answer: "1-3,5" },
      6
    );
    expect(splitRange.kind === "action" && splitRange.action.options.ranges).toBe("1-3,5");

    // 5. Redact PII & invalid crop input error
    const redactPii = resolveClarificationReply(
      { originalPrompt: "redact", toolSlug: "redact-pdf", answer: "auto_pii" },
      3
    );
    expect(redactPii.kind === "action" && redactPii.action.options.autoDetectPii).toBe(true);

    const badCrop = resolveClarificationReply(
      { originalPrompt: "crop", toolSlug: "crop-pdf", answer: "tiny" },
      3
    );
    expect(badCrop.kind).toBe("error");
  });

  it("blocks hallucinated passwords from other clauses (e.g. 'recursion' from 'redact the word recursion')", () => {
    const prompt =
      "secure it, add a watermark 24429, convert it to word and reverse the pages and redact the word recursion";

    expect(isPasswordGroundedInPrompt("recursion", prompt)).toBe(false);
    expect(isPasswordGroundedInPrompt("29092005", "protect it with password 29092005")).toBe(true);
    expect(isPasswordGroundedInPrompt("secret", "secure this pdf with secret")).toBe(true);

    const hallucinated = reflexionValidateActions(
      [
        { toolSlug: "add-watermark", options: { text: "24429" } },
        { toolSlug: "protect-pdf", options: { password: "recursion" } },
      ],
      { pageCount: 17, fileCount: 1, userPrompt: prompt },
      "cfai"
    );
    expect(hallucinated.ok).toBe(false);
    expect(hallucinated.clarificationTool).toBe("protect-pdf");
    expect(hallucinated.clarification).toMatch(/password/i);
  });

  it("parses word-based redaction and conversational 'keep it in pdf' corrections", () => {
    const prompt =
      "add a watermark 24429, convert it to word and reverse the pages and redact the word recursion";
    const outcome = planActionsLocallyDetailed({
      prompt,
      pageCount: 17,
      fileCount: 1,
    });
    expect(outcome.actions.map((a) => a.toolSlug)).toEqual([
      "organize-pdf",
      "redact-pdf",
      "add-watermark",
      "pdf-to-word",
    ]);
    const redactAction = outcome.actions.find((a) => a.toolSlug === "redact-pdf");
    expect(redactAction?.options.terms).toEqual(["recursion"]);

    expect(isKeepAsPdfCorrection("my bad keep it in pdf")).toBe(true);
    expect(isKeepAsPdfCorrection("skip word")).toBe(true);
    expect(isKeepAsPdfCorrection("watermark with 24429")).toBe(false);

    const stripped = stripExportStepsFromPrompt(prompt);
    expect(stripped).not.toMatch(/convert it to word/i);
    expect(stripped).toContain("24429");
    expect(stripped).toContain("reverse the pages");
    expect(stripped).toContain("recursion");

    const termReply = resolveClarificationReply(
      { originalPrompt: "redact", toolSlug: "redact-pdf", answer: "recursion" },
      17
    );
    expect(termReply.kind).toBe("action");
    if (termReply.kind === "action") {
      expect(termReply.action.options.terms).toEqual(["recursion"]);
    }
  });

  it("blocks ALL ungrounded LLM-invented params across tools (e.g. remove-pages 'odd' on 'hey i want to remove some pages')", () => {
    // Exact screenshot bug: "hey i want to remove some pages" -> LLM invented pages: "odd"
    const removeOdd = reflexionValidateActions(
      [{ toolSlug: "remove-pages", options: { pages: "odd" } }],
      { pageCount: 17, fileCount: 1, userPrompt: "hey i want to remove some pages" },
      "cfai"
    );
    expect(removeOdd.ok).toBe(false);
    expect(removeOdd.clarificationTool).toBe("remove-pages");
    expect(removeOdd.clarificationParam).toBe("pages");
    expect(removeOdd.groundingRejection).toContain("not grounded");

    // Legitimate explicit request passes grounding!
    const removeExplicit = reflexionValidateActions(
      [{ toolSlug: "remove-pages", options: { pages: "odd" } }],
      { pageCount: 17, fileCount: 1, userPrompt: "remove all odd pages" },
      "cfai"
    );
    expect(removeExplicit.ok).toBe(true);

    // Other tools blocked identically when LLM hallucinates values:
    expect(
      checkParameterGrounding("add-watermark", { text: "CONFIDENTIAL" }, "watermark this pdf", 5).grounded
    ).toBe(false);
    expect(
      checkParameterGrounding("add-watermark", { text: "24429" }, "watermark with 24429", 5).grounded
    ).toBe(true);
    expect(
      checkParameterGrounding("extract-pages", { pages: "1" }, "i want to extract some pages", 10).grounded
    ).toBe(false);
    expect(
      checkParameterGrounding("extract-pages", { pages: "10" }, "just give me the last page", 10).grounded
    ).toBe(true);
    expect(
      checkParameterGrounding("split-pdf", { mode: "every_n", everyN: 2 }, "split this pdf", 10).grounded
    ).toBe(false);
    expect(
      checkParameterGrounding("split-pdf", { mode: "every_n", everyN: 2 }, "split every 2 pages", 10).grounded
    ).toBe(true);
    expect(
      checkParameterGrounding("organize-pdf", { order: "reverse" }, "rearrange pages", 5).grounded
    ).toBe(false);
    expect(
      checkParameterGrounding("crop-pdf", { marginPt: 36 }, "crop margins", 5).grounded
    ).toBe(false);
    expect(
      checkParameterGrounding("sign-pdf", { signerName: "John Doe" }, "sign this pdf", 5).grounded
    ).toBe(false);
    expect(
      checkParameterGrounding("redact-pdf", { autoDetectPii: true }, "redact something", 5).grounded
    ).toBe(false);
    expect(
      checkParameterGrounding("redact-pdf", { autoDetectPii: true }, "redact all PII emails", 5).grounded
    ).toBe(true);

    // Verified label reflects edited options instead of stale LLM label
    expect(buildVerifiedActionLabel("remove-pages", { pages: "1" }, "Remove pages (odd)")).toBe(
      "Remove pages (1)"
    );
  });
});

describe("Destructive Safety Confirmation Gate", () => {
  it("requires explicit confirmation for redact-pdf, remove-pages, and unlock-pdf", () => {
    for (const slug of ["redact-pdf", "remove-pages", "unlock-pdf"]) {
      const gate = buildConfirmationGate(
        [
          {
            id: "a1",
            toolSlug: slug,
            label: slug,
            reason: "test",
            options: slug === "remove-pages" ? { pages: "1" } : {},
          },
        ],
        false
      );
      expect(gate.required).toBe(true);
      expect(gate.reason).toBeTruthy();

      const confirmed = buildConfirmationGate(
        [
          {
            id: "a1",
            toolSlug: slug,
            label: slug,
            reason: "test",
            options: slug === "remove-pages" ? { pages: "1" } : {},
          },
        ],
        true
      );
      expect(confirmed.required).toBe(false);
    }
  });

  it("does not block safe operations like rotate-pdf or add-watermark", () => {
    const gate = buildConfirmationGate(
      [
        {
          id: "a1",
          toolSlug: "add-watermark",
          label: 'Watermark "24429"',
          reason: "test",
          options: { text: "24429" },
        },
      ],
      false
    );
    expect(gate.required).toBe(false);
  });
});

describe("ReAct Orchestrator, Canonicalization, Reflexion & DAG Ordering", () => {
  it("strips <think> blocks and recovers JSON arrays/objects", () => {
    const raw =
      '<think>User wants watermark 24429</think>\n```json\n[{"tool":"watermark_pdf","params":{"text":"24429"}}]\n```';
    expect(stripThinking(raw)).not.toContain("<think>");
    const extracted = extractJsonActions(raw);
    expect(extracted).toHaveLength(1);
    const canon = canonicalizeRawCalls(extracted);
    expect(canon.actionCalls[0].toolSlug).toBe("add-watermark");
    expect(canon.actionCalls[0].options.text).toBe("24429");
  });

  it("canonicalizes aliases from src-working accurately", () => {
    const canon = canonicalizeRawCalls([
      { tool: "merge_pdfs", params: {} },
      { tool: "keep_pages", params: { pages: "odd" } },
      { tool: "pdf_to_png", params: { dpi: "150" } },
      { tool: "reverse_pages", params: {} },
      { tool: "extract_tables", params: {} },
    ]);
    expect(canon.actionCalls.map((a) => a.toolSlug)).toEqual([
      "merge-pdf",
      "extract-pages",
      "pdf-to-jpg",
      "organize-pdf",
      "pdf-to-excel",
    ]);
    expect(canon.actionCalls[2].options.format).toBe("png");
    expect(canon.actionCalls[3].options.order).toBe("reverse");
  });

  it("reorders multi-step pipelines into physical PDF DAG order", () => {
    const { ordered, reordered } = orderActionsByDependencies([
      { toolSlug: "protect-pdf" },
      { toolSlug: "compress-pdf" },
      { toolSlug: "add-page-numbers" },
      { toolSlug: "add-watermark" },
      { toolSlug: "remove-pages" },
      { toolSlug: "unlock-pdf" },
    ]);
    expect(reordered).toBe(true);
    expect(ordered.map((a) => a.toolSlug)).toEqual([
      "unlock-pdf",
      "remove-pages",
      "add-watermark",
      "add-page-numbers",
      "compress-pdf",
      "protect-pdf",
    ]);
  });

  it("reflexion catches deleting all pages, out-of-range order, and insufficient files", () => {
    const delAll = reflexionValidateActions(
      [{ toolSlug: "remove-pages", options: { pages: "1-3" } }],
      { pageCount: 3, fileCount: 1 },
      "test"
    );
    expect(delAll.ok).toBe(false);
    expect(delAll.errors[0]).toContain("delete all 3 pages");

    const badOrder = reflexionValidateActions(
      [{ toolSlug: "organize-pdf", options: { order: "3,1,9" } }],
      { pageCount: 4, fileCount: 1 },
      "test"
    );
    expect(badOrder.ok).toBe(false);
    expect(badOrder.errors[0]).toContain("out-of-range");

    const oneMerge = reflexionValidateActions(
      [{ toolSlug: "merge-pdf", options: {} }],
      { pageCount: 3, fileCount: 1 },
      "test"
    );
    expect(oneMerge.ok).toBe(false);
    expect(oneMerge.errors[0]).toContain("at least 2");
  });

  it("has strict Zod schemas and AI specs for all 39 catalog tools", () => {
    expect(TOOL_CATALOG.length).toBe(39);
    for (const tool of TOOL_CATALOG) {
      expect(TOOL_OPTION_SCHEMAS[tool.slug]).toBeDefined();
      expect(TOOL_SPEC_BY_NAME.get(tool.slug)).toBeDefined();
    }
    const invalidKey = validateToolOptions("add-watermark", { wrongKey: "x" });
    expect(invalidKey.ok).toBe(false);
  });

  it("resolves semantic clarification replies like 'prime numbers' and 'pages 2, 4-6' cleanly", () => {
    const primeRes = resolveClarificationReply(
      {
        originalPrompt: "i want to remove some selective pages",
        toolSlug: "remove-pages",
        missingParam: "pages",
        answer: "remove the numbers with the pages numbers as prime numbers",
      },
      23
    );
    expect(primeRes.kind).toBe("action");
    if (primeRes.kind === "action") {
      expect(primeRes.action.options).toEqual({
        pages: "2,3,5,7,11,13,17,19,23",
      });
      expect(validateToolOptions("remove-pages", primeRes.action.options).ok).toBe(true);
    }

    const rangeRes = resolveClarificationReply(
      {
        originalPrompt: "remove pages",
        toolSlug: "remove-pages",
        missingParam: "pages",
        answer: "please remove pages 2 and 4-6",
      },
      10
    );
    expect(rangeRes.kind).toBe("action");
    if (rangeRes.kind === "action") {
      expect(rangeRes.action.options).toEqual({ pages: "2,4-6" });
    }
  });

  it("supports conversational chat, capability Q&A, and document Q&A extraction", () => {
    const hi = buildConversationalReply({
      prompt: "hey there!",
      pageCount: 23,
      fileCount: 1,
    });
    expect(hi).toContain("23 pages");

    const caps = buildConversationalReply({
      prompt: "what can you do?",
      pageCount: 5,
      fileCount: 1,
    });
    expect(caps).toContain("39 local PDF & image tools");

    expect(isDocumentQuestion("summarize what this PDF is about", false)).toBe(true);
    expect(isDocumentQuestion("remove pages 1-3", false)).toBe(false);

    expect(extractChatReplyText('{"chat":"This PDF is a mock exam paper."}')).toBe(
      "This PDF is a mock exam paper."
    );
  });
});

describe("BM25 ToolRAG Retrieval Benchmark across all 29 tools", () => {
  const CASES: Array<[string, string[]]> = [
    ["Combine my two uploaded PDFs into one", ["merge-pdf"]],
    ["Split this PDF every 2 pages", ["split-pdf"]],
    ["Remove pages 2 and 4", ["remove-pages"]],
    ["Keep only the last page", ["extract-pages"]],
    ["Reorder pages 3, 1, 2", ["organize-pdf"]],
    ["Scan camera photos into A4 PDF", ["scan-to-pdf"]],
    ["Compress this PDF to smallest size", ["compress-pdf"]],
    ["Repair this corrupted PDF", ["repair-pdf"]],
    ["Run OCR to make scanned PDF searchable", ["ocr-pdf"]],
    ["Convert JPG images to PDF", ["jpg-to-pdf"]],
    ["Convert my Word docx into PDF", ["word-to-pdf"]],
    ["Convert PowerPoint pptx to PDF", ["powerpoint-to-pdf"]],
    ["Convert Excel xlsx spreadsheet to PDF", ["excel-to-pdf"]],
    ["Convert HTML markup to PDF", ["html-to-pdf"]],
    ["Export all PDF pages as PNG images", ["pdf-to-jpg"]],
    ["Convert PDF to Word docx document", ["pdf-to-word"]],
    ["Turn PDF into PowerPoint slides", ["pdf-to-powerpoint"]],
    ["Extract tables into Excel xlsx", ["pdf-to-excel"]],
    ["Convert to archival PDF/A format", ["pdf-to-pdfa"]],
    ["Rotate page 2 by 90 degrees", ["rotate-pdf"]],
    ["Add page numbers at bottom right", ["add-page-numbers"]],
    ["watermark a pdf with 24429", ["add-watermark"]],
    ["Crop 20pt margins from all pages", ["crop-pdf"]],
    ["Replace Draft with Final in text", ["edit-pdf"]],
    ["Unlock this PDF with password secret", ["unlock-pdf"]],
    ["Protect PDF with password 29092005", ["protect-pdf"]],
    ["Sign last page as Alex Rivera", ["sign-pdf"]],
    ["Permanently redact all PII emails", ["redact-pdf"]],
    ["Compare these two PDFs for differences", ["compare-pdf"]],
    [
      "Remove page 2, watermark with 24429, compress balanced, and protect with 1234",
      ["remove-pages", "add-watermark", "compress-pdf", "protect-pdf"],
    ],
  ];

  it("achieves 100% Recall@TopK across all 29 tools and compound prompts", () => {
    const misses: Array<{ prompt: string; expected: string[]; got: string[] }> = [];
    for (const [prompt, expected] of CASES) {
      const specs = TOOL_RETRIEVER.retrieve(prompt, {
        topK: 6,
        fileCount: /two|compare|combine/i.test(prompt) ? 2 : 1,
        hasImages: /image|photo|jpg/i.test(prompt),
        officeExts: /word docx into/i.test(prompt)
          ? [".docx"]
          : /excel xlsx/i.test(prompt)
            ? [".xlsx"]
            : /powerpoint pptx/i.test(prompt)
              ? [".pptx"]
              : [],
      });
      const got = specs.map((s) => s.name);
      if (!expected.every((e) => got.includes(e))) {
        misses.push({ prompt, expected, got });
      }
    }
    expect(misses).toEqual([]);
  });

  it("search_tools returns matching tool schemas", () => {
    const res = executeSearchTools("watermark text overlay", { fileCount: 1 });
    expect(res.names).toContain("add-watermark");
    expect(res.observation).toContain('"text"');
  });

  it("rejects generic 'watermark' text and normalizes hallucinated pages on 'watermark my pdf'", () => {
    const res = reflexionValidateActions(
      [
        {
          toolSlug: "add-watermark",
          label: "Watermark",
          reason: "Test",
          options: { text: "watermark", pages: "4" },
        },
      ],
      { pageCount: 4, fileCount: 1, userPrompt: "watermark my pdf" },
      "test"
    );
    expect(res.ok).toBe(false);
    expect(res.clarificationTool).toBe("add-watermark");
    expect(res.clarificationParam).toBe("text");

    const echoed = reflexionValidateActions(
      [
        {
          toolSlug: "add-watermark",
          label: "Watermark",
          reason: "Test",
          options: { text: "watermark my pdf" },
        },
      ],
      { pageCount: 4, fileCount: 1, userPrompt: "watermark my pdf" },
      "test"
    );
    expect(echoed.ok).toBe(false);
    expect(echoed.clarificationParam).toBe("text");

    const quoted = reflexionValidateActions(
      [
        {
          toolSlug: "add-watermark",
          label: "Watermark",
          reason: "Test",
          options: { text: "watermark", pages: "4" },
        },
      ],
      { pageCount: 4, fileCount: 1, userPrompt: 'add "watermark" to my pdf' },
      "test"
    );
    expect(quoted.ok).toBe(true);
    expect(quoted.validatedActions[0].options.pages).toBe("all");
  });

  it("strips hallucinated page from redact-pdf when user specifies only terms", () => {
    const res = reflexionValidateActions(
      [
        {
          toolSlug: "redact-pdf",
          label: "Redact",
          reason: "Test",
          options: { page: 4, terms: ["recursion"] },
        },
      ],
      { pageCount: 4, fileCount: 1, userPrompt: "redact recursion from this pdf" },
      "test"
    );
    expect(res.ok).toBe(true);
    expect(res.validatedActions[0].options.terms).toEqual(["recursion"]);
    expect(res.validatedActions[0].options.page).toBeUndefined();
  });

  it("strips hallucinated jpg-to-pdf when session has no images and pdf-to-word is planned", () => {
    const res = reflexionValidateActions(
      [
        { toolSlug: "jpg-to-pdf", label: "JPG to PDF", reason: "Hallucinated", options: {} },
        { toolSlug: "pdf-to-word", label: "PDF to Word", reason: "Convert", options: {} },
      ],
      { pageCount: 3, fileCount: 1, hasImages: false, userPrompt: "convert to word" },
      "test"
    );
    expect(res.ok).toBe(true);
    expect(res.validatedActions.map((a) => a.toolSlug)).toEqual(["pdf-to-word"]);
  });

  it("strips export tools when user explicitly asks to keep as PDF / not convert", () => {
    const res = reflexionValidateActions(
      [
        { toolSlug: "pdf-to-word", label: "PDF to Word", reason: "Convert", options: {} },
      ],
      {
        pageCount: 4,
        fileCount: 1,
        userPrompt: "keep it as pdf, don't convert to word",
      },
      "test"
    );
    expect(res.ok).toBe(true);
    expect(res.validatedActions).toEqual([]);
  });

  it("never lets stopwords like 'as' route 'mark this as government' to pdf-to-jpg", () => {
    const specs = TOOL_RETRIEVER.retrieve("mark this as government", {
      topK: 6,
      fileCount: 1,
    });
    const names = specs.map((s) => s.name);
    expect(names[0]).toBe("add-watermark");
    expect(names).not.toContain("pdf-to-jpg");

    // Full catalog prompt includes all 29 tools (0% retrieval hiding)
    const fullPrompt = buildFullCatalogSystemPrompt(true);
    for (const tool of TOOL_CATALOG) {
      expect(fullPrompt).toContain(tool.slug);
    }

    // Default-DENY tool grounding blocks pdf-to-jpg on "mark this as government"
    const blocked = reflexionValidateActions(
      [{ toolSlug: "pdf-to-jpg", options: { dpi: 300, format: "jpeg" } }],
      { pageCount: 1, fileCount: 1, userPrompt: "mark this as government" },
      "cfai"
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.groundingRejection).toContain("pdf-to-jpg");

    // Drops hallucinated dpi: 300 when user only asked for jpeg
    const jpgOpts: Record<string, unknown> = { dpi: 300, format: "jpeg" };
    const jpgOk = checkParameterGrounding("pdf-to-jpg", jpgOpts, "export this as jpeg", 1);
    expect(jpgOk.grounded).toBe(true);
    expect(jpgOpts.dpi).toBe("150");

    // Default-DENY blocks other ungrounded tool choices
    expect(checkParameterGrounding("pdf-to-word", {}, "mark this as government", 1).grounded).toBe(false);
    expect(checkParameterGrounding("compress-pdf", {}, "mark this as government", 1).grounded).toBe(false);
    expect(checkParameterGrounding("ocr-pdf", {}, "mark this as government", 1).grounded).toBe(false);
    expect(checkParameterGrounding("repair-pdf", {}, "mark this as government", 1).grounded).toBe(false);
    expect(checkParameterGrounding("merge-pdf", {}, "mark this as government", 2).grounded).toBe(false);
    expect(checkParameterGrounding("rotate-pdf", { angle: "90" }, "mark this as government", 1).grounded).toBe(false);
    expect(checkParameterGrounding("unknown-future-tool", {}, "anything", 1).grounded).toBe(false);

    // Local fallback maps "mark this as government" to verbatim watermark
    const local = planActionsLocallyDetailed({
      prompt: "mark this as government",
      pageCount: 1,
      fileCount: 1,
    });
    expect(local.actions).toHaveLength(1);
    expect(local.actions[0].toolSlug).toBe("add-watermark");
    expect(local.actions[0].options.text).toBe("government");

    // Log redaction hides passwords and image data URLs
    const redacted = redactOptionsForLog({
      password: "super-secret-value",
      imageDataUrl: "data:image/png;base64,AAAA",
      text: "government",
    });
    expect(redacted.password).toBe("[REDACTED:18]");
    expect(redacted.imageDataUrl).toBe("[DATA_URL:26]");
    expect(redacted.text).toBe("government");
  });
});
