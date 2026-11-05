import { describe, it, expect } from "vitest";
import {
  calcularSubtotalDoItem,
  calcularEstatisticasDaLista,
  agruparItensPorCategoria,
  gerarRelatorioPorCategoria,
  montarRegistroDoMes,
} from "../calculos";
import type { Categoria, Item } from "@/tipos";

const CATEGORIAS: Categoria[] = [
  { id: "mercearia", name: "Mercearia", color: "#111111" },
  { id: "bebidas", name: "Bebidas", color: "#222222" },
];

describe('registro mensal pronto para o Firestore', () => {
  it('omite preços ausentes e categoria principal ausente sem produzir undefined', () => {
    const registro = montarRegistroDoMes({
      chaveDoMes: '2026-10', itens: [item({ status: 'bought' })], categorias: CATEGORIAS,
    });
    expect(registro.items[0]).not.toHaveProperty('price');
    expect(registro.items[0]).not.toHaveProperty('totalPrice');
    expect(registro).not.toHaveProperty('topCategoryId');
    expect(registro).not.toHaveProperty('topCategoryName');
    expect(registro.totalSpent).toBe(0);
  });

  it('congela os valores do mês sem manter referência aos itens vivos', () => {
    const comprado = item({ status: 'bought', qty: 0.97, price: 10, totalPrice: 9.7 });
    const registro = montarRegistroDoMes({ chaveDoMes: '2026-10', itens: [comprado], categorias: CATEGORIAS });
    comprado.qty = 5;
    comprado.totalPrice = 50;
    expect(registro.items[0].qty).toBe(0.97);
    expect(registro.totalSpent).toBe(9.7);
    expect(registro.categoryTotals.mercearia.spent).toBe(9.7);
  });
});

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-1",
    name: "Arroz",
    categoryId: "mercearia",
    qty: 2,
    status: "pending",
    createdAt: 1000,
    ...overrides,
  };
}

describe("calculo do subtotal do item", () => {
  it("usa o totalPrice quando ele e valido", () => {
    expect(calcularSubtotalDoItem(item({ price: 3, qty: 2, totalPrice: 5 }))).toBe(5);
  });

  it("recalcula por preco vezes quantidade quando nao ha totalPrice", () => {
    expect(calcularSubtotalDoItem(item({ price: 3, qty: 2 }))).toBe(6);
  });

  it("ignora um totalPrice negativo e recalcula", () => {
    // A invariante financeira do dominio rejeita totalPrice negativo.
    expect(calcularSubtotalDoItem(item({ price: 3, qty: 2, totalPrice: -5 }))).toBe(6);
  });

  it("trata preco ausente como zero", () => {
    expect(calcularSubtotalDoItem(item({ qty: 2 }))).toBe(0);
  });

  it("trata preco negativo como zero", () => {
    expect(calcularSubtotalDoItem(item({ price: -3, qty: 2 }))).toBe(0);
  });

  it("trata quantidade invalida como um", () => {
    expect(calcularSubtotalDoItem(item({ price: 3, qty: 0 }))).toBe(3);
  });

  it("ignora valores nao finitos", () => {
    expect(calcularSubtotalDoItem(item({ price: Number.NaN, qty: 2 }))).toBe(0);
  });
});

describe("estatisticas da lista", () => {
  it("conta os itens por situacao", () => {
    const stats = calcularEstatisticasDaLista([
      item({ id: "1", status: "pending" }),
      item({ id: "2", status: "bought" }),
      item({ id: "3", status: "skip" }),
    ]);

    expect(stats.pending).toBe(1);
    expect(stats.bought).toBe(1);
    expect(stats.skip).toBe(1);
    expect(stats.total).toBe(2);
  });

  it("calcula o progresso sobre os itens considerados", () => {
    const stats = calcularEstatisticasDaLista([
      item({ id: "1", status: "pending" }),
      item({ id: "2", status: "bought" }),
      item({ id: "3", status: "bought" }),
    ]);

    expect(stats.progress).toBeCloseTo(2 / 3);
  });

  it("soma o gasto apenas dos itens comprados", () => {
    const stats = calcularEstatisticasDaLista([
      item({ id: "1", status: "bought", price: 3, qty: 2, totalPrice: 6 }),
      item({ id: "2", status: "pending", price: 10, qty: 1, totalPrice: 10 }),
    ]);

    expect(stats.spent).toBe(6);
    expect(stats.projected).toBe(16);
  });

  it("ignora os itens pulados nos totais", () => {
    const stats = calcularEstatisticasDaLista([
      item({ id: "1", status: "skip", price: 3, qty: 2, totalPrice: 6 }),
    ]);

    expect(stats.spent).toBe(0);
    expect(stats.projected).toBe(0);
  });

  it("devolve progresso zero para uma lista vazia", () => {
    const stats = calcularEstatisticasDaLista([]);

    expect(stats.progress).toBe(0);
    expect(stats.total).toBe(0);
  });
});

