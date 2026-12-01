import { describe, expect, it } from "vitest";
import { normalizarPorUnidade } from "../normalizarPorUnidade";
import type { ObservacaoDePreco } from "../estatisticaDePreco";

function observacao(parcial: Partial<ObservacaoDePreco> = {}): ObservacaoDePreco {
  return {
    produtoChave: "produto-a",
    nomeProduto: "Arroz",
    categoriaId: "mercearia",
    valorUnitario: 10,
    data: "2026-06-30",
    cnpj: "11111111111111",
    storeName: "Mercado A",
    ...parcial,
  };
}

describe("normalizarPorUnidade", () => {
  it("converte gramas e quilos para o preço por quilo", () => {
    const normalizadas = normalizarPorUnidade([
      observacao({ valorUnitario: 20, volume: { valor: 5, unidade: "kg" } }),
      observacao({ valorUnitario: 4.5, volume: { valor: 1, unidade: "kg" } }),
      observacao({ valorUnitario: 38, volume: { valor: 10, unidade: "kg" } }),
      observacao({ valorUnitario: 2, volume: { valor: 500, unidade: "g" } }),
    ]);

    expect(normalizadas.map((item) => item.valorUnitario)).toEqual([4, 4.5, 3.8, 4]);
    expect(normalizadas.every((item) => item.unidadeNormalizada === "kg")).toBe(true);
  });

  it("converte mililitros e litros para o preço por litro", () => {
    const normalizadas = normalizarPorUnidade([
      observacao({ valorUnitario: 8, volume: { valor: 2, unidade: "l" } }),
      observacao({ valorUnitario: 3, volume: { valor: 500, unidade: "ml" } }),
    ]);

    expect(normalizadas.map((item) => item.valorUnitario)).toEqual([4, 6]);
    expect(normalizadas.every((item) => item.unidadeNormalizada === "l")).toBe(true);
  });

  it("não normaliza quando falta volume em alguma observação", () => {
    const normalizadas = normalizarPorUnidade([
      observacao({ valorUnitario: 5, volume: { valor: 1, unidade: "kg" } }),
      observacao({ valorUnitario: 5 }),
    ]);

    expect(normalizadas.map((item) => item.valorUnitario)).toEqual([5, 5]);
    expect(normalizadas.every((item) => item.unidadeNormalizada === undefined)).toBe(true);
  });

  it("não normaliza unidade avulsa (`un`)", () => {
    const normalizadas = normalizarPorUnidade([
      observacao({ valorUnitario: 3, volume: { valor: 1, unidade: "un" } }),
      observacao({ valorUnitario: 4, volume: { valor: 1, unidade: "un" } }),
    ]);

    expect(normalizadas.map((item) => item.valorUnitario)).toEqual([3, 4]);
    expect(normalizadas.every((item) => item.unidadeNormalizada === undefined)).toBe(true);
  });

  it("não mistura massa e capacidade", () => {
    const normalizadas = normalizarPorUnidade([
      observacao({ valorUnitario: 5, volume: { valor: 1, unidade: "kg" } }),
      observacao({ valorUnitario: 5, volume: { valor: 1, unidade: "l" } }),
    ]);

    expect(normalizadas.every((item) => item.unidadeNormalizada === undefined)).toBe(true);
  });

  it("volume zero ou inválido mantém os valores originais", () => {
    const normalizadas = normalizarPorUnidade([
      observacao({ valorUnitario: 5, volume: { valor: 0, unidade: "kg" } }),
    ]);

    expect(normalizadas[0].valorUnitario).toBe(5);
    expect(normalizadas[0].unidadeNormalizada).toBeUndefined();
  });
});
