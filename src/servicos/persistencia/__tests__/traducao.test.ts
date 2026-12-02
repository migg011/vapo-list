/**
 * A tradução do schema persistido: o app escreve o nome novo e lê os dois
 * durante a janela de migração.
 */

import { describe, it, expect } from "vitest";
import {
  CAMPOS_DO_ITEM,
  CAMPOS_DA_SALA,
  CAMPOS_DA_SALA_DO_USUARIO,
  COLECAO_DE_ITENS,
} from "../esquema";
import {
  documentoDoDominio,
  documentoParaODominio,
  dominioDoDocumento,
  mapaDoCaminho,
  payloadParaODocumento,
  origemDoDocumento,
  statusDoDocumento,
  statusParaODocumento,
} from "../traducao";

it("traduz o planejamento de cada nota e recupera os itens no schema novo e no antigo", () => {
  const caminho = "salas/SALA/historico/2026-11";
  const itens = [{ id: "p1", name: "Arroz", categoryId: "mercearia", qty: 2, status: "pending", price: 5 }];
  const fiscais = [{ id: "f1", name: "ARROZ TIPO 1", categoryId: "mercearia", qty: 1, status: "bought", price: 20, totalPrice: 20 }];
  const dominio = { notasFiscais: [{ chaveDeAcesso: "chave", total: 10, itens: fiscais, listaUtilizada: itens }] };
  const documento = payloadParaODocumento(caminho, dominio);
  expect(documento).toMatchObject({
    notasFiscais: [{
      itens: [{ nome: "ARROZ TIPO 1", quantidade: 1, status: "comprado", preco: 20, precoTotal: 20 }],
      listaUtilizada: [{ nome: "Arroz", quantidade: 2, status: "pendente", preco: 5 }],
    }],
  });
  expect(documentoParaODominio(caminho, documento)).toEqual(dominio);
  expect(documentoParaODominio(caminho, dominio)).toEqual(dominio);
  expect(itens[0]).toMatchObject({ name: "Arroz", status: "pending", qty: 2 });
});

