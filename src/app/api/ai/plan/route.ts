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
import { planActionsLocally, type PlannedToolAction } from "@/lib/ai/planner";
import { TOOL_CATALOG } from "@/lib/tools/registry";

const DEFAULT_WORKERS_AI_MODEL = "@cf/ibm-granite/granite-4.0-h-micro";
const VALID_SLUGS = new Set(TOOL_CATALOG.map((t) => t.slug));
const TOOL_LIST_PROMPT = TOOL_CATALOG.map((t) => `${t.slug}: ${t.description}`).join("\n");
const SYSTEM_PROMPT =
  `You are a PDF tool planner. Return ONLY a valid JSON array (no markdown, no explanation) of objects matching [{"toolSlug":"...","label":"...","reason":"...","options":{}}]. Use only these toolSlug values:\n${TOOL_LIST_PROMPT}`;

const PlanRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(AI_LIMITS.maxPromptChars),
  pageCount: z.number().int().min(0).max(AI_LIMITS.maxPageCount).default(0),
  fileCount: z.number().int().min(0).max(AI_LIMITS.maxFileCount).default(1),
});

const RawActionArraySchema = z.array(
  z.object({
    toolSlug: z.string().min(1),
    label: z.string().max(120).optional(),
    reason: z.string().max(240).optional(),
    options: z.record(z.string(), z.unknown()).optional(),
  })
);

const ModelTextResponseSchema = z.union([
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

function extractModelText(payload: unknown): string {
  const parsed = ModelTextResponseSchema.safeParse(payload);
  if (!parsed.success) return "";
  if ("response" in parsed.data) return parsed.data.response;
  return parsed.data.choices[0]?.message?.content ?? "";
}

function parsePlannedActions(rawText: string, idPrefix: string): PlannedToolAction[] {
  const match = rawText.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const parsed = RawActionArraySchema.safeParse(JSON.parse(match[0]));
    if (!parsed.success) return [];
    return parsed.data
      .filter((item) => VALID_SLUGS.has(item.toolSlug))
      .slice(0, AI_LIMITS.maxActions)
      .map((item, idx) => ({
        id: `${idPrefix}_${crypto.randomUUID().slice(0, 8)}_${idx}`,
        toolSlug: item.toolSlug,
        label: item.label || item.toolSlug,
        reason: item.reason || "Planned by AI",
        options: item.options || {},
      }));
  } catch {
    return [];
  }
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

export async function POST(req: Request) {
  // 1. Enforce strict raw body byte cap before JSON parsing
  const bodyResult = await readJsonBodyWithLimit(req, AI_LIMITS.maxBodyBytes);
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status });
  }

  // 2. Validate prompt length and numeric bounds
  const parsed = PlanRequestSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: `Invalid request. Prompt must be 1–${AI_LIMITS.maxPromptChars} characters.`,
      },
      { status: 400 }
    );
  }

  const { prompt, pageCount, fileCount } = parsed.data;
  const userMessage = `PDF pages: ${pageCount}, uploaded files: ${fileCount}. Request: ${prompt}`;
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userMessage },
  ];

  // 3. Optional external OpenAI-compatible LLM override (only if configured)
  const baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const externalModel = process.env.LLM_MODEL || "qwen3.5-2b";

  if (baseUrl && apiKey) {
    try {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: externalModel,
          temperature: 0.1,
          max_tokens: AI_LIMITS.maxOutputTokens,
          messages,
        }),
        signal: AbortSignal.timeout(AI_LIMITS.timeoutMs),
      });

      if (res.ok) {
        const data: unknown = await res.json();
        const llmActions = parsePlannedActions(extractModelText(data), "llm");
        if (llmActions.length > 0) {
          return NextResponse.json({
            source: "llm",
            actions: llmActions,
          });
        }
      }
    } catch {
      // Fall through to guarded Cloudflare Workers AI
    }
  }

  // 4. Guarded Cloudflare Workers AI (atomic D1 rate limit + 8,000 neurons/day hard cap)
  let quotaBlockResponse: NextResponse | null = null;
  try {
    const ctx = await getCloudflareContext({ async: true });
    const envObj: object = ctx.env;

    // Fail closed: never invoke Workers AI without the D1 quota/rate-limit guard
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

      const nowMs = Date.now();
      const ipHash = await hashIpKey(getClientIp(req));

      // Per-IP burst & daily rate limits
      const rateCheck = await checkAndConsumeIpRateLimit(db, ipHash, nowMs);
      if (!rateCheck.ok) {
        quotaBlockResponse = NextResponse.json(
          {
            error: rateCheck.message,
            code: "AI_RATE_LIMITED",
            retryAfterSeconds: rateCheck.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { "Retry-After": String(rateCheck.retryAfterSeconds) },
          }
        );
      } else {
        // Atomic global 8,000-neuron daily reservation before calling Workers AI
        const reserveAmount = estimateReservedNeurons(
          model,
          SYSTEM_PROMPT.length,
          userMessage.length,
          AI_LIMITS.maxOutputTokens
        );
        const budget = await reserveDailyNeurons(db, reserveAmount, nowMs);
        if (!budget.ok) {
          quotaBlockResponse = NextResponse.json(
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
          );
        } else {
          // Run Workers AI with a hard timeout and reconcile exact neuron usage
          const result = await runWithTimeout(
            ai.run(model, {
              messages,
              temperature: 0.1,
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

          // Opportunistic expired bucket cleanup (~2% of requests)
          const cleanupTask =
            Math.random() < 0.02
              ? cleanupExpiredRateLimits(db, Date.now()).catch(() => {})
              : Promise.resolve();

          if (ctx.ctx?.waitUntil) {
            ctx.ctx.waitUntil(Promise.all([reconcileTask, cleanupTask]));
          } else {
            await reconcileTask;
          }

          const workersAiActions = parsePlannedActions(extractModelText(result), "cfai");
          if (workersAiActions.length > 0) {
            return NextResponse.json({
              source: "workers-ai",
              model,
              actions: workersAiActions,
            });
          }
        }
      }
    }
  } catch {
    // D1/AI hiccup falls through safely to local planner (0 neurons spent)
  }

  if (quotaBlockResponse) {
    return quotaBlockResponse;
  }

  // 5. Deterministic zero-cost fallback
  const localActions = planActionsLocally({ prompt, pageCount, fileCount });
  return NextResponse.json({
    source: "local-planner",
    actions: localActions,
  });
}
