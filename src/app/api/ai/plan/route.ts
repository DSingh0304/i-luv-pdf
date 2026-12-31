import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AI_LIMITS,
  checkAndConsumeIpRateLimit,
  cleanupExpiredRateLimits,
  estimateReservedNeurons,
  extractReportedNeurons,
  formatQuotaExceededMessage,
  getClientIp,
  hashIpKey,
  isD1Database,
  readJsonBodyWithLimit,
  reconcileDailyNeurons,
  reserveDailyNeurons,
} from "@/lib/ai/guards";
import {
  buildClarificationSpec,
  buildConfirmationGate,
  buildConversationalReply,
  canonicalizeRawCalls,
  executeSearchTools,
  extractChatReplyText,
  extractJsonActions,
  extractModelText,
  isDocumentQuestion,
  isKeepAsPdfCorrection,
  redactOptionsForLog,
  reflexionValidateActions,
  resolveClarificationReply,
  stripExportStepsFromPrompt,
  type OrchestrationResponse,
} from "@/lib/ai/orchestrator";
import { planActionsLocallyDetailed } from "@/lib/ai/planner";
import { buildFullCatalogSystemPrompt, TOOL_RETRIEVER } from "@/lib/ai/retriever";
import { AI_TOOL_SPECS, orderActionsByDependencies } from "@/lib/ai/tool-specs";

const DEFAULT_WORKERS_AI_MODEL = "@cf/ibm-granite/granite-4.0-h-micro";
const MAX_REACT_TURNS = 3;

const ObservationSchema = z.object({
  tool: z.string().min(1).max(40),
  result: z.string().max(1600),
});

const ClarificationReplySchema = z.object({
  originalPrompt: z.string().max(AI_LIMITS.maxPromptChars),
  toolSlug: z.string().min(1).max(64).optional(),
  missingParam: z.string().min(1).max(64).optional(),
  answer: z.string().trim().min(1).max(AI_LIMITS.maxPromptChars),
});

const HistoryEntrySchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(320),
});

const PlanRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(AI_LIMITS.maxPromptChars),
  pageCount: z.number().int().min(0).max(AI_LIMITS.maxPageCount).default(0),
  fileCount: z.number().int().min(0).max(AI_LIMITS.maxFileCount).default(1),
  confirmed: z.boolean().optional().default(false),
  autoApply: z.boolean().optional().default(false),
  hasImages: z.boolean().optional().default(false),
  officeExts: z.array(z.string().max(12)).max(10).optional(),
  observations: z.array(ObservationSchema).max(6).optional(),
  clarificationReply: ClarificationReplySchema.optional(),
  history: z.array(HistoryEntrySchema).max(6).optional(),
});

interface WorkersAiBinding {
  run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
}

function isWorkersAiBinding(value: unknown): value is WorkersAiBinding {
  return (
    typeof value === "object" &&
    value !== null &&
    "run" in value &&
    typeof (value as { run: unknown }).run === "function"
  );
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("AI request timed out.")), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

type LlmCallResult =
  | { ok: true; text: string; neurons: number | null }
  | { ok: false; quotaResponse?: NextResponse };

function finalizePlan(
  actions: OrchestrationResponse["actions"],
  source: string,
  retrievedTools: string[],
  dagReordered: boolean,
  confirmed: boolean,
  model?: string,
  autoApply = false
): OrchestrationResponse {
  if (actions.length === 0) {
    return {
      status: "no_match",
      source,
      model,
      actions: [],
      retrievedTools,
    };
  }

  const gate = buildConfirmationGate(actions, confirmed);
  if (gate.required) {
    return {
      status: "needs_confirmation",
      source,
      model,
      actions,
      confirmationReason: gate.reason,
      retrievedTools,
      dagReordered,
    };
  }

  // Default plan-before-execute (matches src-working auto_apply=False):
  // let the user preview and customize every AI plan in the inline studio before running.
  if (!confirmed && !autoApply) {
    return {
      status: "needs_confirmation",
      source,
      model,
      actions,
      confirmationReason:
        actions.length > 1
          ? `Review and customize this ${actions.length}-step plan below before running.`
          : `Review and customize "${actions[0].label}" below before running.`,
      retrievedTools,
      dagReordered,
    };
  }

  return {
    status: "ready",
    source,
    model,
    actions,
    retrievedTools,
    dagReordered,
  };
}

