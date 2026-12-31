import { openDB, type IDBPDatabase } from "idb";
import type { InputFilePayload } from "../tools/types";

const DB_NAME = "iluvpdf-handoff";
const STORE_NAME = "bundles";
const MAX_AGE_MS = 60 * 60 * 1000; // 1 hour

export interface HandoffBundle {
  id: string;
  files: InputFilePayload[];
  createdAt: number;
}

const memoryFallback = new Map<string, HandoffBundle>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

async function getDb(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    },
  });
}

export async function saveHandoffFiles(
  files: InputFilePayload[]
): Promise<string> {
  const id = `chain_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const bundle: HandoffBundle = { id, files, createdAt: Date.now() };

  if (!hasIndexedDb()) {
    memoryFallback.set(id, bundle);
    return id;
  }

  try {
    const db = await getDb();
    await db.put(STORE_NAME, bundle);
  } catch {
    memoryFallback.set(id, bundle);
  }
  return id;
}

export async function loadHandoffFiles(
  id: string
): Promise<InputFilePayload[] | null> {
  const now = Date.now();
  if (!hasIndexedDb()) {
    const entry = memoryFallback.get(id);
    if (!entry || now - entry.createdAt > MAX_AGE_MS) return null;
    return entry.files;
  }

  try {
    const db = await getDb();
    const entry = (await db.get(STORE_NAME, id)) as HandoffBundle | undefined;
    if (!entry) return memoryFallback.get(id)?.files ?? null;
    if (now - entry.createdAt > MAX_AGE_MS) {
      await db.delete(STORE_NAME, id);
      return null;
    }
    return entry.files;
  } catch {
    return memoryFallback.get(id)?.files ?? null;
  }
}
