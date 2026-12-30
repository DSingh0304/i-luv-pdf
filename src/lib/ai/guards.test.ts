import { describe, expect, it } from "vitest";
import {
  AI_LIMITS,
  checkAndConsumeIpRateLimit,
  estimateReservedNeurons,
  extractReportedNeurons,
  formatQuotaExceededMessage,
  getNextUtcResetIso,
  getSecondsUntilUtcReset,
  getUtcDayKey,
  hashIpKey,
  readJsonBodyWithLimit,
  reconcileDailyNeurons,
  reserveDailyNeurons,
  type D1LikeDatabase,
  type D1PreparedLike,
} from "./guards";

function createFakeD1(): D1LikeDatabase & {
  usage: Map<string, { reserved: number; actual: number; count: number }>;
  buckets: Map<string, { count: number; expiresAt: number }>;
} {
  const usage = new Map<string, { reserved: number; actual: number; count: number }>();
  const buckets = new Map<string, { count: number; expiresAt: number }>();

  const makePrepared = (sql: string, params: (string | number)[] = []): D1PreparedLike => ({
    bind: (...values) => makePrepared(sql, values),
    run: async () => {
      if (sql.includes("INSERT INTO ai_rate_limits")) {
        const key = String(params[0]);
        const expiresAt = Number(params[1]);
        const limit = Number(params[2]);
        const existing = buckets.get(key);
        if (!existing) {
          buckets.set(key, { count: 1, expiresAt });
          return { meta: { changes: 1 } };
        }
        if (existing.count < limit) {
          existing.count += 1;
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }

      if (sql.includes("INSERT INTO ai_daily_usage")) {
        const day = String(params[0]);
        const reserve = Number(params[1]);
        const limit = Number(params[3]);
        const existing = usage.get(day);
        if (!existing) {
          if (reserve <= limit) {
            usage.set(day, { reserved: reserve, actual: 0, count: 1 });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        }
        if (existing.reserved + reserve <= limit) {
          existing.reserved += reserve;
          existing.count += 1;
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }

      if (sql.includes("UPDATE ai_daily_usage")) {
        const delta = Number(params[0]);
        const actual = Number(params[1]);
        const day = String(params[3]);
        const existing = usage.get(day);
        if (existing) {
          existing.reserved = Math.max(0, existing.reserved + delta);
          existing.actual += actual;
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }

      return { meta: { changes: 0 } };
    },
    first: async <T>() => {
      if (sql.includes("SELECT reserved_neurons FROM ai_daily_usage")) {
        const day = String(params[0]);
        const existing = usage.get(day);
        return (existing ? { reserved_neurons: existing.reserved } : null) as T | null;
      }
      return null;
    },
  });

  return {
    usage,
    buckets,
    prepare: (sql) => makePrepared(sql),
  };
}

describe("AI guards & daily neuron budget", () => {
  it("computes UTC day key, next reset ISO, and retry seconds accurately", () => {
    const now = Date.parse("2026-12-30T23:55:30.000Z");
    expect(getUtcDayKey(now)).toBe("2026-12-30");
    expect(getNextUtcResetIso(now)).toBe("2026-12-31T00:00:00.000Z");
    expect(getSecondsUntilUtcReset(now)).toBe(270);
    expect(formatQuotaExceededMessage("2026-12-31T00:00:00.000Z")).toContain("00:00 UTC on 2026-12-31");
  });

  it("estimates conservative neuron reservations per model", () => {
    const granite = estimateReservedNeurons("@cf/ibm-granite/granite-4.0-h-micro", 1500, 400, 280);
    const gemma = estimateReservedNeurons("@cf/google/gemma-4-26b-a4b-it", 1500, 400, 280);
    const unknown = estimateReservedNeurons("@cf/some/future-model", 1500, 400, 280);

    expect(granite).toBeGreaterThan(3);
    expect(granite).toBeLessThan(10);
    expect(gemma).toBeGreaterThan(granite);
    expect(unknown).toBeGreaterThan(gemma);
  });

  it("extracts reported neurons safely", () => {
    expect(extractReportedNeurons({ usage: { neurons: 1.42 } })).toBe(1.42);
    expect(extractReportedNeurons({ usage: {} })).toBeNull();
    expect(extractReportedNeurons(null)).toBeNull();
  });

  it("hashes IP keys without storing raw IP", async () => {
    const h1 = await hashIpKey("203.0.113.10");
    const h2 = await hashIpKey("203.0.113.10");
    const h3 = await hashIpKey("203.0.113.11");
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toContain("203.0.113.10");
  });

  it("enforces raw request body byte limits even without Content-Length", async () => {
    const valid = new Request("https://pdfs.ysinghc.in/api/ai/plan", {
      method: "POST",
      body: JSON.stringify({ prompt: "rotate 90" }),
    });
    const okRes = await readJsonBodyWithLimit(valid, AI_LIMITS.maxBodyBytes);
    expect(okRes.ok).toBe(true);

    const huge = new Request("https://pdfs.ysinghc.in/api/ai/plan", {
      method: "POST",
      body: JSON.stringify({ prompt: "a".repeat(AI_LIMITS.maxBodyBytes + 100) }),
    });
    const tooLarge = await readJsonBodyWithLimit(huge, AI_LIMITS.maxBodyBytes);
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.status).toBe(413);
  });

  it("enforces atomic 8000-neuron daily cap and reconciles unused headroom", async () => {
    const db = createFakeD1();
    const now = Date.parse("2026-12-30T10:00:00.000Z");

    const r1 = await reserveDailyNeurons(db, 4000, now, 8000);
    const r2 = await reserveDailyNeurons(db, 4000, now, 8000);
    const r3 = await reserveDailyNeurons(db, 1, now, 8000);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(r3.ok).toBe(false);
    if (!r3.ok) {
      expect(r3.usedNeurons).toBe(8000);
      expect(r3.limitNeurons).toBe(8000);
      expect(r3.resetAt).toBe("2026-12-31T00:00:00.000Z");
    }

    // Reconcile refunds unused margin, reopening headroom safely
    await reconcileDailyNeurons(db, "2026-12-30", 4000, 1500, now);
    const r4 = await reserveDailyNeurons(db, 1000, now, 8000);
    expect(r4.ok).toBe(true);
  });

  it("enforces per-IP per-minute rate limit", async () => {
    const db = createFakeD1();
    const now = Date.parse("2026-12-30T10:00:10.000Z");

    for (let i = 0; i < AI_LIMITS.perIpPerMinute; i++) {
      const res = await checkAndConsumeIpRateLimit(db, "abc", now);
      expect(res.ok).toBe(true);
    }
    const blocked = await checkAndConsumeIpRateLimit(db, "abc", now);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    }
  });
});
