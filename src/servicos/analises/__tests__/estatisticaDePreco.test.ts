import { describe, expect, it } from "vitest";
import {
  agruparObservacoesPorProduto,
  calcularEstatisticaDePreco,
  type ObservacaoDePreco,
} from "../estatisticaDePreco";

const HOJE = "2026-06-30";

function observacao(parcial: Partial<ObservacaoDePreco> = {}): ObservacaoDePreco {
  return {
    produtoChave: "produto-a",
    nomeProduto: "Arroz",
    categoriaId: "mercearia",
    valorUnitario: 10,
    data: HOJE,
    cnpj: "11111111111111",
    storeName: "Mercado A",
    ...parcial,
  };
}

describe("calcularEstatisticaDePreco — mediana e faixa", () => {
  it("calcula mediana ímpar, faixa e contagem", () => {
    const estatistica = calcularEstatisticaDePreco(
      [10, 12, 11, 13, 11].map((valor) => observacao({ valorUnitario: valor })),
      { hoje: HOJE, janelaDias: 3650 },
    );

    expect(estatistica).toMatchObject({
      mediana: 11,
      faixa: { min: 10, max: 13 },
      contagem: 5,
      escopoUsado: "todasLojas",
    });
  });

  it("usa a média dos dois centrais quando a contagem é par", () => {
    const estatistica = calcularEstatisticaDePreco(
      [10, 12, 11, 13].map((valor) => observacao({ valorUnitario: valor })),
      { hoje: HOJE, janelaDias: 3650 },
    );

    expect(estatistica?.mediana).toBe(11.5);
  });

  it("devolve a data mais recente do conjunto", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ data: "2026-06-01" }),
        observacao({ data: "2026-06-20" }),
        observacao({ data: "2026-05-10" }),
      ],
      { hoje: HOJE },
    );

    expect(estatistica?.dataMaisRecente).toBe("2026-06-20");
  });

  it("devolve null para entrada vazia", () => {
    expect(calcularEstatisticaDePreco([], { hoje: HOJE })).toBeNull();
  });
});

describe("calcularEstatisticaDePreco — escopo", () => {
  it("mesmaLoja considera só o CNPJ alvo", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ cnpj: "11111111111111", valorUnitario: 10 }),
        observacao({ cnpj: "11111111111111", valorUnitario: 12 }),
        observacao({ cnpj: "22222222222222", valorUnitario: 99 }),
      ],
      { hoje: HOJE, escopo: "mesmaLoja", cnpjAlvo: "11111111111111", minObservacoes: 2 },
    );

    expect(estatistica).toMatchObject({ contagem: 2, escopoUsado: "mesmaLoja" });
    expect(estatistica?.faixa.max).toBe(12);
  });

  it("categoria considera só a categoria alvo", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ categoriaId: "mercearia", valorUnitario: 10 }),
        observacao({ categoriaId: "limpeza", valorUnitario: 99 }),
        observacao({ categoriaId: "mercearia", valorUnitario: 14 }),
      ],
      { hoje: HOJE, escopo: "categoria", categoriaAlvo: "mercearia" },
    );

    expect(estatistica).toMatchObject({ contagem: 2, escopoUsado: "categoria" });
  });

  it("não mistura produtos de chaves diferentes", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ produtoChave: "produto-a", valorUnitario: 10 }),
        observacao({ produtoChave: "produto-b", valorUnitario: 999 }),
      ],
      { hoje: HOJE, minObservacoes: 1 },
    );

    expect(estatistica).toMatchObject({ contagem: 1, mediana: 10 });
  });
});

