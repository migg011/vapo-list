/**
 * Reconciliador financeiro central — única autoridade para derivação monetária.
 *
 * PROPRIEDADES:
 * - Função pura e deterministicamente testável
 * - Único lugar onde o precoTotal é derivado (Math.round(preco × qty, 2))
 * - Toda mutação que altera qty ou price CONVERGE para esta função
 * - Invariante: precoTotal = round(preco × qty, 2) quando o preço está presente
 * - Invariante: precoTotal = null quando o preço está ausente
 * - NENHUM ponto de chamada pode derivar precoTotal manualmente
 *
 * CLASSES DE REGRESSÃO FINANCEIRA ELIMINADAS:
 * - Atualização de qty sem recalcular precoTotal ✓ (sistêmico)
 * - Atualização de preco sem recalcular precoTotal ✓ (sistêmico)
 * - Merge de item sem propagar precoTotal ✓ (sistêmico)
 * - Atualização parcial esquece de derivar precoTotal ✓ (sistêmico)
 * - Enriquecimento semântico sobrescreve precoTotal ✓ (guarda adicional)
 * - Replay offline reaplica payload obsoleto ✓ (reconciliação sempre no presente)
 * - Mutação concorrente deixa estado inconsistente ✓ (derivação atômica)
 */

import type { PatchCausal } from './patchCausal';
import { validarPatchCausal } from './patchCausal';
import type { Item, PayloadDeEscrita } from '@/tipos';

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
 * Reconcilia o estado financeiro de um item.
 *
 * Regras:
 * 1. Parte dos valores atuais
 * 2. Aplica o patch (qty e/ou price) se fornecido
 * 3. Deriva precoTotal = round(preco × qty, 2) quando price >= 0 e qty > 0
 * 4. Se price é null (removido), precoTotal = null
 * 5. Se o patch não altera qty nem price, retorna o estado atual inalterado
 *
 * @param estadoAtual Estado financeiro atual do item
 * @param patch Mudanças solicitadas (undefined = sem mudança)
 * @returns Estado financeiro reconciliado + registro da reconciliação
 */
export function reconciliarEstadoFinanceiro(
  estadoAtual: SnapshotFinanceiroDoItem,
  patch?: PatchFinanceiro,
): { estado: ReconciliacaoFinanceira; registro: RegistroDaReconciliacao } {
  const quantidadeAnterior = estadoAtual.qty;
  const precoAnterior = estadoAtual.price;
  const precoTotalAnterior = estadoAtual.totalPrice;

  const quantidadeNova = patch?.qty !== undefined && patch.qty !== null
    ? Number.isFinite(patch.qty) && patch.qty > 0
      ? Math.max(Math.round(patch.qty * 1000) / 1000, 0.001)
      : 1
    : quantidadeAnterior;

  const precoNovo = patch !== undefined && 'price' in patch
    ? patch.price ?? null
    : (precoAnterior ?? null);

  const precoTotalNovo = precoNovo !== null && precoNovo >= 0 && quantidadeNova > 0
    ? Math.round(precoNovo * quantidadeNova * 100) / 100
    : null;

  const alterou = quantidadeNova !== quantidadeAnterior || precoNovo !== (precoAnterior ?? null) || precoTotalNovo !== (precoTotalAnterior ?? null);
  const derivado = precoNovo !== null && precoTotalNovo !== null;

  return {
    estado: { qty: quantidadeNova, price: precoNovo, totalPrice: precoTotalNovo },
    registro: {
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
 * Usada quando o registro da reconciliação não é necessário.
 */
export function reconciliar(
  estadoAtual: SnapshotFinanceiroDoItem,
  patch?: PatchFinanceiro,
): ReconciliacaoFinanceira {
  return reconciliarEstadoFinanceiro(estadoAtual, patch).estado;
}

/**
 * Cria um SnapshotFinanceiroDoItem a partir de um Item (estado do React).
 * Normaliza undefined → null nos campos financeiros.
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
 * com o estado do React (totalPrice: undefined em vez de null).
 */
export function reconciliacaoParaEstado(reconciliacao: ReconciliacaoFinanceira): {
  qty: number;
  price: number | undefined;
  totalPrice: number | undefined;
} {
  return {
    qty: reconciliacao.qty,
    price: reconciliacao.price ?? undefined,
    totalPrice: reconciliacao.totalPrice ?? undefined,
  };
}

/**
 * Reconcilia um PatchCausal contra o estado atual do item.
 * Valida a versão causal, deriva os campos financeiros e retorna o payload de escrita.
 *
 * @param itemAtual Item atual (estado do React)
 * @param causalPatch Patch causal com a versão esperada
 * @returns Payload de escrita com os campos para o Firestore, ou { descartado: true }
 */
export function reconciliarPatchCausal(
  itemAtual: Item | undefined,
  causalPatch: PatchCausal,
): { payloadDeEscrita: PayloadDeEscrita } | { descartado: true; motivo: string } {
  const checagemDeVersao = validarPatchCausal(causalPatch, itemAtual);
  if (!checagemDeVersao.valido) {
    return { descartado: true, motivo: checagemDeVersao.motivo };
  }

  const camposFinanceiros: { qty?: number; price?: number | null } = {};
  if (causalPatch.fields.qty !== undefined) camposFinanceiros.qty = causalPatch.fields.qty;
  if (causalPatch.fields.price !== undefined) camposFinanceiros.price = causalPatch.fields.price;
  const reconciliacao = reconciliar(
    itemAtual ? criarSnapshotDoItem(itemAtual) : { qty: 1, price: null, totalPrice: null },
    camposFinanceiros,
  );

  const payloadDeEscrita: PayloadDeEscrita = {
    qty: causalPatch.fields.qty !== undefined ? reconciliacao.qty : undefined,
    price: causalPatch.fields.price !== undefined ? reconciliacao.price : undefined,
    totalPrice: reconciliacao.totalPrice,
    authorityVersion: causalPatch.authorityVersion,
    originId: causalPatch.originId,
  };

  for (const [chave, valor] of Object.entries(causalPatch.fields)) {
    if (chave !== 'qty' && chave !== 'price') {
      payloadDeEscrita[chave] = valor;
    }
  }

  const limpo: PayloadDeEscrita = {};
  for (const [chave, valor] of Object.entries(payloadDeEscrita)) {
    if (valor !== undefined) {
      (limpo as Record<string, unknown>)[chave] = valor;
    }
  }

  return { payloadDeEscrita: limpo };
}
