/**
 * CHAOS: Financial Reconciliator — invariantes, concorrência, edge cases.
 *
 * Cenários:
 *   1. Invariante core: totalPrice = round(price × qty, 2)
 *   2. Invariante: price null → totalPrice null
 *   3. Invariante: qty clamped a [1, ∞)
 *   4. qty incremento → totalPrice derivado
 *   5. price change → totalPrice derivado
 *   6. Ambos qty + price mudam simultaneamente
 *   7. price removido → totalPrice null
 *   8. Múltiplos incrementos de qty em sequência (simula clique rápido)
 *   9. Merge bulk import com price pre-existente
 *   10. Precisão de ponto flutuante
 *   11. criarSnapshotDoItem e reconciliacaoParaEstado
 *   12. Sem patch → mesmo estado
 *
 * NENHUM teste usa timeout. Ordem temporal controlada por chamadas síncronas.
 */

import { describe, it, expect } from 'vitest';
import {
  reconciliarEstadoFinanceiro,
  reconciliar,
  criarSnapshotDoItem,
  reconciliacaoParaEstado,
} from '../reconciliador';
import type { SnapshotFinanceiroDoItem } from '../reconciliador';

function snap(qty: number, price?: number | null, totalPrice?: number | null): SnapshotFinanceiroDoItem {
  return { qty, price: price ?? null, totalPrice: totalPrice ?? null };
}

describe('Invariante core: totalPrice = round(price × qty, 2)', () => {
  it('price presente: totalPrice = price × qty', () => {
    const r = reconciliar(snap(11, 3));
    expect(r.qty).toBe(11);
    expect(r.price).toBe(3);
    expect(r.totalPrice).toBe(33);
  });

  it('qty=1: totalPrice = price', () => {
    const r = reconciliar(snap(1, 5.99));
    expect(r.totalPrice).toBe(5.99);
  });

  it('preço fracionário: arredondamento correto', () => {
    const r = reconciliar(snap(3, 1.33));
    expect(r.totalPrice).toBe(3.99);
  });

  it('preço com 3 casas decimais: truncado para 2', () => {
    const r = reconciliar(snap(2, 1.337));
    expect(r.totalPrice).toBe(2.67); // 1.337 * 2 = 2.674 → round 2.67
  });

  it('qty grande: multiplicação correta', () => {
    const r = reconciliar(snap(100, 2.50));
    expect(r.totalPrice).toBe(250);
  });

  it('price = 0: totalPrice = 0', () => {
    const r = reconciliar(snap(10, 0));
    expect(r.totalPrice).toBe(0);
  });
});

describe('Invariante: price null → totalPrice null', () => {
  it('price nunca definido', () => {
    const r = reconciliar(snap(1));
    expect(r.price).toBeNull();
    expect(r.totalPrice).toBeNull();
  });

  it('price removido (patch: price=null)', () => {
    const r = reconciliar(snap(5, 3, 15), { price: null });
    expect(r.price).toBeNull();
    expect(r.totalPrice).toBeNull();
  });

  it('price undefined → tratado como null', () => {
    const r = reconciliar(snap(5, undefined, 15));
    expect(r.price).toBeNull();
    expect(r.totalPrice).toBeNull();
  });
});

describe('Invariante: qty clamped a [1, ∞)', () => {
  it('qty = 0 → clamped para 1', () => {
    const r = reconciliar(snap(5), { qty: 0 });
    expect(r.qty).toBe(1);
  });

  it('qty negativo → clamped para 1', () => {
    const r = reconciliar(snap(5), { qty: -3 });
    expect(r.qty).toBe(1);
  });

  it('qty fracionário → arredondado', () => {
    const r = reconciliar(snap(5), { qty: 3.7 });
    expect(r.qty).toBe(4);
  });
});

describe('Mutation: qty incremento', () => {
  it('addItem merge: qty 1→2 com price=3 → totalPrice 3→6', () => {
    const r = reconciliar(snap(1, 3, 3), { qty: 2 });
    expect(r.totalPrice).toBe(6);
  });

  it('updateQty(+5) em item com price=3 → totalPrice 33', () => {
    const r = reconciliar(snap(6, 3, 18), { qty: 11 });
    expect(r.totalPrice).toBe(33);
  });

  it('updateQty(-1) em item com qty=1 → qty=1 (floor)', () => {
    const r = reconciliar(snap(1, 5, 5), { qty: 0 });
    expect(r.qty).toBe(1);
    expect(r.totalPrice).toBe(5);
  });
});

describe('Mutation: price change', () => {
  it('updatePrice: 3→5 com qty=10 → totalPrice 30→50', () => {
    const r = reconciliar(snap(10, 3, 30), { price: 5 });
    expect(r.totalPrice).toBe(50);
  });

  it('updatePrice(null): remove price → totalPrice null', () => {
    const r = reconciliar(snap(10, 3, 30), { price: null });
    expect(r.price).toBeNull();
    expect(r.totalPrice).toBeNull();
  });
});

