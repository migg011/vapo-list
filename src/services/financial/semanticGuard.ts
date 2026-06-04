import type { Item, WritePayload, EnrichmentPayload } from "@/types";
import { recordFinancialMetric } from "./metrics";

/**
 * Contexto capturado no momento do agendamento de um job de hydration/enrichment.
 * Usado para detectar respostas async obsoletas (late async mutation).
 */
export interface SemanticContext {
  contextId: string;
  /** semanticVersion do item no momento do agendamento */
  semanticVersion: number;
  /** Timestamp do agendamento */
  capturedAt: number;
  /** Snapshot financeiro do item no momento do agendamento */
  financialSnapshot: {
    qty: number;
    price: number | undefined;
    totalPrice: number | undefined;
  };
  /** updatedAt do item no momento do agendamento (se disponível) */
  capturedUpdatedAt?: number;
}

/**
 * Payload permitido do pipeline semântico.
 * Contém APENAS campos semânticos — NENHUM campo financeiro.
 */
export interface EnrichmentPayload {
  canonicalFingerprint: string;
  canonicalName: string;
  displayName: string;
  categoryId: string;
  categoryLabel: string;
  confidence: number;
  source: "heuristic" | "ai" | "fallback" | "manual";
  reviewed?: boolean;
  normalizerVersion?: string;
}

export interface SafeApplyResult {
  applied: boolean;
  reason?: string;
  item?: Item;
}

let contextCounter = 0;

/**
 * Cria um SemanticContext a partir do estado atual do item.
 * Chamado no momento do agendamento do hydration/enrichment.
 */
export function createSemanticContext(item: Item): SemanticContext {
  contextCounter++;
  return {
    contextId: `ctx-${Date.now()}-${contextCounter}`,
    semanticVersion: item.semanticVersion ?? 0,
    capturedAt: Date.now(),
    financialSnapshot: {
      qty: item.qty,
      price: item.price,
      totalPrice: item.totalPrice,
    },
    capturedUpdatedAt: item.updatedAt,
  };
}

export const ALLOWED_SEMANTIC_FIELDS = new Set([
  "canonicalFingerprint",
  "canonicalName",
  "displayName",
  "categoryId",
  "categoryLabel",
  "confidence",
  "source",
  "reviewed",
  "normalizerVersion",
]);

const FINANCIAL_FIELDS = new Set([
  "qty",
  "price",
  "totalPrice",
  "subtotal",
  "rawPrices",
  "financialConfidence",
  "financialIntegrity",
]);

/**
 * Verifica se o enrichment payload contém campos financeiros.
 * Se sim, a operação deve ser bloqueada — o runtime semântico não tem
 * autoridade sobre valores monetários.
 */
export function enrichmentContainsFinancialFields(
  payload: EnrichmentPayload,
): string | null {
  for (const key of Object.keys(payload)) {
    if (FINANCIAL_FIELDS.has(key)) {
      return key;
    }
  }
  return null;
}

/**
 * Verifica se o enrichment response está stale comparando o snapshot
 * financeiro capturado no agendamento com o estado atual do item.
 */
export function isEnrichmentStale(
  context: SemanticContext,
  currentItem: Item,
): boolean {
  if (currentItem.semanticVersion !== undefined &&
      currentItem.semanticVersion > context.semanticVersion) {
    return true;
  }

  const snap = context.financialSnapshot;
  if (currentItem.qty !== snap.qty) return true;
  if (currentItem.price !== snap.price) return true;
  if (currentItem.totalPrice !== snap.totalPrice) return true;

  return false;
}

/**
 * Verifica se o totalPrice do item está financeiramente resolvido
 * (i.e., totalPrice === qty × price dentro de tolerância).
 * Valores financeiros resolvidos NUNCA podem ser alterados por
 * mutações semânticas.
 */
export function isFinanciallyResolved(item: Item): boolean {
  if (item.totalPrice === undefined || item.price === undefined) return false;
  if (item.price < 0 || item.qty < 1) return false;
  const expected = Math.round(item.price * item.qty * 100) / 100;
  return Math.abs(expected - item.totalPrice) < 0.02;
}

/**
 * Aplica um payload de enrichment semântico a um item existente,
 * respeitando as regras de autoridade:
 *
 * 1. APENAS campos semânticos são permitidos (canonicalFingerprint,
 *    canonicalName, displayName, categoryLabel, etc.)
 * 2. NENHUM campo financeiro (qty, price, totalPrice) pode ser alterado
 * 3. Se o enrichment chegou tarde (late async) — o snapshot financeiro mudou
 *    desde o agendamento — o payload é descartado
 * 4. Se totalPrice já está financeiramente resolvido (qty × price),
 *    nenhuma mutação semântica pode alterá-lo indiretamente
 *
 * Retorna { applied: true, item } em caso de sucesso,
 * ou { applied: false, reason } em caso de rejeição.
 */
export function safeApplySemanticToItem(
  existingItem: Item,
  enrichment: EnrichmentPayload,
  context: SemanticContext,
): SafeApplyResult {
  if (isEnrichmentStale(context, existingItem)) {
    recordFinancialMetric("semanticGuardDiscardStale", 1);
    const result = {
      applied: false,
      reason: `Enrichment stale: semanticVersion changed (ctx:${context.semanticVersion}, current:${existingItem.semanticVersion ?? 0}) or financial snapshot diverged`,
    };
    console.log('[SEMANTIC_GUARD] stale — rejected', result);
    return result;
  }

  // Guard de Estado Estável: item já enriquecido → não re-aplicar
  if ((existingItem.semanticVersion ?? 0) > 0) {
    recordFinancialMetric("semanticGuardAlreadyEnriched", 1);
    const result = { applied: false, reason: "item already enriched (semanticVersion > 0)" };
    console.log('[SEMANTIC_GUARD] already enriched — rejected', result);
    return result;
  }

  if (isFinanciallyResolved(existingItem)) {
    console.log('[SEMANTIC_GUARD] financially resolved item', { qty: existingItem.qty, price: existingItem.price, totalPrice: existingItem.totalPrice });
    recordFinancialMetric("semanticGuardFinancialMonotonicity", 1);
  }

  const forbiddenField = enrichmentContainsFinancialFields(
    enrichment as EnrichmentPayload,
  );
  if (forbiddenField) {
    recordFinancialMetric("semanticGuardBlockFinancialField", 1);
    return {
      applied: false,
      reason: `Enrichment contains financial field "${forbiddenField}" — semantic pipeline lacks authority over monetary values`,
    };
  }

  const updatedItem: Item = {
    ...existingItem,
  };

  for (const key of ALLOWED_SEMANTIC_FIELDS) {
    const val = (enrichment as Record<string, unknown>)[key];
    if (val !== undefined) {
      (updatedItem as Record<string, unknown>)[key] = val;
    }
  }

  recordFinancialMetric("semanticGuardApplied", 1);
  return { applied: true, item: updatedItem };
}

/**
 * Filtra um payload de enrichment para conter APENAS campos semânticos.
 * Remove qualquer campo financeiro que possa ter sido incluído erroneamente.
 * Usado como rede de segurança (safety net) antes de qualquer write.
 */
export function stripFinancialFields(
  payload: WritePayload,
): WritePayload {
  const clean: WritePayload = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!FINANCIAL_FIELDS.has(key)) {
      (clean as Record<string, unknown>)[key] = value;
    }
  }
  return clean;
}
