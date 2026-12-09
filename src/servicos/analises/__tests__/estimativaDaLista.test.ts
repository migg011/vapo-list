import { describe, expect, it } from "vitest";
import type { Item } from "@/tipos";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import type { EstatisticaDePreco } from "../estatisticaDePreco";
import {
  calcularProjetadoComEstimativa,
  candidatosDeProdutoChave,
  degradacaoPorContagem,
  montarEstimativaDaLista,
  resolverProdutoChave,
  selecionarAplicacoesDeEstimativa,
} from "../estimativaDaLista";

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

function estatistica(mediana: number, contagem = 3): EstatisticaDePreco {
  return {
    mediana,
    faixa: { min: mediana, max: mediana },
    contagem,
    dataMaisRecente: "2026-06-10",
    escopoUsado: "todasLojas",
  };
}

describe("degradacaoPorContagem", () => {
  it("classifica 0, 1 e 2+ observações", () => {
    expect(degradacaoPorContagem(0)).toBe("nenhuma");
    expect(degradacaoPorContagem(1)).toBe("ultimaVez");
    expect(degradacaoPorContagem(2)).toBe("mediana");
    expect(degradacaoPorContagem(9)).toBe("mediana");
  });
});

describe("resolverProdutoChave", () => {
  it("usa o fingerprint do próprio nome sem apelido", () => {
    expect(resolverProdutoChave("Arroz", {})).toBe(
      gerarFingerprintComoTexto("Arroz"),
    );
  });

  it("usa o rótulo fiscal quando a casa aprendeu o apelido", () => {
    const fingerprintPlanejado = gerarFingerprintComoTexto("Arroz");
    const apelidos: MapaDeApelidos = {
      "arroz-tipo-1": {
        chaveFiscal: "arroz-tipo-1",
        rotuloFiscal: "ARROZ TIPO 1 5KG",
        nomePlanejado: "Arroz",
        fingerprintPlanejado,
        confirmadoEm: 1,
        origem: "manual",
      },
    };

    expect(resolverProdutoChave("Arroz", apelidos)).toBe(
      gerarFingerprintComoTexto("ARROZ TIPO 1 5KG"),
    );
    expect(resolverProdutoChave("Feijão", apelidos)).toBe(
      gerarFingerprintComoTexto("Feijão"),
    );
  });
});

