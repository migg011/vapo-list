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

import type { CausalPatch } from './causalPatch';
import { validateCausalPatch } from './causalPatch';
import type { Item, WritePayload } from '@/types';

export interface FinancialSnapshot {
  qty: number;
  price: number | null | undefined;
  totalPrice: number | null | undefined;
}

export interface FinancialPatch {
  qty?: number | null;
  price?: number | null;
}

export interface FinancialReconciliation {
  qty: number;
  price: number | null;
  totalPrice: number | null;
}

export interface ReconcileLog {
  changed: boolean;
  derived: boolean;
  prevQty: number;
  prevPrice: number | null | undefined;
  prevTotalPrice: number | null | undefined;
  newQty: number;
  newPrice: number | null;
  newTotalPrice: number | null;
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
export function reconcileFinancialState(
  current: FinancialSnapshot,
  patch?: FinancialPatch,
): { state: FinancialReconciliation; log: ReconcileLog } {
  const prevQty = current.qty;
  const prevPrice = current.price;
  const prevTotalPrice = current.totalPrice;

  const newQty = patch?.qty !== undefined && patch.qty !== null
    ? Math.max(Math.round(patch.qty), 1)
    : prevQty;

  const newPrice = patch !== undefined && 'price' in patch
    ? patch.price ?? null
    : (prevPrice ?? null);

  const newTotalPrice = newPrice !== null && newPrice >= 0 && newQty >= 1
    ? Math.round(newPrice * newQty * 100) / 100
    : null;

  const changed = newQty !== prevQty || newPrice !== (prevPrice ?? null) || newTotalPrice !== (prevTotalPrice ?? null);
  const derived = newPrice !== null && newTotalPrice !== null;

  return {
    state: { qty: newQty, price: newPrice, totalPrice: newTotalPrice },
    log: {
      changed,
      derived,
      prevQty,
      prevPrice,
      prevTotalPrice,
      newQty,
      newPrice,
      newTotalPrice,
    },
  };
}

/**
 * Versão simplificada que retorna apenas os campos financeiros reconciliados.
 * Usada quando o log de reconciliação não é necessário.
 */
export function reconcile(
  current: FinancialSnapshot,
  patch?: FinancialPatch,
): FinancialReconciliation {
  return reconcileFinancialState(current, patch).state;
}

/**
 * Cria um FinancialSnapshot a partir de um Item (React state).
 * Normaliza undefined → null para campos financeiros.
 */
export function snapshotFromItem(item: {
  qty: number;
  price?: number | null;
  totalPrice?: number | null;
}): FinancialSnapshot {
  return {
    qty: item.qty,
    price: item.price ?? null,
    totalPrice: item.totalPrice ?? null,
  };
}

/**
 * Converte FinancialReconciliation de volta para valores compatíveis
 * com o React state (totalPrice: undefined em vez de null).
 */
export function reconciliationToState(r: FinancialReconciliation): {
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
 * Reconcilia um CausalPatch contra o estado atual do item.
 * Valida versão causal, deriva campos financeiros, retorna write payload.
 *
 * @param currentItem Item atual (React state)
 * @param causalPatch Patch causal com versão
 * @returns WritePayload com campos para Firestore, ou { discarded: true }
 */
export function reconcileCausalPatch(
  currentItem: Item | undefined,
  causalPatch: CausalPatch,
): { writePayload: WritePayload } | { discarded: true; reason: string } {
  const versionCheck = validateCausalPatch(causalPatch, currentItem);
  if (!versionCheck.valid) {
    return { discarded: true, reason: versionCheck.reason };
  }

  const finPatch: { qty?: number; price?: number | null } = {};
  if (causalPatch.fields.qty !== undefined) finPatch.qty = causalPatch.fields.qty;
  if (causalPatch.fields.price !== undefined) finPatch.price = causalPatch.fields.price;
  const fin = reconcile(
    currentItem ? snapshotFromItem(currentItem) : { qty: 1, price: null, totalPrice: null },
    finPatch,
  );

  const writePayload: WritePayload = {
    qty: causalPatch.fields.qty !== undefined ? fin.qty : undefined,
    price: causalPatch.fields.price !== undefined ? fin.price : undefined,
    totalPrice: fin.totalPrice,
    authorityVersion: causalPatch.authorityVersion,
    originId: causalPatch.originId,
  };

  for (const [key, value] of Object.entries(causalPatch.fields)) {
    if (key !== 'qty' && key !== 'price') {
      writePayload[key] = value;
    }
  }

  const cleaned: WritePayload = {};
  for (const [key, value] of Object.entries(writePayload)) {
    if (value !== undefined) {
      (cleaned as Record<string, unknown>)[key] = value;
    }
  }

  return { writePayload: cleaned };
}
