import type { SemanticDictionaryEntry, SemanticLookupResult } from "./types";
import { generateFingerprintString } from "./fingerprint";
import { recordSemanticMetric } from "./metrics";
import { isFeatureEnabled } from "./featureFlags";
import { lookupFirestore, lookupFirestoreByEan, upsertFirestore } from "./repository";

type DictionaryObserver = (entry: SemanticDictionaryEntry) => void;
const observers: DictionaryObserver[] = [];

export function onDictionaryUpdate(cb: DictionaryObserver): () => void {
  observers.push(cb);
  return () => {
    const idx = observers.indexOf(cb);
    if (idx >= 0) observers.splice(idx, 1);
  };
}

function notifyObservers(entry: SemanticDictionaryEntry): void {
  for (const cb of observers) {
    try { cb(entry); } catch { /* observer isolation */ }
  }
}

const NORMALIZER_VERSION = "1.0.0";
const MAX_L1_SIZE = 500;
const EVICTION_THRESHOLD = 0.8;

interface L1Entry {
  entry: SemanticDictionaryEntry;
  lastAccessed: number;
  accessCount: number;
}

const l1Cache = new Map<string, L1Entry>();

function evictIfNeeded(): void {
  if (l1Cache.size <= MAX_L1_SIZE) return;
  const entries = Array.from(l1Cache.entries())
    .sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);
  const toRemove = Math.ceil(l1Cache.size * (1 - EVICTION_THRESHOLD));
  for (let i = 0; i < toRemove && i < entries.length; i++) {
    l1Cache.delete(entries[i][0]);
    recordSemanticMetric("dictionary:evict", { fingerprint: entries[i][0] });
  }
}

function promoteToL1(fp: string, entry: SemanticDictionaryEntry): void {
  l1Cache.set(fp, {
    entry,
    lastAccessed: Date.now(),
    accessCount: (l1Cache.get(fp)?.accessCount ?? 0) + 1,
  });
  evictIfNeeded();
}

export async function lookupSemantic(rawName: string): Promise<SemanticLookupResult> {
  const fp = generateFingerprintString(rawName);

  const l1 = l1Cache.get(fp);
  if (l1) {
    l1.lastAccessed = Date.now();
    l1.accessCount++;
    recordSemanticMetric("lookup:hit:l1", { fingerprint: fp });
    return { hit: true, entry: l1.entry, fingerprint: fp };
  }

  if (isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")) {
    const l2 = await lookupFirestore(fp);
    if (l2) {
      promoteToL1(fp, l2);
      recordSemanticMetric("lookup:hit:l2", { fingerprint: fp });
      return { hit: true, entry: l2, fingerprint: fp };
    }
  }

  recordSemanticMetric("lookup:miss", { fingerprint: fp });
  return { hit: false, fingerprint: fp };
}

export function registerFromRaw(
  rawName: string,
  categoryId: string,
  categoryLabel: string,
  source: "heuristic" | "ai" | "fallback" | "manual" = "heuristic",
  reviewed = false
): SemanticDictionaryEntry {
  const fp = generateFingerprintString(rawName);
  const l1 = l1Cache.get(fp);
  if (l1) return l1.entry;

  const entry: SemanticDictionaryEntry = {
    canonicalFingerprint: fp,
    canonicalName: rawName,
    displayName: rawName,
    categoryId,
    categoryLabel,
    source,
    confidence: { level: source === "manual" ? "high" : "medium", score: source === "manual" ? 1.0 : 0.6 },
    reviewed,
    normalizerVersion: NORMALIZER_VERSION,
    updatedAt: Date.now(),
  };

  promoteToL1(fp, entry);
  recordSemanticMetric("dictionary:register", { fingerprint: fp, source });

  if (isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")) {
    upsertFirestore(entry).catch((err) => {
      recordSemanticMetric("firestore:upsert:error", { fingerprint: fp, error: String(err) });
    });
  }

  notifyObservers(entry);
  return entry;
}

export function upsertEntry(entry: SemanticDictionaryEntry): SemanticDictionaryEntry {
  const l1 = l1Cache.get(entry.canonicalFingerprint);
  if (l1) {
    if (l1.entry.reviewed) return l1.entry;
    if (l1.entry.source === "manual" && entry.source !== "manual") return l1.entry;
  }
  promoteToL1(entry.canonicalFingerprint, entry);
  recordSemanticMetric("dictionary:upsert", { fingerprint: entry.canonicalFingerprint });

  if (isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")) {
    upsertFirestore(entry).catch((err) => {
      recordSemanticMetric("firestore:upsert:error", { fingerprint: entry.canonicalFingerprint, error: String(err) });
    });
  }

  notifyObservers(entry);
  return entry;
}

export function getL1Size(): number {
  return l1Cache.size;
}

export function getL1Entry(fp: string): SemanticDictionaryEntry | undefined {
  return l1Cache.get(fp)?.entry;
}

export function getAllL1Entries(): SemanticDictionaryEntry[] {
  return Array.from(l1Cache.values()).map((e) => e.entry);
}

export function clearDictionary(): void {
  l1Cache.clear();
}

export function clearObservers(): void {
  observers.length = 0;
}

export async function lookupByEan(ean: string): Promise<SemanticDictionaryEntry | null> {
  const sanitized = ean.replace(/\D/g, '');
  if (sanitized.length < 8) return null;

  for (const [, l1] of l1Cache) {
    if (l1.entry.eans?.some((e) => e.replace(/\D/g, '') === sanitized)) {
      l1.lastAccessed = Date.now();
      l1.accessCount++;
      recordSemanticMetric("lookup:ean:hit:l1", { ean: sanitized });
      return l1.entry;
    }
  }

  if (isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")) {
    const l2 = await lookupFirestoreByEan(sanitized);
    if (l2) {
      promoteToL1(l2.canonicalFingerprint, l2);
      recordSemanticMetric("lookup:ean:hit:l2", { ean: sanitized });
      return l2;
    }
  }

  recordSemanticMetric("lookup:ean:miss", { ean: sanitized });
  return null;
}

export function getDictionaryStats(): { l1Size: number; maxL1: number } {
  return { l1Size: l1Cache.size, maxL1: MAX_L1_SIZE };
}