describe("montarEstimativaDaLista", () => {  it("soma qty × mediana só dos itens com base", () => {
    const arroz = item("1", "Arroz", { qty: 2 });
    const feijao = item("2", "Feijão", { qty: 1 });
    const cafe = item("3", "Café");
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10)],
      [gerarFingerprintComoTexto("Feijão"), estatistica(20)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [arroz, feijao, cafe],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.totalEstimado).toBe(40);
    expect(estimativa.itensComEstimativa).toBe(2);
    expect(estimativa.itensSemEstimativa).toBe(1);
    expect(estimativa.itens.map((estimado) => estimado.itemId)).toEqual(["1", "2"]);
  });

  it("ignora itens comprados e pausados na conta", () => {
    const pendente = item("1", "Arroz", { qty: 1 });
    const comprado = item("2", "Arroz", { status: "bought", qty: 5 });
    const pausado = item("3", "Arroz", { status: "skip", qty: 5 });
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [pendente, comprado, pausado],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.totalEstimado).toBe(10);
    expect(estimativa.itensComEstimativa).toBe(1);
    expect(estimativa.itensSemEstimativa).toBe(0);
  });

  it("não assume preço zero para item sem base", () => {
    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Café")],
      apelidos: {},
      estatisticas: new Map(),
    });

    expect(estimativa.totalEstimado).toBe(0);
    expect(estimativa.itensComEstimativa).toBe(0);
    expect(estimativa.itensSemEstimativa).toBe(1);
    expect(estimativa.degradacao).toBe("nenhuma");
    expect(estimativa.itens).toEqual([]);
  });

  it("marca 'ultimaVez' quando o único item tem uma observação", () => {
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10, 1)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Arroz")],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.degradacao).toBe("ultimaVez");
  });

  it("marca 'mediana' com 2+ itens estimados", () => {
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10, 1)],
      [gerarFingerprintComoTexto("Feijão"), estatistica(20, 1)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Arroz"), item("2", "Feijão")],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.degradacao).toBe("mediana");
  });

  it("carrega a degradação por item pela contagem", () => {
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10, 1)],
      [gerarFingerprintComoTexto("Feijão"), estatistica(20, 4)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Arroz"), item("2", "Feijão")],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.itens.map((estimado) => estimado.degradacao)).toEqual([
      "ultimaVez",
      "mediana",
    ]);
  });

  it("arredonda o total em 2 casas", () => {
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(3.33, 3)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Arroz", { qty: 3 })],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.totalEstimado).toBe(9.99);
  });

  it("usa o apelido aprendido para achar a base de preço", () => {
    const fingerprintPlanejado = gerarFingerprintComoTexto("Arroz");
    const apelidos: MapaDeApelidos = {
      "arroz-tipo-1": {
        chaveFiscal: "arroz-tipo-1",
        rotuloFiscal: "ARROZ TIPO 1 5KG",
        nomePlanejado: "Arroz",
        fingerprintPlanejado,
        confirmadoEm: 1,
        origem: "manual",
      },
    };
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("ARROZ TIPO 1 5KG"), estatistica(25)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Arroz")],
      apelidos,
      estatisticas,
    });

    expect(estimativa.totalEstimado).toBe(25);
    expect(estimativa.itens[0].produtoChave).toBe(
      gerarFingerprintComoTexto("ARROZ TIPO 1 5KG"),
    );
  });

  it("não altera os campos financeiros do item", () => {
    const arroz = item("1", "Arroz", { qty: 2, price: 7, totalPrice: 14 });
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10)],
    ]);

    montarEstimativaDaLista({ itens: [arroz], apelidos: {}, estatisticas });

    expect(arroz.price).toBe(7);
    expect(arroz.totalPrice).toBe(14);
    expect(arroz.price).not.toBe(10);
  });

  it("estima o item escrito com outro nome pela chave tolerante", () => {
    const estatisticas = new Map<string, EstatisticaDePreco>([
      ["tipo:arroz", estatistica(21)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Arroz")],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.totalEstimado).toBe(21);
    expect(estimativa.itens[0].produtoChave).toBe("tipo:arroz");
  });

  it("a chave exata vence a tolerante", () => {
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10)],
      ["tipo:arroz", estatistica(99)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Arroz")],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.totalEstimado).toBe(10);
    expect(estimativa.itens[0].produtoChave).toBe(gerarFingerprintComoTexto("Arroz"));
  });

  it("não usa a base tolerante de outra família de produto", () => {
    const estatisticas = new Map<string, EstatisticaDePreco>([
      ["tipo:leite condensado", estatistica(6)],
    ]);

    const estimativa = montarEstimativaDaLista({
      itens: [item("1", "Leite")],
      apelidos: {},
      estatisticas,
    });

    expect(estimativa.itensComEstimativa).toBe(0);
    expect(estimativa.itensSemEstimativa).toBe(1);
  });
});

describe("candidatosDeProdutoChave", () => {
  it("tenta o apelido, depois o exato e por fim as chaves tolerantes", () => {
    const fingerprintPlanejado = gerarFingerprintComoTexto("Arroz");
    const apelidos: MapaDeApelidos = {
      "arroz-tipo-1": {
        chaveFiscal: "arroz-tipo-1",
        rotuloFiscal: "ARROZ TIPO 1 5KG",
        nomePlanejado: "Arroz",
        fingerprintPlanejado,
        confirmadoEm: 1,
        origem: "manual",
      },
    };

    const candidatos = candidatosDeProdutoChave("Arroz", apelidos);

    expect(candidatos[0]).toBe(gerarFingerprintComoTexto("ARROZ TIPO 1 5KG"));
    expect(candidatos).toContain(fingerprintPlanejado);
    expect(candidatos).toContain("tipo:arroz");
  });
});

