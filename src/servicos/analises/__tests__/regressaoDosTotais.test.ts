import { describe, expect, it } from 'vitest';
import type { Categoria, Item } from '@/tipos';
import { calcularEstatisticasDaLista, gerarRelatorioPorCategoria } from '../calculos';

const CATEGORIAS: Categoria[] = [
  { id: 'mercado', name: 'Mercado', color: '#111111' },
];

function criarItem(alteracoes: Partial<Item> = {}): Item {
  return {
    id: 'item-1', name: 'Banana', categoryId: 'mercado',
    qty: 0.97, price: 10, totalPrice: 9.7, status: 'bought', createdAt: 1,
    ...alteracoes,
  };
}

describe('regressão dos totais da lista e do relatório', () => {
  it('preserva o total zero de um item gratuito mesmo com preço unitário preenchido', () => {
    const itens = [criarItem({ qty: 1, price: 0.01, totalPrice: 0 })];

    expect(calcularEstatisticasDaLista(itens)).toMatchObject({ spent: 0, projected: 0 });
    expect(gerarRelatorioPorCategoria(itens, CATEGORIAS)).toEqual([
      expect.objectContaining({ spent: 0, projected: 0, itemCount: 1 }),
    ]);
  });

  it('mantém os totais de produtos por peso junto com pendentes e ignorados', () => {
    const itens = [
      criarItem(),
      criarItem({ id: 'pendente', qty: 2, price: 3, totalPrice: 6, status: 'pending' }),
      criarItem({ id: 'ignorado', totalPrice: 500, status: 'skip' }),
    ];

    expect(calcularEstatisticasDaLista(itens)).toEqual({
      pending: 1, bought: 1, skip: 1, total: 2, progress: 0.5, spent: 9.7, projected: 15.7,
    });
    expect(gerarRelatorioPorCategoria(itens, CATEGORIAS)).toEqual([
      expect.objectContaining({ itemCount: 2, spent: 9.7, projected: 15.7 }),
    ]);
  });

  it('altera apenas o gasto e o progresso ao marcar um item pendente como comprado', () => {
    const pendente = criarItem({ status: 'pending' });
    const comprado = { ...pendente, status: 'bought' as const };

    expect(calcularEstatisticasDaLista([pendente])).toMatchObject({ spent: 0, projected: 9.7, progress: 0 });
    expect(calcularEstatisticasDaLista([comprado])).toMatchObject({ spent: 9.7, projected: 9.7, progress: 1 });
    expect(gerarRelatorioPorCategoria([comprado], CATEGORIAS)).toEqual([
      expect.objectContaining({ spent: 9.7, projected: 9.7, itemCount: 1 }),
    ]);
    expect(pendente.status).toBe('pending');
  });

  it('inclui categorias removidas do cadastro nos totais sem perder os itens', () => {
    const itens = [criarItem({ categoryId: 'categoria-removida' })];

    expect(gerarRelatorioPorCategoria(itens, CATEGORIAS)).toEqual([{
      categoryId: 'categoria-removida', categoryName: 'categoria-removida', color: '#8A867C',
      itemCount: 1, spent: 9.7, projected: 9.7,
    }]);
    expect(calcularEstatisticasDaLista(itens).spent).toBe(9.7);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])(
    'recalcula total inválido %s com quantidade fracionária nas duas visões',
    (totalInvalido: number) => {
      const itens = [criarItem({ totalPrice: totalInvalido })];

      expect(calcularEstatisticasDaLista(itens).spent).toBeCloseTo(9.7);
      const relatorio = gerarRelatorioPorCategoria(itens, CATEGORIAS);
      expect(relatorio).toHaveLength(1);
      expect(relatorio[0].spent).toBeCloseTo(9.7);
      expect(relatorio[0].projected).toBeCloseTo(9.7);
    },
  );
});
