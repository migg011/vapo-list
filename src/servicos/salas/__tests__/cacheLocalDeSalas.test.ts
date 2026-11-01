import { describe, it, expect, beforeEach } from "vitest";
import {
  CHAVE_DO_INDICE_LOCAL,
  gravarIndiceLocal,
  lerIndiceLocal,
  limparIndiceLocal,
} from "../cacheLocalDeSalas";
import type { SalaDoIndice } from "../indiceDeSalas";

function sala(
  idDaSala: string,
  rotulo: string,
  atualizadaEm = 1,
): SalaDoIndice {
  return {
    idDaSala,
    rotulo,
    papel: "dono",
    criadaEm: 1,
    atualizadaEm,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("cache local do índice de salas", () => {
  it("grava e lê o mesmo índice, ordenado pelo rótulo", () => {
    gravarIndiceLocal([sala("BBBB-BBBB", "mercado"), sala("AAAA-AAAA", "contas")]);

    expect(lerIndiceLocal()).toEqual([
      sala("AAAA-AAAA", "contas"),
      sala("BBBB-BBBB", "mercado"),
    ]);
  });

  it("não mexe na chave da sala ativa (`sharedListId`)", () => {
    localStorage.setItem("sharedListId", "AAAA-AAAA");

    gravarIndiceLocal([sala("BBBB-BBBB", "mercado")]);

    expect(localStorage.getItem("sharedListId")).toBe("AAAA-AAAA");
    expect(JSON.parse(localStorage.getItem(CHAVE_DO_INDICE_LOCAL) ?? "[]")).toHaveLength(1);
  });

  it("armazenamento corrompido devolve índice vazio (sem derrubar o boot)", () => {
    localStorage.setItem(CHAVE_DO_INDICE_LOCAL, "{isto não é json");

    expect(lerIndiceLocal()).toEqual([]);
  });

  it("descarta entradas inválidas e aplica o rótulo padrão quando o rótulo é ruim", () => {
    localStorage.setItem(
      CHAVE_DO_INDICE_LOCAL,
      JSON.stringify([
        { idDaSala: "AB", rotulo: "curta demais" },
        { idDaSala: "AAAA-AAAA", rotulo: "<script>", papel: "dono", criadaEm: 3, atualizadaEm: 4 },
        { idDaSala: "BBBB-BBBB", rotulo: "mercado", papel: "estranho" },
        "lixo",
        null,
      ]),
    );

    expect(lerIndiceLocal(99)).toEqual([
      {
        idDaSala: "AAAA-AAAA",
        rotulo: "AAAA-AAAA",
        papel: "dono",
        criadaEm: 3,
        atualizadaEm: 4,
      },
      {
        idDaSala: "BBBB-BBBB",
        rotulo: "mercado",
        papel: "participante",
        criadaEm: 99,
        atualizadaEm: 99,
      },
    ]);
  });

  it("limpar remove a chave do índice", () => {
    gravarIndiceLocal([sala("AAAA-AAAA", "contas")]);

    limparIndiceLocal();

    expect(localStorage.getItem(CHAVE_DO_INDICE_LOCAL)).toBeNull();
  });
});