export async function POST(req: Request) {
  // 1. Enforce strict raw body byte cap before JSON parsing
  const bodyResult = await readJsonBodyWithLimit(req, AI_LIMITS.maxBodyBytes);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  // 2. Validate request schema
  const parsed = PlanRequestSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: `Invalid request. Prompt must be 1–${AI_LIMITS.maxPromptChars} characters.`,
      },
      { status: 400 }
    );
  }

  const {
    prompt: rawPrompt,
    pageCount,
    fileCount,
    confirmed,
    autoApply,
    hasImages,
    officeExts,
    observations,
    clarificationReply,
    history,
  } = parsed.data;

  // 2b. Handle deterministic multi-turn clarification reply (zero drift, zero LLM neurons!)
  let prompt = rawPrompt;
  let isClarifiedAnswer = false;
  if (clarificationReply) {
    isClarifiedAnswer = true;
    const bound = resolveClarificationReply(clarificationReply, pageCount);
    if (bound.kind === "error") {
      const response: OrchestrationResponse = {
        status: "validation_error",
        source: "clarification-binding",
        actions: [],
        errors: [bound.error],
        retrievedTools: clarificationReply.toolSlug ? [clarificationReply.toolSlug] : [],
      };
      return NextResponse.json(response);
    }
    if (bound.kind === "action") {
      const validation = reflexionValidateActions(
        [bound.action],
        { pageCount, fileCount, hasImages, skipPasswordGrounding: true },
        "clarified"
      );
      if (!validation.ok) {
        const response: OrchestrationResponse = {
          status: "validation_error",
          source: "clarification-binding",
          actions: [],
          errors: validation.errors,
          retrievedTools: [bound.action.toolSlug],
        };
        return NextResponse.json(response);
      }
      return NextResponse.json(
        finalizePlan(
          validation.validatedActions,
          "clarification-binding",
          [bound.action.toolSlug],
          validation.dagReordered,
          confirmed,
          undefined,
          autoApply
        )
      );
    }
    // Generic fallback: re-plan with combined context prompt
    prompt = bound.prompt;
  }

  // 2c. Conversational correction memory: e.g. "my bad keep it in pdf" after a word-export turn
  if (!clarificationReply && isKeepAsPdfCorrection(prompt) && history && history.length > 0) {
    const lastUserTurn = [...history].reverse().find((h) => h.role === "user");
    if (lastUserTurn && lastUserTurn.content.trim()) {
      const revised = stripExportStepsFromPrompt(lastUserTurn.content);
      if (revised && revised !== lastUserTurn.content) {
        prompt = revised;
      } else if (!revised) {
        return NextResponse.json({
          status: "no_match",
          source: "conversation-memory",
          actions: [],
          retrievedTools: [],
        } satisfies OrchestrationResponse);
      }
    }
  }

  // 2d. Document Q&A inspection trigger & instant conversational shortcuts (0 neurons spent)
  if (!clarificationReply) {
    if (
      isDocumentQuestion(prompt, hasImages) &&
      (!observations || observations.length === 0) &&
      pageCount > 0
    ) {
      const inspectionRequests = [
        { tool: "read_page" as const, params: { page: 1 } },
        ...(pageCount > 1
          ? [{ tool: "read_page" as const, params: { page: 2 } }]
          : []),
      ];
      return NextResponse.json({
        status: "needs_inspection",
        source: "doc-qa-inspector",
        actions: [],
        retrievedTools: [],
        inspectionRequests,
      } satisfies OrchestrationResponse);
    }

    if (!observations || observations.length === 0) {
      const instantChat = buildConversationalReply({
        prompt,
        pageCount,
        fileCount,
        hasImages,
      });
      if (instantChat) {
        return NextResponse.json({
          status: "chat",
          source: "local-chat",
          actions: [],
          reply: instantChat,
          retrievedTools: [],
        } satisfies OrchestrationResponse);
      }
    }
  }

  // 3. Full-catalog compact prompt (0% retrieval miss rate across all 29 tools!)
  // BM25 (stopword-filtered) still runs for telemetry ranking & search_tools.
  const rankedSpecs = TOOL_RETRIEVER.retrieve(prompt, {
    topK: 6,
    fileCount,
    hasImages,
    officeExts,
  });
  const retrievedNames = rankedSpecs.map((t) => t.name);
  const catalogToolNames = AI_TOOL_SPECS.map((t) => t.name);
  const systemPrompt = buildFullCatalogSystemPrompt(pageCount > 0);

  const userParts = [
    `PDF pages: ${pageCount}, uploaded files: ${fileCount}.`,
  ];
  if (history && history.length > 0) {
    userParts.push(
      "Conversation history (for context & follow-ups):",
      ...history.map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.content}`)
    );
  }
  userParts.push(`Request: ${prompt}`);
  if (observations && observations.length > 0) {
    userParts.push(
      "Observations from client PDF inspection:",
      ...observations.map((o) => `- ${o.tool}: ${o.result}`)
    );
  }

  const messages: Array<{ role: string; content: string }> = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userParts.join("\n") },
  ];

  // Configure optional external OpenAI-compatible LLM override
  const baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const externalModel = process.env.LLM_MODEL || "qwen3.5-2b";

  // Helper to run one guarded LLM turn (external or Cloudflare Workers AI)
  let cfModelName: string | undefined;
  let activeSource: string | null = null;
  let quotaBlockResponse: NextResponse | null = null;

  const invokeLlm = async (
    turnMessages: Array<{ role: string; content: string }>
  ): Promise<LlmCallResult> => {
    // 3a. Optional external OpenAI-compatible LLM
    if (baseUrl && apiKey && (activeSource === null || activeSource === "llm")) {
      try {
        const res = await fetch(baseUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: externalModel,
            temperature: 0.0,
            max_tokens: AI_LIMITS.maxOutputTokens,
            messages: turnMessages,
          }),
          signal: AbortSignal.timeout(AI_LIMITS.timeoutMs),
        });
        if (res.ok) {
          const data: unknown = await res.json();
          const text = extractModelText(data);
          if (text) {
            activeSource = "llm";
            return { ok: true, text, neurons: null };
          }
        }
      } catch {
        // Fall through to guarded Cloudflare Workers AI
      }
    }

    // 3b. Guarded Cloudflare Workers AI (atomic D1 rate limit + 8,000 neurons/day hard cap)
    try {
      const ctx = await getCloudflareContext({ async: true });
      const envObj: object = ctx.env;

      if (
        "AI" in envObj &&
        isWorkersAiBinding(envObj.AI) &&
        "DB" in envObj &&
        isD1Database(envObj.DB)
      ) {
        const ai = envObj.AI;
        const db = envObj.DB;
        const model =
          "WORKERS_AI_MODEL" in envObj &&
          typeof envObj.WORKERS_AI_MODEL === "string" &&
          envObj.WORKERS_AI_MODEL.length > 0
            ? envObj.WORKERS_AI_MODEL
            : DEFAULT_WORKERS_AI_MODEL;
        cfModelName = model;

        const nowMs = Date.now();
        const ipHash = await hashIpKey(getClientIp(req));

        const rateCheck = await checkAndConsumeIpRateLimit(db, ipHash, nowMs);
        if (!rateCheck.ok) {
          return {
            ok: false,
            quotaResponse: NextResponse.json(
              {
                error: rateCheck.message,
                code: "AI_RATE_LIMITED",
                retryAfterSeconds: rateCheck.retryAfterSeconds,
              },
              {
                status: 429,
                headers: { "Retry-After": String(rateCheck.retryAfterSeconds) },
              }
            ),
          };
        }

        const totalPromptChars = turnMessages.reduce((s, m) => s + m.content.length, 0);
        const reserveAmount = estimateReservedNeurons(
          model,
          0,
          totalPromptChars,
          AI_LIMITS.maxOutputTokens
        );
        const budget = await reserveDailyNeurons(db, reserveAmount, nowMs);
        if (!budget.ok) {
          return {
            ok: false,
            quotaResponse: NextResponse.json(
              {
                error: formatQuotaExceededMessage(budget.resetAt),
                code: "AI_DAILY_QUOTA_EXCEEDED",
                resetAt: budget.resetAt,
                usedNeurons: budget.usedNeurons,
                limitNeurons: budget.limitNeurons,
                retryAfterSeconds: budget.retryAfterSeconds,
              },
              {
                status: 429,
                headers: { "Retry-After": String(budget.retryAfterSeconds) },
              }
            ),
          };
        }

        const result = await runWithTimeout(
          ai.run(model, {
            messages: turnMessages,
            temperature: 0.0,
            max_tokens: AI_LIMITS.maxOutputTokens,
          }),
          AI_LIMITS.timeoutMs
        );

        const reportedNeurons = extractReportedNeurons(result);
        const reconcileTask = reconcileDailyNeurons(
          db,
          budget.dayUtc,
          budget.reservedNeurons,
          reportedNeurons,
          Date.now()
        ).catch(() => {});

        const cleanupTask =
          Math.random() < 0.02
            ? cleanupExpiredRateLimits(db, Date.now()).catch(() => {})
            : Promise.resolve();

        if (ctx.ctx?.waitUntil) {
          ctx.ctx.waitUntil(Promise.all([reconcileTask, cleanupTask]));
        } else {
          await reconcileTask;
        }

        const text = extractModelText(result);
        if (text) {
          activeSource = "workers-ai";
          return { ok: true, text, neurons: reportedNeurons };
        }
      }
    } catch {
      // D1/AI hiccup falls through safely to local planner (0 neurons spent)
    }

    return { ok: false };
  };

  // 4. ReAct + Reflexion Loop (ported from src-working/app/llm_agent.py)
  let lastValidationErrors: string[] = [];

  for (let turn = 1; turn <= MAX_REACT_TURNS; turn++) {
    const llmRes = await invokeLlm(messages);
    if (!llmRes.ok) {
      if (llmRes.quotaResponse) quotaBlockResponse = llmRes.quotaResponse;
      break;
    }

    const rawCalls = extractJsonActions(llmRes.text);
    const canon = canonicalizeRawCalls(rawCalls);

    if (canon.clarification) {
      const response: OrchestrationResponse = {
        status: "needs_clarification",
        source: activeSource ?? "llm",
        model: cfModelName,
        actions: [],
        question: canon.clarification,
        clarification: buildClarificationSpec(canon.clarification, prompt),
        retrievedTools: retrievedNames,
      };
      return NextResponse.json(response);
    }

    // Handle ReAct inspection tools
    if (canon.inspectCalls.length > 0) {
      const serverObs: string[] = [];
      const clientReqs = canon.inspectCalls.filter(
        (c) => c.tool === "search_pdf" || c.tool === "read_page"
      );

      for (const call of canon.inspectCalls) {
        if (call.tool === "search_tools") {
          const found = executeSearchTools(String(call.params.query ?? ""), {
            fileCount,
            hasImages,
            officeExts,
          });
          for (const n of found.names) {
            if (!retrievedNames.includes(n)) retrievedNames.push(n);
          }
          serverObs.push(found.observation);
        }
      }

      // PDF bytes stay private on client — ask client to execute search_pdf / read_page locally
      if (clientReqs.length > 0 && (!observations || observations.length === 0)) {
        const response: OrchestrationResponse = {
          status: "needs_inspection",
          source: activeSource ?? "llm",
          model: cfModelName,
          actions: [],
          retrievedTools: retrievedNames,
          inspectionRequests: clientReqs,
        };
        return NextResponse.json(response);
      }

      if (serverObs.length > 0 && turn < MAX_REACT_TURNS) {
        messages.push({ role: "assistant", content: llmRes.text });
        messages.push({
          role: "user",
          content: `Observation:\n${serverObs.join("\n")}\nOutput JSON array of final action tools:`,
        });
        continue;
      }
    }

    // Reflexion strict schema + structural + password-grounding validation on action calls
    if (canon.actionCalls.length > 0) {
      const prefix = activeSource === "workers-ai" ? "cfai" : "llm";
      const validation = reflexionValidateActions(
        canon.actionCalls.slice(0, AI_LIMITS.maxActions),
        {
          pageCount,
          fileCount,
          hasImages,
          userPrompt: prompt,
          skipPasswordGrounding: isClarifiedAnswer,
        },
        prefix
      );

      if (validation.clarification) {
        console.log(
          JSON.stringify({
            event: "ai_plan",
            source: activeSource ?? "llm",
            model: cfModelName,
            status: "needs_clarification",
            promptLength: prompt.length,
            catalogSize: catalogToolNames.length,
            rankedTop: retrievedNames,
            rawCalls: canon.actionCalls.map((a) => ({
              tool: a.toolSlug,
              options: redactOptionsForLog(a.options),
            })),
            clarificationTool: validation.clarificationTool,
            clarificationParam: validation.clarificationParam,
            groundingRejection: validation.groundingRejection ?? null,
          })
        );
        const response: OrchestrationResponse = {
          status: "needs_clarification",
          source: activeSource ?? "llm",
          model: cfModelName,
          actions: [],
          question: validation.clarification,
          clarification: buildClarificationSpec(
            validation.clarification,
            prompt,
            validation.clarificationTool,
            validation.clarificationParam
          ),
          retrievedTools: retrievedNames,
        };
        return NextResponse.json(response);
      }

      if (!validation.ok) {
        lastValidationErrors = validation.errors;
        if (turn < MAX_REACT_TURNS) {
          messages.push({ role: "assistant", content: llmRes.text });
          messages.push({
            role: "user",
            content: `Schema validation error(s):\n- ${validation.errors.join("\n- ")}\nFix the option keys/values verbatim and output ONLY the corrected JSON array:`,
          });
          continue;
        }
        // Final turn failed validation -> surface exact schema error (never silently substitute defaults!)
        console.log(
          JSON.stringify({
            event: "ai_plan",
            source: activeSource ?? "llm",
            model: cfModelName,
            status: "validation_error",
            promptLength: prompt.length,
            rankedTop: retrievedNames,
            rawCalls: canon.actionCalls.map((a) => ({
              tool: a.toolSlug,
              options: redactOptionsForLog(a.options),
            })),
            errors: validation.errors,
          })
        );
        const response: OrchestrationResponse = {
          status: "validation_error",
          source: activeSource ?? "llm",
          model: cfModelName,
          actions: [],
          errors: validation.errors,
          retrievedTools: retrievedNames,
        };
        return NextResponse.json(response);
      }

      const finalResponse = finalizePlan(
        validation.validatedActions,
        activeSource ?? "llm",
        retrievedNames,
        validation.dagReordered,
        confirmed,
        cfModelName,
        autoApply
      );
      console.log(
        JSON.stringify({
          event: "ai_plan",
          source: finalResponse.source,
          model: cfModelName,
          status: finalResponse.status,
          promptLength: prompt.length,
          catalogSize: catalogToolNames.length,
          rankedTop: retrievedNames,
          finalCalls: finalResponse.actions.map((a) => ({
            tool: a.toolSlug,
            options: redactOptionsForLog(a.options),
          })),
          dagReordered: finalResponse.dagReordered ?? false,
        })
      );
      return NextResponse.json(finalResponse);
    }

    // Conversational / Q&A reply when no tool calls are emitted
    const chatReply = extractChatReplyText(llmRes.text);
    if (chatReply) {
      const localCheck = planActionsLocallyDetailed({
        prompt,
        pageCount,
        fileCount,
        hasImages,
      });
      if (localCheck.actions.length === 0 && !localCheck.clarification) {
        return NextResponse.json({
          status: "chat",
          source: activeSource ?? "llm",
          model: cfModelName,
          actions: [],
          reply: chatReply,
          retrievedTools: retrievedNames,
        } satisfies OrchestrationResponse);
      }
    }

    // Empty or unparseable output -> retry once with Reflexion feedback
    if (turn < MAX_REACT_TURNS) {
      messages.push({ role: "assistant", content: llmRes.text || "[]" });
      messages.push({
        role: "user",
        content: "Output ONLY a valid JSON array of tool calls from the schema above.",
      });
    }
  }

  if (quotaBlockResponse) {
    return quotaBlockResponse;
  }

  if (lastValidationErrors.length > 0) {
    const response: OrchestrationResponse = {
      status: "validation_error",
      source: activeSource ?? "llm",
      model: cfModelName,
      actions: [],
      errors: lastValidationErrors,
      retrievedTools: retrievedNames,
    };
    return NextResponse.json(response);
  }

  // 5. Deterministic zero-cost fallback with strict parameter fidelity & clarification checks
  const local = planActionsLocallyDetailed({ prompt, pageCount, fileCount, hasImages });
  if (local.clarification) {
    const response: OrchestrationResponse = {
      status: "needs_clarification",
      source: "local-planner",
      actions: [],
      question: local.clarification,
      clarification: buildClarificationSpec(
        local.clarification,
        prompt,
        local.clarificationTool,
        local.clarificationParam
      ),
      retrievedTools: retrievedNames,
    };
    return NextResponse.json(response);
  }

  const { ordered, reordered } = orderActionsByDependencies(local.actions);
  const validated = reflexionValidateActions(
    ordered.map((a) => ({
      toolSlug: a.toolSlug,
      label: a.label,
      reason: a.reason,
      options: a.options,
    })),
    { pageCount, fileCount, hasImages, userPrompt: prompt },
    "local"
  );

  if (validated.clarification) {
    const response: OrchestrationResponse = {
      status: "needs_clarification",
      source: "local-planner",
      actions: [],
      question: validated.clarification,
      clarification: buildClarificationSpec(
        validated.clarification,
        prompt,
        validated.clarificationTool,
        validated.clarificationParam
      ),
      retrievedTools: retrievedNames,
    };
    return NextResponse.json(response);
  }

  if (!validated.ok) {
    const response: OrchestrationResponse = {
      status: "validation_error",
      source: "local-planner",
      actions: [],
      errors: validated.errors,
      retrievedTools: retrievedNames,
    };
    return NextResponse.json(response);
  }

  if (validated.validatedActions.length === 0) {
    const fallbackChat = buildConversationalReply({
      prompt,
      pageCount,
      fileCount,
      hasImages,
      observations,
    });
    if (fallbackChat) {
      return NextResponse.json({
        status: "chat",
        source: "local-chat",
        actions: [],
        reply: fallbackChat,
        retrievedTools: retrievedNames,
      } satisfies OrchestrationResponse);
    }
  }

  return NextResponse.json(
    finalizePlan(
      validated.validatedActions,
      "local-planner",
      retrievedNames,
      reordered || validated.dagReordered,
      confirmed,
      undefined,
      autoApply
    )
  );
}
