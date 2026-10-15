import { doc, updateDoc } from "firebase/firestore";
import { getDb } from "@/lib/firebase";
import { writeThrough } from "@/services/offline/writeThrough";
import { getEnrichmentEpoch } from "./epoch";
import type { Item, WritePayload } from "@/types";
import type { SemanticDictionaryEntry } from "../types";
import { caminhoDoItem, segmentosDoItem } from "@/services/persistencia/caminhos";
import {
  criarContextoSemantico,
  aplicarEnriquecimentoSemanticoSeguro,
  CAMPOS_SEMANTICOS_PERMITIDOS,
} from "@/services/financeiro/guardaSemantica";
import type { DadosDeEnriquecimento, ContextoSemantico } from "@/services/financeiro/guardaSemantica";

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
  let context: ContextoSemantico;
  if (epoch) {
    if (item.editVersion !== undefined && item.editVersion > epoch.editVersion) {
      // Edição manual ocorreu depois do agendamento → previsão tardia descartada.
      return { applied: false, reason: "stale_manual_edit" };
    }
    context = {
      idDoContexto: `epoch-${epoch.fingerprint}-${epoch.capturedAt}`,
      semanticVersion: epoch.semanticVersion,
      capturadoEm: epoch.capturedAt,
      snapshotFinanceiro: epoch.financialSnapshot,
      updatedAtCapturado: epoch.capturedUpdatedAt,
    };
  } else {
    context = criarContextoSemantico(item);
  }

  const enrichment: DadosDeEnriquecimento = {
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

  const result = aplicarEnriquecimentoSemanticoSeguro(item, enrichment as unknown as Parameters<typeof aplicarEnriquecimentoSemanticoSeguro>[1], context);
  if (!result.aplicado || !result.item) {
    return { applied: false, reason: result.motivo };
  }

  const enriched = result.item;
  const payloadDeEscrita: WritePayload = {};
  for (const key of CAMPOS_SEMANTICOS_PERMITIDOS) {
    const newVal = (enriched as unknown as Record<string, unknown>)[key];
    const oldVal = (item as unknown as Record<string, unknown>)[key];
    if (newVal !== oldVal) {
      (payloadDeEscrita as Record<string, unknown>)[key] = newVal;
    }
  }

  if (Object.keys(payloadDeEscrita).length === 0) {
    return { applied: false, reason: "no_changes" };
  }

  payloadDeEscrita.semanticVersion = (enriched.semanticVersion ?? 0) + 1;

  try {
    const wResult = await writeThrough(
      caminhoDoItem(listId, item.id),
      "updateDoc",
      payloadDeEscrita,
      () => updateDoc(doc(getDb(), ...segmentosDoItem(listId, item.id)), payloadDeEscrita as Record<string, unknown> & Parameters<typeof updateDoc>[1]),
      { priority: "low", deduplicationKey: `enrich:${item.id}` },
    );
    return { applied: wResult.kind !== "error" };
  } catch (err) {
    return { applied: false, reason: String(err) };
  }
}
