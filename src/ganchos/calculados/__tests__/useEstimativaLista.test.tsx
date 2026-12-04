import { beforeEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { gerarIdDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import type { RegistroDoHistorico, Item } from "@/tipos";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import { useEstimativaLista } from "../useEstimativaLista";

const CHAVE = `35${"1".repeat(42)}`;
const NOME_FISCAL = "ARROZ TIPO 1 5KG";

function registro(): RegistroDoHistorico {
  return {
    id: "2026-06",
    monthName: "junho de 2026",
    finalizedAt: 1,
    totalSpent: 0,
    totalProjected: 0,
    itemsCount: 2,
    items: [
      {
        id: gerarIdDeItemDaNfce(CHAVE, 0),
        name: NOME_FISCAL,
        categoryId: "mercearia",
        qty: 1,
        status: "bought",
        price: 20,
      },
      {
        id: gerarIdDeItemDaNfce(CHAVE, 1),
        name: NOME_FISCAL,
        categoryId: "mercearia",
        qty: 1,
        status: "bought",
        price: 22,
      },
    ],
    categoryTotals: {},
    notasFiscais: [
      {
        chaveDeAcesso: CHAVE,
        quantidadeDeItens: 2,
        total: 42,
        nomeDaLoja: "Mercado A",
        dataDeEmissao: "2026-06-10",
        cnpj: "11111111111111",
      },
    ],
  };
}

function item(id: string, name: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    name,
    categoryId: "mercearia",
    qty: 1,
    status: "pending",
    createdAt: 1,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("useEstimativaLista", () => {
  it("estima a partir do histórico já carregado", () => {
    const { result } = renderHook(() =>
      useEstimativaLista({
        itens: [item("1", NOME_FISCAL, { qty: 2 })],
        historico: [registro()],
        idDaSala: "SALA-1",
        hoje: "2026-06-30",
      }),
    );

    // mediana de 20 e 22 = 21; qty 2 → 42
    expect(result.current.totalEstimado).toBe(42);
    expect(result.current.itensComEstimativa).toBe(1);
    expect(result.current.degradacao).toBe("mediana");
  });

  it("devolve estimativa vazia sem sala", () => {
    const { result } = renderHook(() =>
      useEstimativaLista({
        itens: [item("1", NOME_FISCAL)],
        historico: [registro()],
        idDaSala: null,
      }),
    );

    expect(result.current.itensComEstimativa).toBe(0);
    expect(result.current.itensSemEstimativa).toBe(1);
    expect(result.current.totalEstimado).toBe(0);
  });

  it("devolve estimativa vazia sem histórico", () => {
    const { result } = renderHook(() =>
      useEstimativaLista({
        itens: [item("1", NOME_FISCAL)],
        historico: [],
        idDaSala: "SALA-1",
      }),
    );

    expect(result.current.itensComEstimativa).toBe(0);
  });

  it("usa o apelido aprendido para casar o planejado com o fiscal", () => {
    const apelidos: MapaDeApelidos = {
      "arroz-tipo-1": {
        chaveFiscal: "arroz-tipo-1",
        rotuloFiscal: NOME_FISCAL,
        nomePlanejado: "Arroz",
        fingerprintPlanejado: gerarFingerprintComoTexto("Arroz"),
        confirmadoEm: 1,
        origem: "manual",
      },
    };

    const { result } = renderHook(() =>
      useEstimativaLista({
        itens: [item("1", "Arroz")],
        historico: [registro()],
        apelidos,
        idDaSala: "SALA-1",
        hoje: "2026-06-30",
      }),
    );

    expect(result.current.itensComEstimativa).toBe(1);
    expect(result.current.totalEstimado).toBe(21);
  });

  it("estima o planejado escrito com outro nome mesmo sem apelido", () => {
    const { result } = renderHook(() =>
      useEstimativaLista({
        itens: [item("1", "Arroz")],
        historico: [registro()],
        idDaSala: "SALA-1",
        hoje: "2026-06-30",
      }),
    );

    // O fiscal é "ARROZ TIPO 1 5KG"; a chave tolerante `tipo:arroz` acha a
    // mediana de 20 e 22 sem a casa ter aprendido apelido.
    expect(result.current.itensComEstimativa).toBe(1);
    expect(result.current.totalEstimado).toBe(21);
  });

  it("recomputa quando a lista muda", () => {
    const { result, rerender } = renderHook(
      ({ itens }: { itens: Item[] }) =>
        useEstimativaLista({
          itens,
          historico: [registro()],
          idDaSala: "SALA-1",
          hoje: "2026-06-30",
        }),
      { initialProps: { itens: [item("1", NOME_FISCAL, { qty: 1 })] } },
    );

    expect(result.current.totalEstimado).toBe(21);

    rerender({ itens: [item("1", NOME_FISCAL, { qty: 3 })] });
    expect(result.current.totalEstimado).toBe(63);
  });
});