describe("calcularProjetadoComEstimativa", () => {
  function montar(itens: Item[], estatisticas: Map<string, EstatisticaDePreco>) {
    const estimativa = montarEstimativaDaLista({ itens, apelidos: {}, estatisticas });
    return calcularProjetadoComEstimativa({ itens, estimativa });
  }

  it("soma o preço real e a estimativa dos itens pendentes sem preço", () => {
    const arroz = item("1", "Arroz", { qty: 2, price: 7, totalPrice: 14 });
    const feijao = item("2", "Feijão", { qty: 1 });
    const cafe = item("3", "Café");
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10)],
      [gerarFingerprintComoTexto("Feijão"), estatistica(20)],
    ]);

    const projetado = montar([arroz, feijao, cafe], estatisticas);

    expect(projetado).toEqual({
      projetadoReal: 14,
      projetadoEstimado: 20,
      projetadoTotal: 34,
      itensEstimados: 1,
    });
  });

  it("o preço digitado vence a estimativa do mesmo item", () => {
    const arroz = item("1", "Arroz", { qty: 2, price: 7, totalPrice: 14 });
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(99)],
    ]);

    const projetado = montar([arroz], estatisticas);

    expect(projetado.projetadoReal).toBe(14);
    expect(projetado.projetadoEstimado).toBe(0);
    expect(projetado.projetadoTotal).toBe(14);
  });

  it("não estima item pausado nem item já comprado sem preço", () => {
    const pausado = item("1", "Arroz", { status: "skip" });
    const comprado = item("2", "Feijão", { status: "bought" });
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10)],
      [gerarFingerprintComoTexto("Feijão"), estatistica(20)],
    ]);

    const projetado = montar([pausado, comprado], estatisticas);

    expect(projetado).toEqual({
      projetadoReal: 0,
      projetadoEstimado: 0,
      projetadoTotal: 0,
      itensEstimados: 0,
    });
  });

  it("trata preço zero como item ainda sem preço", () => {
    const arroz = item("1", "Arroz", { qty: 3, price: 0, totalPrice: 0 });
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(2.5)],
    ]);

    const projetado = montar([arroz], estatisticas);

    expect(projetado.projetadoReal).toBe(0);
    expect(projetado.projetadoEstimado).toBe(7.5);
    expect(projetado.projetadoTotal).toBe(7.5);
  });

  it("total vindo de compra conta como preço real e não recebe estimativa", () => {
    const arroz = item("1", "Arroz", { qty: 1, totalPrice: 9 });
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(99)],
    ]);

    const projetado = montar([arroz], estatisticas);

    expect(projetado).toEqual({
      projetadoReal: 9,
      projetadoEstimado: 0,
      projetadoTotal: 9,
      itensEstimados: 0,
    });
  });

  it("sem base de preço, o projetado é só o valor real", () => {
    const arroz = item("1", "Arroz", { qty: 2, price: 5, totalPrice: 10 });

    const projetado = calcularProjetadoComEstimativa({ itens: [arroz] });

    expect(projetado).toEqual({
      projetadoReal: 10,
      projetadoEstimado: 0,
      projetadoTotal: 10,
      itensEstimados: 0,
    });
  });

  it("não altera os preços do item", () => {
    const arroz = item("1", "Arroz", { qty: 2, price: 7, totalPrice: 14 });
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(10)],
    ]);

    montar([arroz], estatisticas);

    expect(arroz.price).toBe(7);
    expect(arroz.totalPrice).toBe(14);
  });
});

describe("selecionarAplicacoesDeEstimativa", () => {
  it("só aplica nos pendentes sem preço real e nunca sobrescreve o digitado", () => {
    const semPreco = item("1", "Arroz");
    const comPreco = item("2", "Feijão", { price: 8, totalPrice: 8 });
    const comprado = item("3", "Café", { status: "bought" });
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), estatistica(22.9)],
      [gerarFingerprintComoTexto("Feijão"), estatistica(9.5)],
      [gerarFingerprintComoTexto("Café"), estatistica(15)],
    ]);
    const estimativa = montarEstimativaDaLista({ itens: [semPreco, comPreco, comprado], apelidos: {}, estatisticas });

    expect(selecionarAplicacoesDeEstimativa({ itens: [semPreco, comPreco, comprado], estimativa }))
      .toEqual([{ itemId: "1", precoUnitario: 22.9 }]);
  });

  it("propaga a loja da compra mais recente para o rótulo", () => {
    const arroz = item("1", "Arroz");
    const comLoja: EstatisticaDePreco = { ...estatistica(22.9), nomeDaLojaMaisRecente: "Atacadão Centro" };
    const estatisticas = new Map<string, EstatisticaDePreco>([
      [gerarFingerprintComoTexto("Arroz"), comLoja],
    ]);

    const estimativa = montarEstimativaDaLista({ itens: [arroz], apelidos: {}, estatisticas });

    expect(estimativa.itens[0]?.nomeDaLoja).toBe("Atacadão Centro");
  });

  it("sem estimativa, nada é aplicável", () => {
    expect(selecionarAplicacoesDeEstimativa({ itens: [item("1", "Arroz")] })).toEqual([]);
  });
});

