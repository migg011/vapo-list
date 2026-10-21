/**
 * A tradução do schema persistido: o app escreve o nome novo e lê os dois
 * durante a janela de migração.
 */

import { describe, it, expect } from "vitest";
import {
  CAMPOS_DO_ITEM,
  CAMPOS_DA_SALA,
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
});
