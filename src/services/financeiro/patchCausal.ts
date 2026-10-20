/**
 * PatchCausal — modelo explícito de causalidade temporal para mutações distribuídas.
 *
 * PROPRIEDADES:
 * - authorityVersion é a guarda principal (monotônica por item)
 * - Nenhum patch com versão <= versão atual pode ser aplicado
 * - carimboDeTempoDaMutacao é APENAS para observabilidade/debug
 * - Toda mutação carrega originId (aba/processo) para rastreamento
 *
 * PONTOS DE GUARDA:
 * - escreverNoFirestore: valida a versão antes de gravar
 * - onSnapshot: descarta snapshot obsoleto por item
 * - Reprodução offline: valida a versão antes de reaplicar
 * - Hydratação: valida a versão antes de aplicar
 * - Fila offline: valida a versão antes de esvaziar a fila
 */

import type { Item } from '@/tipos';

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
 * presente aqui — a derivação financeira é feita pelo reconciliador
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
 * Retorna { valido: true } se o patch é mais novo que o item atual.
 * Retorna { valido: false, motivo } se o patch está obsoleto.
 */
export function validarPatchCausal(
  patch: PatchCausal,
  itemAtual: Item | undefined,
): { valido: true } | { valido: false; motivo: string } {
  const versaoAtual = itemAtual?.authorityVersion ?? 0;

  if (patch.authorityVersion <= versaoAtual) {
    return {
      valido: false,
      motivo: `authorityVersion regression: patch=${patch.authorityVersion} <= current=${versaoAtual} (origin=${patch.originId}, type=${patch.tipoDeMutacao})`,
    };
  }

  if (patch.versaoBaseEsperada !== versaoAtual) {
    return {
      valido: false,
      motivo: `versaoBaseEsperada mismatch: expected=${patch.versaoBaseEsperada}, current=${versaoAtual} (origin=${patch.originId}, type=${patch.tipoDeMutacao})`,
    };
  }

  return { valido: true };
}

/**
 * Verifica se um snapshot com a versão informada está obsoleto em relação
 * à versão atual do item. Usado no handler do onSnapshot para descartar
 * snapshots obsoletos vindos do cache.
 */
export function snapshotEstaObsoleto(
  versaoDoSnapshot: number | undefined,
  versaoAtual: number | undefined,
): boolean {
  if (versaoDoSnapshot === undefined) return false; // item sem informação de versão — aceitar
  if (versaoAtual === undefined) return false; // item novo — aceitar
  return versaoDoSnapshot < versaoAtual;
}