describe("agrupamento por categoria", () => {
  it("agrupa os itens pela categoria", () => {
    const grupos = agruparItensPorCategoria(
      [
        item({ id: "1", categoryId: "mercearia" }),
        item({ id: "2", categoryId: "bebidas" }),
        item({ id: "3", categoryId: "mercearia" }),
      ],
      CATEGORIAS,
    );

    expect(grupos).toHaveLength(2);
    const mercearia = grupos.find((g) => g.category.id === "mercearia");
    expect(mercearia?.items).toHaveLength(2);
  });

  it("cria a categoria ausente na lista de categorias", () => {
    const grupos = agruparItensPorCategoria(
      [item({ id: "1", categoryId: "categoria-nova" })],
      CATEGORIAS,
    );

    expect(grupos[0].category.id).toBe("categoria-nova");
    expect(grupos[0].category.name).toBe("categoria-nova");
  });

  it("ordena os itens pendentes antes dos comprados", () => {
    const grupos = agruparItensPorCategoria(
      [
        item({ id: "1", status: "bought", name: "B" }),
        item({ id: "2", status: "pending", name: "A" }),
      ],
      CATEGORIAS,
    );

    expect(grupos[0].items.map((i) => i.status)).toEqual(["pending", "bought"]);
  });
});

describe("relatorio por categoria", () => {
  it("agrega a contagem e os totais por categoria", () => {
    const relatorio = gerarRelatorioPorCategoria(
      [
        item({ id: "1", categoryId: "mercearia", status: "bought", price: 3, qty: 2, totalPrice: 6 }),
        item({ id: "2", categoryId: "mercearia", status: "pending", price: 4, qty: 1, totalPrice: 4 }),
        item({ id: "3", categoryId: "bebidas", status: "bought", price: 5, qty: 1, totalPrice: 5 }),
      ],
      CATEGORIAS,
    );

    const mercearia = relatorio.find((r) => r.categoryId === "mercearia");
    expect(mercearia?.itemCount).toBe(2);
    expect(mercearia?.spent).toBe(6);
    expect(mercearia?.projected).toBe(10);
  });

  it("ordena pelo maior projetado", () => {
    const relatorio = gerarRelatorioPorCategoria(
      [
        item({ id: "1", categoryId: "bebidas", price: 5, qty: 1, totalPrice: 5 }),
        item({ id: "2", categoryId: "mercearia", price: 30, qty: 1, totalPrice: 30 }),
      ],
      CATEGORIAS,
    );

    expect(relatorio[0].categoryId).toBe("mercearia");
  });

  it("ignora os itens pulados", () => {
    const relatorio = gerarRelatorioPorCategoria(
      [item({ id: "1", status: "skip", price: 3, qty: 2, totalPrice: 6 })],
      CATEGORIAS,
    );

    expect(relatorio).toHaveLength(0);
  });

  it("usa o mesmo subtotal das estatisticas da lista", () => {
    // A divergencia antiga: a tela aceitava totalPrice negativo e o PDF nao.
    const itens = [item({ id: "1", status: "bought", price: 3, qty: 2, totalPrice: -5 })];
    const stats = calcularEstatisticasDaLista(itens);
    const relatorio = gerarRelatorioPorCategoria(itens, CATEGORIAS);

    expect(stats.spent).toBe(6);
    expect(relatorio[0].spent).toBe(6);
  });
});
