import { doc, getDoc, setDoc, getDocs, collection, query, where, orderBy, limit as fbLimit } from "firebase/firestore";
import { getDb } from "@/lib/firebase";
import type { SemanticDictionaryEntry } from "./types";
import { isFeatureEnabled } from "./featureFlags";
import { recordSemanticMetric } from "./metrics";
import { COLECAO_DICIONARIO_SEMANTICO } from "@/services/persistencia/caminhos";

const HYDRATION_LIMIT = 100;
const WRITE_COOLDOWN_MS = 300_000;

const lastWriteTime = new Map<string, number>();

function entryDoc(fingerprint: string) {
  return doc(getDb(), COLECAO_DICIONARIO_SEMANTICO, fingerprint);
}

function canWrite(fingerprint: string, _newConfidence: { level: string; score: number }): boolean {
  const lastTime = lastWriteTime.get(fingerprint) ?? 0;
  if (Date.now() - lastTime < WRITE_COOLDOWN_MS) {
    recordSemanticMetric("firestore:block:throttle", { fingerprint });
    return false;
  }
  return true;
}

export async function lookupFirestore(fingerprint: string): Promise<SemanticDictionaryEntry | null> {
  if (!isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")) return null;
  try {
    const snap = await getDoc(entryDoc(fingerprint));
    if (!snap.exists()) return null;
    return snap.data() as SemanticDictionaryEntry;
  } catch (err) {
    recordSemanticMetric("firestore:lookup:error", { fingerprint, error: String(err) });
    return null;
  }
}

export async function lookupFirestoreByEan(ean: string): Promise<SemanticDictionaryEntry | null> {
  if (!isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")) return null;
  try {
    const q = query(collection(getDb(), COLECAO_DICIONARIO_SEMANTICO), where("eans", "array-contains", ean), fbLimit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs[0].data() as SemanticDictionaryEntry;
  } catch (err) {
    recordSemanticMetric("firestore:lookup:ean:error", { ean, error: String(err) });
    return null;
  }
}

export async function upsertFirestore(entry: SemanticDictionaryEntry): Promise<boolean> {
  if (!isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")) return false;
  try {
    const existing = await getDoc(entryDoc(entry.canonicalFingerprint));
    if (existing.exists()) {
      const existingData = existing.data() as SemanticDictionaryEntry;
      if (existingData.reviewed) {
        recordSemanticMetric("firestore:block:reviewed", { fingerprint: entry.canonicalFingerprint });
        return true;
      }
      if (existingData.source === "manual" && entry.source !== "manual") {
        recordSemanticMetric("firestore:block:manual", { fingerprint: entry.canonicalFingerprint });
        return true;
      }
      if (!canWrite(entry.canonicalFingerprint, entry.confidence)) return false;
      if (isFeatureEnabled("ENABLE_REVISION_HISTORY")) {
        const snapshot: Partial<Pick<typeof entry, 'displayName' | 'categoryId' | 'confidence' | 'source'>> = {};
        if (existingData.displayName !== entry.displayName) snapshot.displayName = existingData.displayName;
        if (existingData.categoryId !== entry.categoryId) snapshot.categoryId = existingData.categoryId;
        if (existingData.confidence.level !== entry.confidence.level) snapshot.confidence = existingData.confidence;
        if (existingData.source !== entry.source) snapshot.source = existingData.source;
        entry.revision = {
          previousSnapshot: Object.keys(snapshot).length > 0 ? snapshot : undefined,
          changeReason: "auto-sync",
          changedBy: "system",
          version: (existingData.revision?.version ?? 0) + 1,
        };
      }
    } else {
      if (isFeatureEnabled("ENABLE_REVISION_HISTORY")) {
        entry.revision = {
          changeReason: "initial",
          changedBy: "system",
          version: 1,
        };
      }
    }

    lastWriteTime.set(entry.canonicalFingerprint, Date.now());
    await setDoc(entryDoc(entry.canonicalFingerprint), entry);
    recordSemanticMetric("firestore:upsert", { fingerprint: entry.canonicalFingerprint });
    return true;
  } catch (err) {
    recordSemanticMetric("firestore:upsert:error", { fingerprint: entry.canonicalFingerprint, error: String(err) });
    return false;
  }
}

export async function hydrateTopEntries(count: number = HYDRATION_LIMIT): Promise<SemanticDictionaryEntry[]> {
  if (!isFeatureEnabled("ENABLE_HYDRATION_ON_BOOT")) return [];
  try {
    const q = query(
      collection(getDb(), COLECAO_DICIONARIO_SEMANTICO),
      orderBy("updatedAt", "desc"),
      fbLimit(count)
    );
    const snap = await getDocs(q);
    const entries = snap.docs.map((d) => d.data() as SemanticDictionaryEntry);
    recordSemanticMetric("firestore:hydrate", { count: entries.length });
    return entries;
  } catch (err) {
    recordSemanticMetric("firestore:hydrate:error", { error: String(err) });
    return [];
  }
}
