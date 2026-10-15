import { doc, updateDoc } from "firebase/firestore";
import { getDb } from "@/lib/firebase";
import { writeThrough } from "@/services/offline/writeThrough";
import { getEnrichmentEpoch } from "./epoch";
import type { Item, WritePayload } from "@/types";
import type { SemanticDictionaryEntry } from "../types";
import { caminhoDoItem, segmentosDoItem } from "@/services/persistencia/caminhos";
import {
  createSemanticContext,
  safeApplySemanticToItem,
  ALLOWED_SEMANTIC_FIELDS,
} from "@/services/financial/semanticGuard";
import type { EnrichmentPayload, SemanticContext } from "@/services/financial/semanticGuard";

export interface EnrichWriteBackResult {
  applied: boolean;
  reason?: string;
}

export async function enrichItemFromDictionary(
  item: Item,
  entry: SemanticDictionaryEntry,
  listId: string,
): Promise<EnrichWriteBackResult> {
  // Trava de época: se o agendador capturou o estado do item antes da chamada
  // à IA, o contexto é construído a partir DESTE snapshot — e não do item
  // atual. Isso ativa estruturalmente o guard de stale (semanticGuard) e a
  // comparação de editVersion no caminho de produção.
  const epoch = getEnrichmentEpoch(entry.canonicalFingerprint);
  let context: SemanticContext;
  if (epoch) {
    if (item.editVersion !== undefined && item.editVersion > epoch.editVersion) {
      // Edição manual ocorreu depois do agendamento → previsão tardia descartada.
      return { applied: false, reason: "stale_manual_edit" };
    }
    context = {
      contextId: `epoch-${epoch.fingerprint}-${epoch.capturedAt}`,
      semanticVersion: epoch.semanticVersion,
      capturedAt: epoch.capturedAt,
      financialSnapshot: epoch.financialSnapshot,
      capturedUpdatedAt: epoch.capturedUpdatedAt,
    };
  } else {
    context = createSemanticContext(item);
  }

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

  const result = safeApplySemanticToItem(item, enrichment as unknown as Parameters<typeof safeApplySemanticToItem>[1], context);
  if (!result.applied || !result.item) {
    return { applied: false, reason: result.reason };
  }

  const enriched = result.item;
  const writePayload: WritePayload = {};
  for (const key of ALLOWED_SEMANTIC_FIELDS) {
    const newVal = (enriched as unknown as Record<string, unknown>)[key];
    const oldVal = (item as unknown as Record<string, unknown>)[key];
    if (newVal !== oldVal) {
      (writePayload as Record<string, unknown>)[key] = newVal;
    }
  }

  if (Object.keys(writePayload).length === 0) {
    return { applied: false, reason: "no_changes" };
  }

  writePayload.semanticVersion = (enriched.semanticVersion ?? 0) + 1;

  try {
    const wResult = await writeThrough(
      caminhoDoItem(listId, item.id),
      "updateDoc",
      writePayload,
      () => updateDoc(doc(getDb(), ...segmentosDoItem(listId, item.id)), writePayload as Record<string, unknown> & Parameters<typeof updateDoc>[1]),
      { priority: "low", deduplicationKey: `enrich:${item.id}` },
    );
    return { applied: wResult.kind !== "error" };
  } catch (err) {
    return { applied: false, reason: String(err) };
  }
}
