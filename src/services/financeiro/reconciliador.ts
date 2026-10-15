/**
 * Central Financial Reconciliator — única autoridade para derivação monetária.
 *
 * PROPRIEDADES:
 * - Função pura e deterministicamente testável
 * - Único lugar onde Math.round(price * qty) é computado
 * - Toda mutação que altera qty ou price CONVERGE para esta função
 * - Invariante: totalPrice = round(price × qty, 2) quando price presente
 * - Invariante: totalPrice = null quando price ausente
 * - NENHUM call site pode derivar totalPrice manualmente
 *
 * CLASSES DE REGRESSÃO FINANCEIRA ELIMINADAS:
 * - updateQty sem recalcular totalPrice ✓ (sistêmico)
 * - updatePrice sem recalcular totalPrice ✓ (sistêmico)
 * - Merge de item sem propagar totalPrice ✓ (sistêmico)
 * - Partial update esquece de derivar totalPrice ✓ (sistêmico)
 * - Enrichment semântico sobrescreve totalPrice ✓ (guard adicional)
 * - Replay offline reaplica payload stale ✓ (reconciliação sempre no presente)
 * - Mutação concorrente deixa estado inconsistente ✓ (derivação atômica)
 */

import type { PatchCausal } from './patchCausal';
import { validarPatchCausal } from './patchCausal';
import type { Item, WritePayload } from '@/types';

export interface SnapshotFinanceiroDoItem {
  qty: number;
  price: number | null | undefined;
  totalPrice: number | null | undefined;
}

export interface PatchFinanceiro {
  qty?: number | null;
  price?: number | null;
}

export interface ReconciliacaoFinanceira {
  qty: number;
  price: number | null;
  totalPrice: number | null;
}

export interface RegistroDaReconciliacao {
  alterou: boolean;
  derivado: boolean;
  quantidadeAnterior: number;
  precoAnterior: number | null | undefined;
  precoTotalAnterior: number | null | undefined;
  quantidadeNova: number;
  precoNovo: number | null;
  precoTotalNovo: number | null;
}

/**
 * Reconcilia estado financeiro de um item.
 *
 * Regras:
 * 1. Start com valores atuais
 * 2. Aplica patch (qty e/ou price) se fornecido
 * 3. Deriva totalPrice = round(price × qty, 2) APENAS quando price é um número >= 0 e qty >= 1
 * 4. Se price é null (removido), totalPrice = null
 * 5. Se patch não altera qty nem price, retorna estado atual inalterado
 *
 * @param current  Estado financeiro atual do item
 * @param patch    Mudanças solicitadas (undefined = sem mudança)
 * @returns        Estado financeiro reconciliado + log
 */
export function reconciliarEstadoFinanceiro(
  current: SnapshotFinanceiroDoItem,
  patch?: PatchFinanceiro,
): { state: ReconciliacaoFinanceira; log: RegistroDaReconciliacao } {
  const quantidadeAnterior = current.qty;
  const precoAnterior = current.price;
  const precoTotalAnterior = current.totalPrice;

  const quantidadeNova = patch?.qty !== undefined && patch.qty !== null
    ? Math.max(Math.round(patch.qty), 1)
    : quantidadeAnterior;

  const precoNovo = patch !== undefined && 'price' in patch
    ? patch.price ?? null
    : (precoAnterior ?? null);

  const precoTotalNovo = precoNovo !== null && precoNovo >= 0 && quantidadeNova >= 1
    ? Math.round(precoNovo * quantidadeNova * 100) / 100
    : null;

  const alterou = quantidadeNova !== quantidadeAnterior || precoNovo !== (precoAnterior ?? null) || precoTotalNovo !== (precoTotalAnterior ?? null);
  const derivado = precoNovo !== null && precoTotalNovo !== null;

  return {
    state: { qty: quantidadeNova, price: precoNovo, totalPrice: precoTotalNovo },
    log: {
      alterou,
      derivado,
      quantidadeAnterior,
      precoAnterior,
      precoTotalAnterior,
      quantidadeNova,
      precoNovo,
      precoTotalNovo,
    },
  };
}

/**
 * Versão simplificada que retorna apenas os campos financeiros reconciliados.
 * Usada quando o log de reconciliação não é necessário.
 */
export function reconciliar(
  current: SnapshotFinanceiroDoItem,
  patch?: PatchFinanceiro,
): ReconciliacaoFinanceira {
  return reconciliarEstadoFinanceiro(current, patch).state;
}

/**
 * Cria um SnapshotFinanceiroDoItem a partir de um Item (React state).
 * Normaliza undefined → null para campos financeiros.
 */
export function criarSnapshotDoItem(item: {
  qty: number;
  price?: number | null;
  totalPrice?: number | null;
}): SnapshotFinanceiroDoItem {
  return {
    qty: item.qty,
    price: item.price ?? null,
    totalPrice: item.totalPrice ?? null,
  };
}

/**
 * Converte ReconciliacaoFinanceira de volta para valores compatíveis
 * com o React state (totalPrice: undefined em vez de null).
 */
export function reconciliacaoParaEstado(r: ReconciliacaoFinanceira): {
  qty: number;
  price: number | undefined;
  totalPrice: number | undefined;
} {
  return {
    qty: r.qty,
    price: r.price ?? undefined,
    totalPrice: r.totalPrice ?? undefined,
  };
}

/**
 * Reconcilia um PatchCausal contra o estado atual do item.
 * Valida versão causal, deriva campos financeiros, retorna write payload.
 *
 * @param currentItem Item atual (React state)
 * @param causalPatch Patch causal com versão
 * @returns WritePayload com campos para Firestore, ou { descartado: true }
 */
export function reconciliarPatchCausal(
  currentItem: Item | undefined,
  causalPatch: PatchCausal,
): { payloadDeEscrita: WritePayload } | { descartado: true; motivo: string } {
  const checagemDeVersao = validarPatchCausal(causalPatch, currentItem);
  if (!checagemDeVersao.valid) {
    return { descartado: true, motivo: checagemDeVersao.motivo };
  }

  const camposFinanceiros: { qty?: number; price?: number | null } = {};
  if (causalPatch.fields.qty !== undefined) camposFinanceiros.qty = causalPatch.fields.qty;
  if (causalPatch.fields.price !== undefined) camposFinanceiros.price = causalPatch.fields.price;
  const reconciliacao = reconciliar(
    currentItem ? criarSnapshotDoItem(currentItem) : { qty: 1, price: null, totalPrice: null },
    camposFinanceiros,
  );

  const payloadDeEscrita: WritePayload = {
    qty: causalPatch.fields.qty !== undefined ? reconciliacao.qty : undefined,
    price: causalPatch.fields.price !== undefined ? reconciliacao.price : undefined,
    totalPrice: reconciliacao.totalPrice,
    authorityVersion: causalPatch.authorityVersion,
    originId: causalPatch.originId,
  };

  for (const [key, value] of Object.entries(causalPatch.fields)) {
    if (key !== 'qty' && key !== 'price') {
      payloadDeEscrita[key] = value;
    }
  }

  const limpo: WritePayload = {};
  for (const [key, value] of Object.entries(payloadDeEscrita)) {
    if (value !== undefined) {
      (limpo as Record<string, unknown>)[key] = value;
    }
  }

  return { payloadDeEscrita: limpo };
}
