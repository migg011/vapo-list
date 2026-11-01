import { describe, it, expect } from "vitest";
import {
  COLECAO_SALAS,
  SUBCOLECAO_ITENS,
  SUBCOLECAO_HISTORICO,
  SUBCOLECAO_PARTICIPANTES,
  COLECAO_MAPEAMENTOS_DE_PRODUTO,
  COLECAO_DICIONARIO_SEMANTICO,
  caminhoDaSala,
  caminhoDoItem,
  caminhoDaColecaoDeItens,
  caminhoDoHistorico,
  caminhoDaColecaoDeHistorico,
  caminhoDoMapeamentoDeProduto,
  caminhoDoDicionarioSemantico,
  segmentosDoItem,
  segmentosDoHistorico,
  segmentosDoParticipante,
  segmentosDaSubcolecao,
  segmentosDaColecaoDeItens,
  segmentosDaColecaoDeHistorico,
  segmentosDasSalasDoPerfil,
  segmentosDaSalaDoPerfil,
  caminhoDaSalaDoPerfil,
} from "../caminhos";
import { ErroDeValidacao } from "@/servicos/erros/erros";

describe("caminhos do adaptador de persistencia", () => {
  it("mantem os nomes persistidos atuais (mudam so na fase 14)", () => {
    expect(COLECAO_SALAS).toBe("salas");
    expect(SUBCOLECAO_ITENS).toBe("items");
    expect(SUBCOLECAO_HISTORICO).toBe("historico");
    expect(SUBCOLECAO_PARTICIPANTES).toBe("participantes");
    expect(COLECAO_MAPEAMENTOS_DE_PRODUTO).toBe("product_mappings");
    expect(COLECAO_DICIONARIO_SEMANTICO).toBe("semanticDictionary");
  });

  it("monta caminhos em string identicos aos template literals atuais", () => {
    expect(caminhoDaSala("AI3B-7C3Z")).toBe("salas/AI3B-7C3Z");
    expect(caminhoDoItem("AI3B-7C3Z", "abc123")).toBe(
      "salas/AI3B-7C3Z/items/abc123",
    );
    expect(caminhoDaColecaoDeItens("AI3B-7C3Z")).toBe("salas/AI3B-7C3Z/items");
    expect(caminhoDoHistorico("AI3B-7C3Z", "2026-10")).toBe(
      "salas/AI3B-7C3Z/historico/2026-10",
    );
    expect(caminhoDaColecaoDeHistorico("AI3B-7C3Z")).toBe(
      "salas/AI3B-7C3Z/historico",
    );
    expect(caminhoDoMapeamentoDeProduto("ARROZ BRANCO")).toBe(
      "product_mappings/ARROZ BRANCO",
    );
    expect(caminhoDoDicionarioSemantico("v1__x__arroz__x__x")).toBe(
      "semanticDictionary/v1__x__arroz__x__x",
    );
  });

  it("monta segmentos na mesma ordem dos argumentos de doc()/collection()", () => {
    expect(segmentosDoItem("s1", "i1")).toEqual(["salas", "s1", "items", "i1"]);
    expect(segmentosDoHistorico("s1", "2026-10")).toEqual([
      "salas",
      "s1",
      "historico",
      "2026-10",
    ]);
    expect(segmentosDoParticipante("s1", "u1")).toEqual([
      "salas",
      "s1",
      "participantes",
      "u1",
    ]);
    expect(segmentosDaSubcolecao("s1", "items")).toEqual([
      "salas",
      "s1",
      "items",
    ]);
    expect(segmentosDaColecaoDeItens("s1")).toEqual(["salas", "s1", "items"]);
    expect(segmentosDaColecaoDeHistorico("s1")).toEqual([
      "salas",
      "s1",
      "historico",
    ]);
  });

  it("monta o caminho do índice privado de salas", () => {
    expect(segmentosDasSalasDoPerfil("u1")).toEqual(["perfis", "u1", "salas"]);
    expect(segmentosDaSalaDoPerfil("u1", "ABCD-EFGH")).toEqual([
      "perfis",
      "u1",
      "salas",
      "ABCD-EFGH",
    ]);
    expect(caminhoDaSalaDoPerfil("u1", "ABCD-EFGH")).toBe(
      "perfis/u1/salas/ABCD-EFGH",
    );
  });

  it("reproduz null/undefined como string, igual aos template literals de antes", () => {
    expect(caminhoDaSala(null)).toBe("salas/null");
    expect(caminhoDaSala(undefined)).toBe("salas/undefined");
    expect(caminhoDoItem(null, "i1")).toBe("salas/null/items/i1");
  });

  it("lanca ErroDeValidacao em segmento vazio (caminho corrompido em silencio)", () => {
    expect(() => caminhoDaSala("")).toThrow(ErroDeValidacao);
    expect(() => caminhoDoItem("s1", "")).toThrow(ErroDeValidacao);
    expect(() => segmentosDaSubcolecao("s1", "")).toThrow(ErroDeValidacao);
    expect(() => caminhoDaSalaDoPerfil("u1", "")).toThrow(ErroDeValidacao);
    expect(() => segmentosDasSalasDoPerfil("")).toThrow(ErroDeValidacao);
  });

  it("lanca ErroDeValidacao em segmento com barra (quebraria o parse do caminho)", () => {
    expect(() => caminhoDoItem("s1/x", "i1")).toThrow(ErroDeValidacao);
    expect(() => caminhoDoMapeamentoDeProduto("chave/com/barra")).toThrow(
      ErroDeValidacao,
    );
    expect(() => caminhoDaSalaDoPerfil("u1", "ABCD/EFGH")).toThrow(
      ErroDeValidacao,
    );
  });
});
