import { openDB, type IDBPDatabase } from "idb";

const DB_NAME = "iluvpdf-cache";
const STORE_NAME = "results";
const MAX_CACHE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface CachedPdfResult {
  key: string;
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  lastAccessedAt: number;
  summary?: string;
  appliedParams?: Record<string, unknown>;
  normalizations?: string[];
  sha256?: string;
  inputSha256?: string;
  pagesBefore?: number;
  pagesAfter?: number;
}

const memoryFallback = new Map<string, CachedPdfResult>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

async function getDb(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
        store.createIndex("lastAccessedAt", "lastAccessedAt");
      }
    },
  });
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function stableStringify(obj: unknown): string {
  if (obj === null || typeof obj !== "object") return JSON.stringify(obj);
  if (Array.isArray(obj)) return `[${obj.map(stableStringify).join(",")}]`;
  const entries = Object.entries(obj as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(",")}}`;
}

export async function computeCacheKey(
  toolSlug: string,
  files: Uint8Array[],
  options: Record<string, unknown>
): Promise<string> {
  const fileHashes = await Promise.all(files.map((f) => sha256Hex(f)));
  const combined = new TextEncoder().encode(
    `${toolSlug}:${fileHashes.join("|")}:${stableStringify(options)}`
  );
  return sha256Hex(combined);
}

export async function getCachedResult(
  key: string
): Promise<CachedPdfResult | null> {
  const now = Date.now();
  if (!hasIndexedDb()) {
    const entry = memoryFallback.get(key);
    if (!entry) return null;
    if (now - entry.createdAt > MAX_AGE_MS) {
      memoryFallback.delete(key);
      return null;
    }
    entry.lastAccessedAt = now;
    return entry;
  }

  try {
    const db = await getDb();
    const entry = (await db.get(STORE_NAME, key)) as CachedPdfResult | undefined;
    if (!entry) return null;
    if (now - entry.createdAt > MAX_AGE_MS) {
      await db.delete(STORE_NAME, key);
      return null;
    }
    entry.lastAccessedAt = now;
    await db.put(STORE_NAME, entry);
    return entry;
  } catch {
    return null;
  }
}

export async function putCachedResult(
  entry: Omit<CachedPdfResult, "createdAt" | "lastAccessedAt">
): Promise<void> {
  if (entry.sizeBytes > MAX_CACHE_BYTES) return;
  const now = Date.now();
  const full: CachedPdfResult = {
    ...entry,
    createdAt: now,
    lastAccessedAt: now,
  };

  if (!hasIndexedDb()) {
    memoryFallback.set(entry.key, full);
    return;
  }

  try {
    const db = await getDb();
    await db.put(STORE_NAME, full);
    await evictIfNeeded(db);
  } catch {
    // Cache writes are best-effort; never fail a PDF operation due to quota.
  }
}

async function evictIfNeeded(db: IDBPDatabase): Promise<void> {
  const all = (await db.getAll(STORE_NAME)) as CachedPdfResult[];
  const now = Date.now();
  let total = 0;

  for (const item of all) {
    if (now - item.createdAt > MAX_AGE_MS) {
      await db.delete(STORE_NAME, item.key);
    } else {
      total += item.sizeBytes;
    }
  }

  if (total <= MAX_CACHE_BYTES) return;

  const sorted = all
    .filter((i) => now - i.createdAt <= MAX_AGE_MS)
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  for (const item of sorted) {
    if (total <= MAX_CACHE_BYTES) break;
    await db.delete(STORE_NAME, item.key);
    total -= item.sizeBytes;
  }
}
