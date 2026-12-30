import { z } from "zod";

export const AI_LIMITS = {
  /** Hard cap on raw JSON request body size in bytes. */
  maxBodyBytes: 2048,
  /** Maximum characters allowed in a user PDF command prompt. */
  maxPromptChars: 400,
  /** Sanity bounds for numeric metadata sent with prompts. */
  maxPageCount: 10_000,
  maxFileCount: 50,
  /** Maximum output tokens requested from Workers AI per call. */
  maxOutputTokens: 280,
  /** Maximum number of tool actions accepted from a single AI response. */
  maxActions: 6,
  /** Maximum wall-clock duration for a Workers AI inference call (ms). */
  timeoutMs: 10_000,
  /** Global daily hard cap in Cloudflare Workers AI Neurons (free tier is 10,000/day). */
  dailyNeuronLimit: 8000,
  /** Per-IP burst and daily caps to prevent a single client draining the budget. */
  perIpPerMinute: 10,
  perIpPerDay: 60,
} as const;

export const NEURON_USD_RATE = 0.011 / 1000;

interface ModelRate {
  inputUsdPerM: number;
  outputUsdPerM: number;
}

const MODEL_RATES: Record<string, ModelRate> = {
  "@cf/ibm-granite/granite-4.0-h-micro": { inputUsdPerM: 0.017, outputUsdPerM: 0.112 },
  "@cf/zai-org/glm-4.7-flash": { inputUsdPerM: 0.0605, outputUsdPerM: 0.4 },
  "@cf/google/gemma-4-26b-a4b-it": { inputUsdPerM: 0.1, outputUsdPerM: 0.3 },
  "@cf/meta/llama-3.2-11b-vision-instruct": { inputUsdPerM: 0.0485, outputUsdPerM: 0.676 },
};

// Conservative fallback if WORKER_AI_MODEL is changed to an unlisted model.
const UNKNOWN_MODEL_FALLBACK_RATE: ModelRate = {
  inputUsdPerM: 0.35,
  outputUsdPerM: 1.0,
};

export interface D1PreparedLike {
  bind: (...values: (string | number)[]) => D1PreparedLike;
  run: () => Promise<{ meta?: { changes?: number } }>;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
}

export interface D1LikeDatabase {
  prepare: (query: string) => D1PreparedLike;
}

export function isD1Database(value: unknown): value is D1LikeDatabase {
  return (
    typeof value === "object" &&
    value !== null &&
    "prepare" in value &&
    typeof (value as { prepare: unknown }).prepare === "function"
  );
}

export function getUtcDayKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function getNextUtcResetIso(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0)
  ).toISOString();
}

export function getSecondsUntilUtcReset(nowMs = Date.now()): number {
  const resetMs = Date.parse(getNextUtcResetIso(nowMs));
  return Math.max(1, Math.ceil((resetMs - nowMs) / 1000));
}

export function formatQuotaExceededMessage(resetIso: string): string {
  const resetDate = new Date(resetIso);
  const utcLabel = `${String(resetDate.getUTCHours()).padStart(2, "0")}:${String(
    resetDate.getUTCMinutes()
  ).padStart(2, "0")} UTC on ${resetDate.toISOString().slice(0, 10)}`;
  return `Out of free tier AI usage. Please check back at ${utcLabel} when daily neurons reset.`;
}

/**
 * Estimates worst-case Workers AI Neurons for a request using a conservative
 * char-to-token ratio (3 chars/token) plus a 1.25x safety margin so atomic
 * reservation never lets usage slip past the daily cap.
 */
export function estimateReservedNeurons(
  model: string,
  systemPromptChars: number,
  userPromptChars: number,
  maxOutputTokens: number = AI_LIMITS.maxOutputTokens
): number {
  const rate = MODEL_RATES[model] ?? UNKNOWN_MODEL_FALLBACK_RATE;
  const estInputTokens = Math.ceil((systemPromptChars + userPromptChars) / 3) + 32;
  const usd =
    (estInputTokens / 1_000_000) * rate.inputUsdPerM +
    (maxOutputTokens / 1_000_000) * rate.outputUsdPerM;
  const rawNeurons = usd / NEURON_USD_RATE;
  return Math.max(1, Math.ceil(rawNeurons * 1.25 * 100) / 100);
}

const UsageSchema = z.object({
  usage: z
    .object({
      neurons: z.number().finite().nonnegative().optional(),
    })
    .optional(),
});

export function extractReportedNeurons(payload: unknown): number | null {
  const parsed = UsageSchema.safeParse(payload);
  if (!parsed.success || parsed.data.usage?.neurons === undefined) {
    return null;
  }
  return parsed.data.usage.neurons;
}

export function getClientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return "unknown";
}