describe('Mutation: ambos qty + price simultâneos', () => {
  it('qty e price mudam → totalPrice derivado do novo par', () => {
    const r = reconciliar(snap(1, 3, 3), { qty: 12, price: 5 });
    expect(r.qty).toBe(12);
    expect(r.price).toBe(5);
    expect(r.totalPrice).toBe(60);
  });

  it('handleBulkImportItem merge: existing {qty:1,price:3} + finalQty=11, price=3 → qty=12, totalPrice=36', () => {
    const r = reconciliar(snap(1, 3, 3), { qty: 12, price: 3 });
    expect(r.qty).toBe(12);
    expect(r.totalPrice).toBe(36);
  });

  it('bulk import new item: {qty:1} + qty=11,price=3 → totalPrice=33', () => {
    const r = reconciliar(snap(1, null, null), { qty: 11, price: 3 });
    expect(r.totalPrice).toBe(33);
  });
});

describe('Múltiplos incrementos de qty (simula clique rápido)', () => {
  it('3 incrementos de +1 cada', () => {
    let state = snap(2, 3, 6);
    state = reconciliar(state, { qty: 3 }); // +1
    state = reconciliar(state, { qty: 4 }); // +1
    state = reconciliar(state, { qty: 5 }); // +1
    expect(state.totalPrice).toBe(15); // 5 × 3
  });

  it('incremento e price change intercalados', () => {
    let state = snap(1, 3, 3);
    state = reconciliar(state, { qty: 3 });     // +2
    state = reconciliar(state, { price: 5 });    // price 5
    state = reconciliar(state, { qty: 10 });     // +7
    expect(state.qty).toBe(10);
    expect(state.price).toBe(5);
    expect(state.totalPrice).toBe(50); // 10 × 5
  });
});

describe('Precisão de ponto flutuante', () => {
  it('3 × 0.1 = 0.3 (não 0.30000000000000004)', () => {
    const r = reconciliar(snap(3, 0.1));
    expect(r.totalPrice).toBe(0.3);
  });

  it('0.1 + 0.2 = 0.3', () => {
    const r = reconciliar(snap(2, 0.15));
    expect(r.totalPrice).toBe(0.3);
  });

  it('2.01 × 3 = 6.03', () => {
    const r = reconciliar(snap(3, 2.01));
    expect(r.totalPrice).toBe(6.03);
  });
});

describe('Sem patch → mesmo estado', () => {
  it('reconciliar sem patch retorna estado inalterado', () => {
    const current = snap(10, 3, 30);
    const r = reconciliar(current);
    expect(r.qty).toBe(10);
    expect(r.price).toBe(3);
    expect(r.totalPrice).toBe(30);
  });

  it('reconciliar com patch vazio retorna inalterado', () => {
    const current = snap(10, 3, 30);
    const r = reconciliar(current, {});
    expect(r.qty).toBe(10);
    expect(r.price).toBe(3);
    expect(r.totalPrice).toBe(30);
  });
});

describe('reconciliarEstadoFinanceiro: log', () => {
  it('log reflete mudança quando qty altera', () => {
    const { log } = reconciliarEstadoFinanceiro(snap(1, 3, 3), { qty: 5 });
    expect(log.alterou).toBe(true);
    expect(log.derivado).toBe(true);
    expect(log.quantidadeAnterior).toBe(1);
    expect(log.quantidadeNova).toBe(5);
  });

  it('log mostra sem mudança quando patch = undefined', () => {
    const { log } = reconciliarEstadoFinanceiro(snap(5, 3, 15));
    expect(log.alterou).toBe(false);
  });
});

describe('criarSnapshotDoItem e reconciliacaoParaEstado', () => {
  it('criarSnapshotDoItem normaliza undefined → null', () => {
    const s = criarSnapshotDoItem({ qty: 5, price: undefined, totalPrice: undefined });
    expect(s.price).toBeNull();
    expect(s.totalPrice).toBeNull();
  });

  it('criarSnapshotDoItem preserva qty', () => {
    const s = criarSnapshotDoItem({ qty: 11 });
    expect(s.qty).toBe(11);
  });

  it('criarSnapshotDoItem preserva null', () => {
    const s = criarSnapshotDoItem({ qty: 5, price: null, totalPrice: null });
    expect(s.price).toBeNull();
    expect(s.totalPrice).toBeNull();
  });

  it('reconciliacaoParaEstado converte null → undefined', () => {
    const st = reconciliacaoParaEstado({ qty: 5, price: null, totalPrice: null });
    expect(st.price).toBeUndefined();
    expect(st.totalPrice).toBeUndefined();
  });

  it('reconciliacaoParaEstado preserva valores numéricos', () => {
    const st = reconciliacaoParaEstado({ qty: 11, price: 3, totalPrice: 33 });
    expect(st.price).toBe(3);
    expect(st.totalPrice).toBe(33);
  });
});
