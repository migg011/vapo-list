import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { writeThrough } from "@/services/offline/writeThrough";
import type { Item, WritePayload } from "@/types";
import type { SemanticDictionaryEntry } from "../types";
import {
  createSemanticContext,
  safeApplySemanticToItem,
  ALLOWED_SEMANTIC_FIELDS,
} from "@/services/financial/semanticGuard";
import type { EnrichmentPayload } from "@/services/financial/semanticGuard";

export interface EnrichWriteBackResult {
  applied: boolean;
  reason?: string;
}

export async function enrichItemFromDictionary(
  item: Item,
  entry: SemanticDictionaryEntry,
  listId: string,
): Promise<EnrichWriteBackResult> {
  console.log("[WRITEBACK]", item.name, entry.categoryId, "existing categoryId:", item.categoryId, "qty:", item.qty, "price:", item.price);
  const context = createSemanticContext(item);

  const enrichment: EnrichmentPayload = {
    canonicalFingerprint: entry.canonicalFingerprint,
    canonicalName: entry.canonicalName,
    displayName: entry.displayName,
    categoryId: entry.categoryId,
    categoryLabel: entry.categoryLabel,
    confidence: entry.confidence.score,
    source: entry.source,
    reviewed: entry.reviewed,
    normalizerVersion: entry.normalizerVersion,
  };

  const result = safeApplySemanticToItem(item, enrichment, context);
  if (!result.applied || !result.item) {
    return { applied: false, reason: result.reason };
  }

  const enriched = result.item;
  const writePayload: WritePayload = {};
  for (const key of ALLOWED_SEMANTIC_FIELDS) {
    const newVal = (enriched as Record<string, unknown>)[key];
    const oldVal = (item as Record<string, unknown>)[key];
    if (newVal !== oldVal) {
      (writePayload as Record<string, unknown>)[key] = newVal;
    }
  }

  if (Object.keys(writePayload).length === 0) {
    console.log("[WRITEBACK] no_changes — skipping writeThrough", item.name);
    return { applied: false, reason: "no_changes" };
  }

  writePayload.semanticVersion = (enriched.semanticVersion ?? 0) + 1;

  console.log("[WRITEBACK] will write", writePayload, "for", item.name);
  try {
    const wResult = await writeThrough(
      `salas/${listId}/items/${item.id}`,
      "updateDoc",
      writePayload,
      () => updateDoc(doc(db, "salas", listId, "items", item.id), writePayload),
      { priority: "low", deduplicationKey: `enrich:${item.id}` },
    );
    return { applied: wResult.kind !== "error" };
  } catch (err) {
    return { applied: false, reason: String(err) };
  }
}
