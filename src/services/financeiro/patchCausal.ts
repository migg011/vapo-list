/**
 * PatchCausal — modelo explícito de causalidade temporal para mutações distribuídas.
 *
 * PROPRIEDADES:
 * - authorityVersion é o guard principal (monotônico por item)
 * - Nenhum patch com version <= versaoAtual pode ser aplicado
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

let sequencia = 0;

/**
 * Identificador único desta tab/processo.
 * Persiste por toda a vida da SPA. Usado em todo PatchCausal.
 */
export const ID_DE_ORIGEM = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${++sequencia}`;

export type TipoDeMutacao =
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
export interface PatchCausal {
  originId: string;
  /** Versão que este patch ESPERA encontrar no item (base para o incremento) */
  versaoBaseEsperada: number;
  /** Versão que este patch PRODUZ (versaoBaseEsperada + 1) */
  authorityVersion: number;
  /** Timestamp lógico (para debug/observabilidade apenas) */
  carimboDeTempoDaMutacao: number;
  /** Tipo da mutação */
  tipoDeMutacao: TipoDeMutacao;
  /** Campos a serem alterados — NUNCA inclui totalPrice (derivado pelo reconciliar) */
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
 * Cria um PatchCausal a partir do estado atual do item e da mutação desejada.
 *
 * @param item Estado atual do item (pode ser undefined para itens novos)
 * @param tipoDeMutacao Tipo da mutação
 * @param fields Campos a serem alterados (sem totalPrice)
 */
export function criarPatchCausal(
  item: Item | undefined,
  tipoDeMutacao: TipoDeMutacao,
  fields: PatchCausal['fields'],
): PatchCausal {
  const versaoBaseEsperada = item?.authorityVersion ?? 0;
  return {
    originId: ID_DE_ORIGEM,
    versaoBaseEsperada,
    authorityVersion: versaoBaseEsperada + 1,
    carimboDeTempoDaMutacao: Date.now(),
    tipoDeMutacao,
    fields,
  };
}

/**
 * Valida se um PatchCausal pode ser aplicado sobre um item.
 * Retorna { valid: true } se o patch é mais novo que o item atual.
 * Retorna { valid: false, motivo } se o patch é stale.
 */
export function validarPatchCausal(
  patch: PatchCausal,
  currentItem: Item | undefined,
): { valid: true } | { valid: false; motivo: string } {
  const versaoAtual = currentItem?.authorityVersion ?? 0;

  if (patch.authorityVersion <= versaoAtual) {
    return {
      valid: false,
      motivo: `authorityVersion regression: patch=${patch.authorityVersion} <= current=${versaoAtual} (origin=${patch.originId}, type=${patch.tipoDeMutacao})`,
    };
  }

  if (patch.versaoBaseEsperada !== versaoAtual) {
    return {
      valid: false,
      motivo: `versaoBaseEsperada mismatch: expected=${patch.versaoBaseEsperada}, current=${versaoAtual} (origin=${patch.originId}, type=${patch.tipoDeMutacao})`,
    };
  }

  return { valid: true };
}

/**
 * Valida se um valor de authorityVersion vindo de um snapshot Firestore
 * é mais novo que a versão local. Usado no onSnapshot handler para
 * descartar snapshots stale do cache.
 */
export function eSnapshotObsoletoPorVersao(
  incomingVersion: number | undefined,
  versaoAtual: number | undefined,
): boolean {
  if (incomingVersion === undefined) return false; // item sem version info — aceitar
  if (versaoAtual === undefined) return false; // item novo — aceitar
  return incomingVersion < versaoAtual;
}