export async function hashIpKey(ip: string): Promise<string> {
  const data = new TextEncoder().encode(`iluvpdf-rl:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest).slice(0, 12))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export type BodyReadResult =
  | { ok: true; data: unknown }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Reads and parses a JSON request body while strictly enforcing a raw byte cap
 * even when Content-Length is missing or spoofed.
 */
export async function readJsonBodyWithLimit(
  req: Request,
  maxBytes: number = AI_LIMITS.maxBodyBytes
): Promise<BodyReadResult> {
  const declaredLen = req.headers.get("content-length");
  if (declaredLen !== null) {
    const num = Number.parseInt(declaredLen, 10);
    if (Number.isFinite(num) && num > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: `Request body is too large (max ${maxBytes} bytes).`,
      };
    }
  }

  if (!req.body) {
    return { ok: false, status: 400, error: "Request body is required." };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return {
          ok: false,
          status: 413,
          error: `Request body is too large (max ${maxBytes} bytes).`,
        };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "Unable to read request body." };
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder().decode(merged);
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON request body." };
  }
}

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSeconds: number; message: string };

async function bumpBucket(
  db: D1LikeDatabase,
  bucketKey: string,
  limit: number,
  expiresAtMs: number
): Promise<boolean> {
  const res = await db
    .prepare(
      `INSERT INTO ai_rate_limits (bucket_key, request_count, expires_at)
       VALUES (?1, 1, ?2)
       ON CONFLICT(bucket_key) DO UPDATE SET
         request_count = request_count + 1
       WHERE request_count < ?3`
    )
    .bind(bucketKey, expiresAtMs, limit)
    .run();

  return (res.meta?.changes ?? 0) > 0;
}

export async function checkAndConsumeIpRateLimit(
  db: D1LikeDatabase,
  ipHash: string,
  nowMs = Date.now()
): Promise<RateLimitResult> {
  const minuteWindow = Math.floor(nowMs / 60_000);
  const minuteOk = await bumpBucket(
    db,
    `m:${minuteWindow}:${ipHash}`,
    AI_LIMITS.perIpPerMinute,
    (minuteWindow + 2) * 60_000
  );
  if (!minuteOk) {
    const retryAfterSeconds = Math.max(1, Math.ceil(((minuteWindow + 1) * 60_000 - nowMs) / 1000));
    return {
      ok: false,
      retryAfterSeconds,
      message: `Too many requests. Please wait ${retryAfterSeconds}s and try again.`,
    };
  }

  const dayKey = getUtcDayKey(nowMs);
  const resetMs = Date.parse(getNextUtcResetIso(nowMs));
  const dayOk = await bumpBucket(
    db,
    `d:${dayKey}:${ipHash}`,
    AI_LIMITS.perIpPerDay,
    resetMs + 3_600_000
  );
  if (!dayOk) {
    const retryAfterSeconds = getSecondsUntilUtcReset(nowMs);
    return {
      ok: false,
      retryAfterSeconds,
      message: `Daily AI limit reached for your connection (${AI_LIMITS.perIpPerDay} requests/day). Manual tools still work unlimited in your browser.`,
    };
  }

  return { ok: true };
}

export type BudgetReservationResult =
  | { ok: true; dayUtc: string; reservedNeurons: number }
  | {
      ok: false;
      dayUtc: string;
      usedNeurons: number;
      limitNeurons: number;
      resetAt: string;
      retryAfterSeconds: number;
    };

export async function reserveDailyNeurons(
  db: D1LikeDatabase,
  reservedNeurons: number,
  nowMs = Date.now(),
  dailyLimit: number = AI_LIMITS.dailyNeuronLimit
): Promise<BudgetReservationResult> {
  const dayUtc = getUtcDayKey(nowMs);
  const res = await db
    .prepare(
      `INSERT INTO ai_daily_usage (day_utc, reserved_neurons, actual_neurons, request_count, updated_at)
       VALUES (?1, ?2, 0, 1, ?3)
       ON CONFLICT(day_utc) DO UPDATE SET
         reserved_neurons = reserved_neurons + ?2,
         request_count = request_count + 1,
         updated_at = ?3
       WHERE reserved_neurons + ?2 <= ?4`
    )
    .bind(dayUtc, reservedNeurons, nowMs, dailyLimit)
    .run();

  if ((res.meta?.changes ?? 0) > 0) {
    return { ok: true, dayUtc, reservedNeurons };
  }

  const row = await db
    .prepare(`SELECT reserved_neurons FROM ai_daily_usage WHERE day_utc = ?1`)
    .bind(dayUtc)
    .first<{ reserved_neurons?: number }>();

  const resetAt = getNextUtcResetIso(nowMs);
  return {
    ok: false,
    dayUtc,
    usedNeurons: Math.round((row?.reserved_neurons ?? dailyLimit) * 100) / 100,
    limitNeurons: dailyLimit,
    resetAt,
    retryAfterSeconds: getSecondsUntilUtcReset(nowMs),
  };
}

/**
 * Reconciles the conservative reservation with Cloudflare's reported
 * `usage.neurons` so unused headroom is returned to the daily pool while
 * never undercounting if a call exceeded the estimate.
 */
export async function reconcileDailyNeurons(
  db: D1LikeDatabase,
  dayUtc: string,
  reservedNeurons: number,
  reportedNeurons: number | null,
  nowMs = Date.now()
): Promise<void> {
  const actual = reportedNeurons !== null ? reportedNeurons : reservedNeurons;
  const delta = actual - reservedNeurons;
  await db
    .prepare(
      `UPDATE ai_daily_usage
       SET reserved_neurons = MAX(0, reserved_neurons + ?1),
           actual_neurons = actual_neurons + ?2,
           updated_at = ?3
       WHERE day_utc = ?4`
    )
    .bind(delta, actual, nowMs, dayUtc)
    .run();
}

export async function cleanupExpiredRateLimits(
  db: D1LikeDatabase,
  nowMs = Date.now()
): Promise<void> {
  await db
    .prepare(`DELETE FROM ai_rate_limits WHERE expires_at < ?1`)
    .bind(nowMs)
    .run();
}