describe("calcularEstatisticaDePreco — cascata de escopo", () => {
  const daLoja = (valor: number, cnpj = "11111111111111") =>
    observacao({ valorUnitario: valor, cnpj });

  it("para no escopo pedido quando há observações suficientes", () => {
    const estatistica = calcularEstatisticaDePreco(
      [10, 11, 12, 13, 14].map((valor) => daLoja(valor)),
      { hoje: HOJE, escopo: "mesmaLoja", cnpjAlvo: "11111111111111" },
    );

    expect(estatistica?.escopoUsado).toBe("mesmaLoja");
  });

  it("cai para todasLojas quando a loja tem menos que o mínimo", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        daLoja(10),
        daLoja(20, "22222222222222"),
        daLoja(21, "22222222222222"),
        daLoja(22, "22222222222222"),
        daLoja(23, "22222222222222"),
      ],
      { hoje: HOJE, escopo: "mesmaLoja", cnpjAlvo: "11111111111111" },
    );

    expect(estatistica).toMatchObject({ escopoUsado: "todasLojas", contagem: 5 });
  });

  it("cai para categoria quando todasLojas também tem menos que o mínimo", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ categoriaId: "mercearia", valorUnitario: 10, cnpj: "1" }),
        observacao({ categoriaId: "mercearia", valorUnitario: 11, cnpj: "2" }),
        observacao({ categoriaId: "mercearia", valorUnitario: 12, cnpj: "3" }),
        observacao({ categoriaId: "mercearia", valorUnitario: 13, cnpj: "4" }),
        observacao({ categoriaId: "mercearia", valorUnitario: 14, cnpj: "5" }),
        observacao({ categoriaId: "mercearia", valorUnitario: 15, cnpj: "6" }),
      ],
      { hoje: HOJE, escopo: "todasLojas", categoriaAlvo: "mercearia", minObservacoes: 7 },
    );

    expect(estatistica?.escopoUsado).toBe("categoria");
    expect(estatistica?.contagem).toBe(6);
  });

  it("categoria é o último degrau e devolve mesmo com menos que o mínimo", () => {
    const estatistica = calcularEstatisticaDePreco(
      [observacao({ categoriaId: "mercearia", valorUnitario: 10 })],
      { hoje: HOJE, escopo: "categoria", categoriaAlvo: "mercearia" },
    );

    expect(estatistica).toMatchObject({ escopoUsado: "categoria", contagem: 1 });
  });

  it("fallback desligado respeita o escopo pedido mesmo abaixo do mínimo", () => {
    const estatistica = calcularEstatisticaDePreco(
      [daLoja(10)],
      { hoje: HOJE, escopo: "mesmaLoja", cnpjAlvo: "11111111111111", fallback: false },
    );

    expect(estatistica?.escopoUsado).toBe("mesmaLoja");
    expect(estatistica?.contagem).toBe(1);
  });

  it("devolve null quando não há observação do produto pedido", () => {
    const estatistica = calcularEstatisticaDePreco(
      [observacao({ produtoChave: "produto-a", cnpj: "11111111111111" })],
      { hoje: HOJE, produtoChave: "produto-inexistente" },
    );

    expect(estatistica).toBeNull();
  });
});

describe("calcularEstatisticaDePreco — janela de 90 dias", () => {
  it("descarta observações mais antigas que a janela (limite inclusivo)", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ valorUnitario: 10, data: "2026-04-01" }),
        observacao({ valorUnitario: 12, data: "2026-03-01" }),
        observacao({ valorUnitario: 30, data: "2026-05-01" }),
        observacao({ valorUnitario: 40, data: "2026-06-01" }),
        observacao({ valorUnitario: 50, data: "2026-06-30" }),
        observacao({ valorUnitario: 4, data: "2026-04-01" }),
      ],
      { hoje: HOJE, janelaDias: 90 },
    );

    // 2026-06-30 - 90 dias = 2026-04-01, então as duas obs. dessa data entram.
    expect(estatistica?.contagem).toBe(5);
  });

  it("uma promoção isolada não move a mediana", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        ...Array.from({ length: 9 }, () => observacao({ valorUnitario: 10 })),
        observacao({ valorUnitario: 5 }),
      ],
      { hoje: HOJE },
    );

    expect(estatistica?.mediana).toBe(10);
  });

  it("janela 0 considera só as observações de hoje", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ data: HOJE, valorUnitario: 10 }),
        observacao({ data: "2026-06-29", valorUnitario: 99 }),
      ],
      { hoje: HOJE, janelaDias: 0, minObservacoes: 1 },
    );

    expect(estatistica).toMatchObject({ contagem: 1, mediana: 10 });
  });

  it("sem observação dentro da janela devolve null", () => {
    const estatistica = calcularEstatisticaDePreco(
      [observacao({ data: "2025-01-01" })],
      { hoje: HOJE, janelaDias: 90 },
    );

    expect(estatistica).toBeNull();
  });
});

describe("calcularEstatisticaDePreco — normalização por unidade", () => {
  it("normaliza para kg quando todas as observações têm massa", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ valorUnitario: 20, volume: { valor: 5, unidade: "kg" } }),
        observacao({ valorUnitario: 4.5, volume: { valor: 1, unidade: "kg" } }),
        observacao({ valorUnitario: 38, volume: { valor: 10, unidade: "kg" } }),
      ],
      { hoje: HOJE, normalizarUnidade: true },
    );

    expect(estatistica).toMatchObject({
      mediana: 4,
      unidadeNormalizada: "kg",
    });
    expect(estatistica?.faixa).toEqual({ min: 3.8, max: 4.5 });
  });

  it("não normaliza quando uma observação não tem volume", () => {
    const estatistica = calcularEstatisticaDePreco(
      [
        observacao({ valorUnitario: 5, volume: { valor: 1, unidade: "kg" } }),
        observacao({ valorUnitario: 5 }),
      ],
      { hoje: HOJE, normalizarUnidade: true, minObservacoes: 1 },
    );

    expect(estatistica).toMatchObject({ mediana: 5, contagem: 2 });
    expect(estatistica?.unidadeNormalizada).toBeUndefined();
  });
});

describe("agruparObservacoesPorProduto", () => {
  it("separa as observações por chave de produto", () => {
    const grupos = agruparObservacoesPorProduto([
      observacao({ produtoChave: "a" }),
      observacao({ produtoChave: "b" }),
      observacao({ produtoChave: "a" }),
    ]);

    expect(grupos.get("a")).toHaveLength(2);
    expect(grupos.get("b")).toHaveLength(1);
  });
});
