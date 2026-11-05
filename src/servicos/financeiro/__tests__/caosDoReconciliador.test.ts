/**
 * CAOS: Reconciliador financeiro — invariantes, concorrência, casos de borda.
 *
 * Cenários:
 *   1. Invariante central: precoTotal = round(preco × qty, 2)
 *   2. Invariante: preco null → precoTotal null
 *   3. Invariante: quantidade positiva preserva até três casas decimais
 *   4. Incremento de qty → precoTotal derivado
 *   5. Mudança de preco → precoTotal derivado
 *   6. qty e preco mudam simultaneamente
 *   7. preco removido → precoTotal null
 *   8. Múltiplos incrementos de qty em sequência (simula clique rápido)
 *   9. Merge de importação em lote com preco pré-existente
 *  10. Precisão de ponto flutuante
 *  11. criarSnapshotDoItem e reconciliacaoParaEstado
 *  12. Sem patch → mesmo estado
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

function criarEstado(qty: number, price?: number | null, totalPrice?: number | null): SnapshotFinanceiroDoItem {
  return { qty, price: price ?? null, totalPrice: totalPrice ?? null };
}

describe('Invariante central: precoTotal = round(preco × qty, 2)', () => {
  it('com preço: precoTotal = preco × qty', () => {
    const resultado = reconciliar(criarEstado(11, 3));
    expect(resultado.qty).toBe(11);
    expect(resultado.price).toBe(3);
    expect(resultado.totalPrice).toBe(33);
  });

  it('qty=1: precoTotal = preco', () => {
    const resultado = reconciliar(criarEstado(1, 5.99));
    expect(resultado.totalPrice).toBe(5.99);
  });

  it('preço fracionário: arredondamento correto', () => {
    const resultado = reconciliar(criarEstado(3, 1.33));
    expect(resultado.totalPrice).toBe(3.99);
  });

  it('preço com 3 casas decimais: truncado para 2', () => {
    const resultado = reconciliar(criarEstado(2, 1.337));
    expect(resultado.totalPrice).toBe(2.67); // 1.337 * 2 = 2.674 → round 2.67
  });

  it('qty grande: multiplicação correta', () => {
    const resultado = reconciliar(criarEstado(100, 2.50));
    expect(resultado.totalPrice).toBe(250);
  });

  it('preco = 0: precoTotal = 0', () => {
    const resultado = reconciliar(criarEstado(10, 0));
    expect(resultado.totalPrice).toBe(0);
  });
});

describe('Invariante: preco null → precoTotal null', () => {
  it('preço nunca definido', () => {
    const resultado = reconciliar(criarEstado(1));
    expect(resultado.price).toBeNull();
    expect(resultado.totalPrice).toBeNull();
  });

  it('preço removido (patch: price=null)', () => {
    const resultado = reconciliar(criarEstado(5, 3, 15), { price: null });
    expect(resultado.price).toBeNull();
    expect(resultado.totalPrice).toBeNull();
  });

  it('preço undefined → tratado como null', () => {
    const resultado = reconciliar(criarEstado(5, undefined, 15));
    expect(resultado.price).toBeNull();
    expect(resultado.totalPrice).toBeNull();
  });
});

describe('Invariante: quantidade positiva com precisão de três casas', () => {
  it('qty = 0 → limitada a 1', () => {
    const resultado = reconciliar(criarEstado(5), { qty: 0 });
    expect(resultado.qty).toBe(1);
  });

  it('qty negativo → limitada a 1', () => {
    const resultado = reconciliar(criarEstado(5), { qty: -3 });
    expect(resultado.qty).toBe(1);
  });

  it('preserva a quantidade fracionária e deriva o total correspondente', () => {
    // O arredondamento inteiro anterior contrariava o contrato de produtos
    // por peso: 3,7 kg não podem ser cobrados como 4 kg (P2 do AGENTS §11).
    const resultado = reconciliar(criarEstado(5, 10), { qty: 3.7 });
    expect(resultado.qty).toBe(3.7);
    expect(resultado.totalPrice).toBe(37);
  });

  it('deriva o total de quantidade menor que um sem patch', () => {
    expect(reconciliar(criarEstado(0.97, 10))).toEqual({
      qty: 0.97, price: 10, totalPrice: 9.7,
    });
  });

  it('preserva três casas na alteração de quantidade e duas no total', () => {
    expect(reconciliar(criarEstado(1, 7.5), { qty: 0.125 })).toEqual({
      qty: 0.125, price: 7.5, totalPrice: 0.94,
    });
  });

  it('remove o ruído de ponto flutuante da quantidade após incremento fracionário', () => {
    expect(reconciliar(criarEstado(0.1, 10), { qty: 0.1 + 0.2 })).toEqual({
      qty: 0.3, price: 10, totalPrice: 3,
    });
  });

  it('recalcula o total ao editar o preço de um item por peso', () => {
    expect(reconciliar(criarEstado(0.97, 10, 9.7), { price: 20 })).toEqual({
      qty: 0.97, price: 20, totalPrice: 19.4,
    });
  });
});

describe('Mutações: incremento de qty', () => {
  it('adicionar item com merge: qty 1→2 com preco=3 → precoTotal 3→6', () => {
    const resultado = reconciliar(criarEstado(1, 3, 3), { qty: 2 });
    expect(resultado.totalPrice).toBe(6);
  });

  it('incremento de +5 em item com preco=3 → precoTotal 33', () => {
    const resultado = reconciliar(criarEstado(6, 3, 18), { qty: 11 });
    expect(resultado.totalPrice).toBe(33);
  });

  it('decremento de -1 em item com qty=1 → qty=1 (piso)', () => {
    const resultado = reconciliar(criarEstado(1, 5, 5), { qty: 0 });
    expect(resultado.qty).toBe(1);
    expect(resultado.totalPrice).toBe(5);
  });
});

describe('Mutações: mudança de preco', () => {
  it('preco de 3→5 com qty=10 → precoTotal 30→50', () => {
    const resultado = reconciliar(criarEstado(10, 3, 30), { price: 5 });
    expect(resultado.totalPrice).toBe(50);
  });

  it('preco removido (null) → precoTotal null', () => {
    const resultado = reconciliar(criarEstado(10, 3, 30), { price: null });
    expect(resultado.price).toBeNull();
    expect(resultado.totalPrice).toBeNull();
  });
});

describe('Mutações: qty e preco simultâneos', () => {
  it('qty e preco mudam → precoTotal derivado do novo par', () => {
    const resultado = reconciliar(criarEstado(1, 3, 3), { qty: 12, price: 5 });
    expect(resultado.qty).toBe(12);
    expect(resultado.price).toBe(5);
    expect(resultado.totalPrice).toBe(60);
  });

  it('merge do handleBulkImportItem: existente {qty:1,price:3} + qty=11, preco=3 → qty=12, precoTotal=36', () => {
    const resultado = reconciliar(criarEstado(1, 3, 3), { qty: 12, price: 3 });
    expect(resultado.qty).toBe(12);
    expect(resultado.totalPrice).toBe(36);
  });

  it('item novo em importação em lote: {qty:1} + qty=11, preco=3 → precoTotal=33', () => {
    const resultado = reconciliar(criarEstado(1, null, null), { qty: 11, price: 3 });
    expect(resultado.totalPrice).toBe(33);
  });
});

describe('Múltiplos incrementos de qty (simula clique rápido)', () => {
  it('3 incrementos de +1 cada', () => {
    let estado = criarEstado(2, 3, 6);
    estado = reconciliar(estado, { qty: 3 }); // +1
    estado = reconciliar(estado, { qty: 4 }); // +1
    estado = reconciliar(estado, { qty: 5 }); // +1
    expect(estado.totalPrice).toBe(15); // 5 × 3
  });

  it('incremento e mudança de preço intercalados', () => {
    let estado = criarEstado(1, 3, 3);
    estado = reconciliar(estado, { qty: 3 });     // +2
    estado = reconciliar(estado, { price: 5 });   // preço 5
    estado = reconciliar(estado, { qty: 10 });    // +7
    expect(estado.qty).toBe(10);
    expect(estado.price).toBe(5);
    expect(estado.totalPrice).toBe(50); // 10 × 5
  });
});

describe('Precisão de ponto flutuante', () => {
  it('3 × 0.1 = 0.3 (não 0.30000000000000004)', () => {
    const resultado = reconciliar(criarEstado(3, 0.1));
    expect(resultado.totalPrice).toBe(0.3);
  });

  it('2 × 0.15 = 0.3', () => {
    const resultado = reconciliar(criarEstado(2, 0.15));
    expect(resultado.totalPrice).toBe(0.3);
  });

  it('2.01 × 3 = 6.03', () => {
    const resultado = reconciliar(criarEstado(3, 2.01));
    expect(resultado.totalPrice).toBe(6.03);
  });
});

describe('Sem patch → mesmo estado', () => {
  it('reconciliar sem patch retorna estado inalterado', () => {
    const estadoAtual = criarEstado(10, 3, 30);
    const resultado = reconciliar(estadoAtual);
    expect(resultado.qty).toBe(10);
    expect(resultado.price).toBe(3);
    expect(resultado.totalPrice).toBe(30);
  });

  it('reconciliar com patch vazio retorna estado inalterado', () => {
    const estadoAtual = criarEstado(10, 3, 30);
    const resultado = reconciliar(estadoAtual, {});
    expect(resultado.qty).toBe(10);
    expect(resultado.price).toBe(3);
    expect(resultado.totalPrice).toBe(30);
  });
});

describe('reconciliarEstadoFinanceiro: registro', () => {
  it('registro reflete mudança quando qty altera', () => {
    const { registro } = reconciliarEstadoFinanceiro(criarEstado(1, 3, 3), { qty: 5 });
    expect(registro.alterou).toBe(true);
    expect(registro.derivado).toBe(true);
    expect(registro.quantidadeAnterior).toBe(1);
    expect(registro.quantidadeNova).toBe(5);
  });

  it('registro mostra sem mudança quando patch = undefined', () => {
    const { registro } = reconciliarEstadoFinanceiro(criarEstado(5, 3, 15));
    expect(registro.alterou).toBe(false);
  });
});

describe('criarSnapshotDoItem e reconciliacaoParaEstado', () => {
  it('criarSnapshotDoItem normaliza undefined → null', () => {
    const snapshot = criarSnapshotDoItem({ qty: 5, price: undefined, totalPrice: undefined });
    expect(snapshot.price).toBeNull();
    expect(snapshot.totalPrice).toBeNull();
  });

  it('criarSnapshotDoItem preserva qty', () => {
    const snapshot = criarSnapshotDoItem({ qty: 11 });
    expect(snapshot.qty).toBe(11);
  });

  it('criarSnapshotDoItem preserva null', () => {
    const snapshot = criarSnapshotDoItem({ qty: 5, price: null, totalPrice: null });
    expect(snapshot.price).toBeNull();
    expect(snapshot.totalPrice).toBeNull();
  });

  it('reconciliacaoParaEstado converte null → undefined', () => {
    const estadoDevolvido = reconciliacaoParaEstado({ qty: 5, price: null, totalPrice: null });
    expect(estadoDevolvido.price).toBeUndefined();
    expect(estadoDevolvido.totalPrice).toBeUndefined();
  });

  it('reconciliacaoParaEstado preserva valores numéricos', () => {
    const estadoDevolvido = reconciliacaoParaEstado({ qty: 11, price: 3, totalPrice: 33 });
    expect(estadoDevolvido.price).toBe(3);
    expect(estadoDevolvido.totalPrice).toBe(33);
  });
});
