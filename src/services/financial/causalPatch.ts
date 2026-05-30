/**
 * CausalPatch — modelo explícito de causalidade temporal para mutações distribuídas.
 *
 * PROPRIEDADES:
 * - authorityVersion é o guard principal (monotônico por item)
 * - Nenhum patch com version <= currentVersion pode ser aplicado
 * - Timestamp é APENAS para observabilidade/debug
 * - Toda mutação carrega originId (tab/processo) para rastreamento
 *
 * PONTOS DE GUARDA:
 * - writeThrough: validateVersionBeforeWrite
 * - onSnapshot: versionCheckPerItem (stale snapshot discard)
 * - Replay scheduler: versionCheckBeforeReplay
 * - Hydration scheduler: versionCheckBeforeApply
 * - Offline queue: versionCheckBeforeDequeue
 */

import type { Item } from '@/types';

let sequence = 0;

/**
 * Identificador único desta tab/processo.
 * Persiste por toda a vida da SPA. Usado em todo CausalPatch.
 */
export const ORIGIN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${++sequence}`;

export type MutationType =
  | 'qty_change'
  | 'price_change'
  | 'merge_add'
  | 'bulk_import'
  | 'toggle_bought'
  | 'toggle_skip'
  | 'reset'
  | 'clear'
  | 'delete'
  | 'hydration'
  | 'enrichment'
  | 'replay'
  | 'offline_queue'
  | 'correction'; // aplicado quando onSnapshot detecta inconsistência

/**
 * Patch causal carregando autoridade de versão.
 * Nenhum campo financeiro (qty, price, totalPrice) pode estar
 * presente aqui — a derivação financeira é feita pelo reconciliator
 * no momento da aplicação.
 */
export interface CausalPatch {
  originId: string;
  /** Versão que este patch ESPERA encontrar no item (base para o incremento) */
  expectedBaseVersion: number;
  /** Versão que este patch PRODUZ (expectedBaseVersion + 1) */
  authorityVersion: number;
  /** Timestamp lógico (para debug/observabilidade apenas) */
  mutationTimestamp: number;
  /** Tipo da mutação */
  mutationType: MutationType;
  /** Campos a serem alterados — NUNCA inclui totalPrice (derivado pelo reconcile) */
  fields: {
    qty?: number;
    price?: number | null;
    status?: string;
    name?: string;
    categoryId?: string;
    semanticVersion?: number;
  };
}

/**
 * Cria um CausalPatch a partir do estado atual do item e da mutação desejada.
 *
 * @param item Estado atual do item (pode ser undefined para itens novos)
 * @param mutationType Tipo da mutação
 * @param fields Campos a serem alterados (sem totalPrice)
 */
export function createCausalPatch(
  item: Item | undefined,
  mutationType: MutationType,
  fields: CausalPatch['fields'],
): CausalPatch {
  const expectedBaseVersion = item?.authorityVersion ?? 0;
  return {
    originId: ORIGIN_ID,
    expectedBaseVersion,
    authorityVersion: expectedBaseVersion + 1,
    mutationTimestamp: Date.now(),
    mutationType,
    fields,
  };
}

/**
 * Valida se um CausalPatch pode ser aplicado sobre um item.
 * Retorna { valid: true } se o patch é mais novo que o item atual.
 * Retorna { valid: false, reason } se o patch é stale.
 */
export function validateCausalPatch(
  patch: CausalPatch,
  currentItem: Item | undefined,
): { valid: true } | { valid: false; reason: string } {
  const currentVersion = currentItem?.authorityVersion ?? 0;

  if (patch.authorityVersion <= currentVersion) {
    return {
      valid: false,
      reason: `authorityVersion regression: patch=${patch.authorityVersion} <= current=${currentVersion} (origin=${patch.originId}, type=${patch.mutationType})`,
    };
  }

  if (patch.expectedBaseVersion !== currentVersion) {
    return {
      valid: false,
      reason: `expectedBaseVersion mismatch: expected=${patch.expectedBaseVersion}, current=${currentVersion} (origin=${patch.originId}, type=${patch.mutationType})`,
    };
  }

  return { valid: true };
}

/**
 * Valida se um valor de authorityVersion vindo de um snapshot Firestore
 * é mais novo que a versão local. Usado no onSnapshot handler para
 * descartar snapshots stale do cache.
 */
export function isSnapshotStaleByVersion(
  incomingVersion: number | undefined,
  currentVersion: number | undefined,
): boolean {
  if (incomingVersion === undefined) return false; // item sem version info — aceitar
  if (currentVersion === undefined) return false; // item novo — aceitar
  return incomingVersion < currentVersion;
}