describe("traducao do schema persistido", () => {
  it("escreve o nome novo do campo", () => {
    const documento = documentoDoDominio({ name: "Leite", qty: 2 }, CAMPOS_DO_ITEM);

    expect(documento).toEqual({ nome: "Leite", quantidade: 2 });
  });

  it("lê o nome novo", () => {
    const dominio = dominioDoDocumento({ nome: "Leite", quantidade: 2 }, CAMPOS_DO_ITEM);

    expect(dominio).toEqual({ name: "Leite", qty: 2 });
  });

  it("lê o nome antigo enquanto a janela estiver aberta", () => {
    const dominio = dominioDoDocumento({ name: "Leite", qty: 2 }, CAMPOS_DO_ITEM);

    expect(dominio).toEqual({ name: "Leite", qty: 2 });
  });

  it("o nome novo tem prioridade sobre o antigo", () => {
    const dominio = dominioDoDocumento({ nome: "Novo", name: "Antigo" }, CAMPOS_DO_ITEM);

    expect(dominio.name).toBe("Novo");
  });

  it("um campo presente com valor nulo continua nulo", () => {
    const dominio = dominioDoDocumento({ preco: null }, CAMPOS_DO_ITEM);

    expect(dominio.price).toBeNull();
  });

  it("traduz o status do item para o valor persistido", () => {
    expect(statusParaODocumento("pending")).toBe("pendente");
    expect(statusParaODocumento("bought")).toBe("comprado");
    expect(statusParaODocumento("skip")).toBe("ignorado");
  });

  it("lê o status novo e o antigo", () => {
    expect(statusDoDocumento("pendente")).toBe("pending");
    expect(statusDoDocumento("pending")).toBe("pending");
  });

  it("traduz a origem semântica", () => {
    expect(origemDoDocumento("heuristica")).toBe("heuristic");
    expect(origemDoDocumento("heuristic")).toBe("heuristic");
  });

  it("traduz o payload inteiro pelo caminho do documento", () => {
    const documento = payloadParaODocumento(`salas/abc/itens/xyz`, {
      name: "Leite",
      qty: 2,
      status: "pending",
    });

    expect(documento).toEqual({ nome: "Leite", quantidade: 2, status: "pendente" });
  });

  it("o status da sala tem o seu próprio conjunto de valores", () => {
    const documento = payloadParaODocumento("salas/abc", { status: "active" });

    expect(documento.status).toBe("ativa");
  });

  it("deduz o mapa pelo caminho", () => {
    expect(mapaDoCaminho(`salas/abc/itens/xyz`)).toBe(CAMPOS_DO_ITEM);
    expect(mapaDoCaminho(`salas/abc/${COLECAO_DE_ITENS.antigo}/xyz`)).toBe(CAMPOS_DO_ITEM);
    expect(mapaDoCaminho("salas/abc")).toBe(CAMPOS_DA_SALA);
    expect(mapaDoCaminho("outro/xyz")).toBeNull();
  });

  it("deduz o mapa da sala no perfil privado (só o documento, não a coleção)", () => {
    expect(mapaDoCaminho("perfis/u1/salas/ABCD-EFGH")).toBe(CAMPOS_DA_SALA_DO_USUARIO);
    expect(mapaDoCaminho("perfis/u1/salas")).toBeNull();
    expect(mapaDoCaminho("perfis/u1/outra/ABCD-EFGH")).toBeNull();
  });

  it("a ida e a volta da sala no perfil preserva rótulo e papel", () => {
    const caminho = "perfis/u1/salas/ABCD-EFGH";
    const dominio = {
      rotulo: "contas da casa",
      papel: "dono",
      criadaEm: 10,
      atualizadaEm: 20,
    };

    expect(documentoParaODominio(caminho, payloadParaODocumento(caminho, dominio))).toEqual(
      dominio,
    );
  });

  it("lê um documento no schema novo ou no antigo", () => {
    const caminho = "salas/abc/itens/xyz";

    expect(documentoParaODominio(caminho, { nome: "Leite", status: "pendente" })).toMatchObject({
      name: "Leite",
      status: "pending",
    });
    expect(documentoParaODominio(caminho, { name: "Leite", status: "pending" })).toMatchObject({
      name: "Leite",
      status: "pending",
    });
  });

  it("traduz os itens congelados do historico", () => {
    const caminho = "salas/abc/historico/2026-04";
    const dominio = {
      monthName: "abril de 2026",
      items: [{ id: "i1", name: "Leite", qty: 2, status: "bought", totalPrice: 11 }],
      listaUtilizada: [{ id: "i2", name: "Arroz", qty: 1, status: "pending" }],
      categoryTotals: { laticinios: { name: "Laticínios", color: "#fff", spent: 11, projected: 11 } },
    };

    const documento = payloadParaODocumento(caminho, dominio);

    expect(documento).toMatchObject({
      nomeDoMes: "abril de 2026",
      itens: [{ id: "i1", nome: "Leite", quantidade: 2, status: "comprado", precoTotal: 11 }],
      listaUtilizada: [{ id: "i2", nome: "Arroz", quantidade: 1, status: "pendente" }],
      totaisPorCategoria: {
        laticinios: { nome: "Laticínios", cor: "#fff", gasto: 11, projetado: 11 },
      },
    });
    expect(documentoParaODominio(caminho, documento)).toEqual(dominio);
  });

  it("lê os itens congelados do historico nos dois esquemas", () => {
    const caminho = "salas/abc/historico/2026-04";

    const doNovo = documentoParaODominio(caminho, {
      nomeDoMes: "abril",
      itens: [{ id: "i1", nome: "Leite", quantidade: 2, status: "comprado" }],
      totaisPorCategoria: { laticinios: { nome: "Laticínios", cor: "#fff", gasto: 11 } },
    });
    expect(doNovo).toMatchObject({
      monthName: "abril",
      items: [{ id: "i1", name: "Leite", qty: 2, status: "bought" }],
      categoryTotals: { laticinios: { name: "Laticínios", color: "#fff", spent: 11 } },
    });

    const doAntigo = documentoParaODominio(caminho, {
      monthName: "abril",
      items: [{ id: "i1", name: "Leite", qty: 2, status: "bought" }],
      categoryTotals: { laticinios: { name: "Laticínios", color: "#fff", spent: 11 } },
    });
    expect(doAntigo).toMatchObject({
      monthName: "abril",
      items: [{ id: "i1", name: "Leite", qty: 2, status: "bought" }],
      categoryTotals: { laticinios: { name: "Laticínios", color: "#fff", spent: 11 } },
    });
  });

  it("traduz a chave com ponto (o caminho dentro de um mapa)", () => {
    // `customCategories.leite` e um caminho dentro do mapa: so o prefixo
    // muda de nome, o resto do caminho continua igual.
    const documento = payloadParaODocumento("salas/abc", {
      "customCategories.leite": "laticinios",
    });

    expect(documento).toEqual({ "categoriasPersonalizadas.leite": "laticinios" });
  });

  it("a ida e a volta do historico preserva o conteudo", () => {
    const caminho = "salas/abc/historico/2026-04";
    const dominio = {
      monthName: "abril de 2026",
      totalSpent: 11,
      items: [{ id: "i1", name: "Leite", qty: 2, status: "bought" }],
      categoryTotals: { laticinios: { name: "Laticínios", color: "#fff", spent: 11, projected: 11 } },
    };

    const volta = documentoParaODominio(caminho, payloadParaODocumento(caminho, dominio));

    expect(volta).toEqual(dominio);
  });
});
