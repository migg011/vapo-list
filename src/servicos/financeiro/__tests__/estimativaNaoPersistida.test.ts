import { describe, expect, it } from "vitest";
import { CAMPOS_DE_ESTIMATIVA } from "@/constantes/financeiro";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import { montarEstimativaDaLista } from "@/servicos/analises/estimativaDaLista";
import type { EstatisticaDePreco } from "@/servicos/analises/estatisticaDePreco";
import type { Item, PayloadDeEscrita } from "@/tipos";
import {
  campoDeEstimativaNoPayload,
  removerCamposDeEstimativa,
} from "../guardaSemantica";

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: "1",
    name: "Arroz",
    categoryId: "mercearia",
    qty: 2,
    status: "pending",
    createdAt: 1,
    ...overrides,
  };
}

function estatisticasDeArroz(mediana = 10): ReadonlyMap<string, EstatisticaDePreco> {
  return new Map([
    [
      gerarFingerprintComoTexto("Arroz"),
      {
        mediana,
        faixa: { min: mediana, max: mediana },
        contagem: 3,
        dataMaisRecente: "2026-06-10",
        escopoUsado: "todasLojas",
      },
    ],
  ]);
}

describe("estimativa como estado derivado (US-23)", () => {
  it("remove todos os campos de estimativa de um payload hostil", () => {
    const payload: PayloadDeEscrita = {
      name: "arroz",
      qty: 2,
      price: 10,
      precoEstimado: 9.5,
      totalEstimado: 19,
      degradacao: "mediana",
      escopoUsado: "todasLojas",
      contagemEstimativa: 4,
      dataMaisRecenteEstimativa: "2026-06-10",
      rotuloHonestidade: "Mediana de 4 compras",
    };

    expect(removerCamposDeEstimativa(payload)).toEqual({
      name: "arroz",
      qty: 2,
      price: 10,
    });
  });

  it("preserva os campos financeiros do usuário ao limpar a estimativa", () => {
    const limpo = removerCamposDeEstimativa({
      qty: 3,
      price: 7.5,
      totalPrice: 22.5,
      totalEstimado: 30,
    });

    expect(limpo).toEqual({ qty: 3, price: 7.5, totalPrice: 22.5 });
  });

  it("reconhece o primeiro campo de estimativa do payload", () => {
    expect(campoDeEstimativaNoPayload({ name: "arroz", precoEstimado: 9 })).toBe(
      "precoEstimado",
    );
    expect(campoDeEstimativaNoPayload({ name: "arroz", qty: 1 })).toBeNull();
  });

  it("cobre todos os nomes declarados em CAMPOS_DE_ESTIMATIVA", () => {
    const payload: PayloadDeEscrita = { name: "arroz", qty: 1, price: 5 };
    for (const campo of CAMPOS_DE_ESTIMATIVA) {
      payload[campo] = "sobra";
    }

    expect(removerCamposDeEstimativa(payload)).toEqual({
      name: "arroz",
      qty: 1,
      price: 5,
    });
  });

  it("calcular a estimativa não acrescenta campos nem altera o item", () => {
    const arroz = item({ price: 7, totalPrice: 14 });
    const antes = structuredClone(arroz);

    montarEstimativaDaLista({
      itens: [arroz],
      apelidos: {},
      estatisticas: estatisticasDeArroz(10),
    });

    expect(arroz).toEqual(antes);
    expect(Object.keys(arroz)).toEqual(Object.keys(antes));
  });

  it("o preço salvo é o editado pelo usuário, nunca a estimativa", () => {
    const arroz = item();
    montarEstimativaDaLista({
      itens: [arroz],
      apelidos: {},
      estatisticas: estatisticasDeArroz(10),
    });

    const editado: Item = { ...arroz, price: 15, totalPrice: 30 };
    const estimativa = montarEstimativaDaLista({
      itens: [editado],
      apelidos: {},
      estatisticas: estatisticasDeArroz(10),
    });

    expect(estimativa.totalEstimado).toBe(20);
    expect(editado.price).toBe(15);
    expect(editado.totalPrice).toBe(30);
  });
});
