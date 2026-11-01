import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  carregarSalasDoPerfil,
  esquecerSalaNoPerfil,
  gravarSalaNoPerfil,
} from "../perfilDeSalas";
import { ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";
import type { ConfiguracaoDeEscritaNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";

/* ────────────────────────── Mocks ────────────────────────── */

const mockCollection = vi.hoisted(() =>
  vi.fn((_db: unknown, ...partes: string[]) => ({ path: partes.join("/") })),
);
const mockDoc = vi.hoisted(() =>
  vi.fn((_db: unknown, ...partes: string[]) => ({ path: partes.join("/") })),
);
const mockGetDocs = vi.hoisted(() => vi.fn());
const mockSetDoc = vi.hoisted(() => vi.fn(async () => undefined));
const mockDeleteDoc = vi.hoisted(() => vi.fn(async () => undefined));
const mockEscreverNoFirestore = vi.hoisted(() =>
  vi.fn(async (_configuracao: ConfiguracaoDeEscritaNoFirestore) => ({
    kind: "direct" as const,
  })),
);

vi.mock("@/biblioteca/firebase", () => ({ db: "db-mock" }));

vi.mock("firebase/firestore", () => ({
  collection: mockCollection,
  doc: mockDoc,
  getDocs: mockGetDocs,
  setDoc: mockSetDoc,
  deleteDoc: mockDeleteDoc,
}));

vi.mock("@/servicos/foraLinha/escritaNoFirestore", () => ({
  escreverNoFirestore: mockEscreverNoFirestore,
}));

/* ────────────────────────── Helpers ──────────────────────── */

function documentoDoIndice(
  id: string,
  dados: Record<string, unknown>,
) {
  return {
    id,
    data: () => dados,
    ref: { path: `perfis/u1/salas/${id}` },
  };
}

function ultimaConfiguracao(): ConfiguracaoDeEscritaNoFirestore {
  const chamadas = mockEscreverNoFirestore.mock.calls;
  return chamadas[chamadas.length - 1][0];
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEscreverNoFirestore.mockImplementation(async () => ({ kind: "direct" }));
});

/* ────────────────────────── Tests ────────────────────────── */

describe("carregarSalasDoPerfil", () => {
  it("lê a subcoleção do usuário e devolve o índice ordenado pelo rótulo", async () => {
    mockGetDocs.mockResolvedValueOnce({
      docs: [
        documentoDoIndice("BBBB-BBBB", {
          rotulo: "mercado",
          papel: "dono",
          criadaEm: 10,
          atualizadaEm: 20,
        }),
        documentoDoIndice("AAAA-AAAA", {
          rotulo: "contas",
          papel: "participante",
          criadaEm: 5,
          atualizadaEm: 6,
        }),
      ],
    });

    const salas = await carregarSalasDoPerfil("u1");

    expect(mockCollection).toHaveBeenCalledWith("db-mock", "perfis", "u1", "salas");
    expect(salas).toEqual([
      {
        idDaSala: "AAAA-AAAA",
        rotulo: "contas",
        papel: "participante",
        criadaEm: 5,
        atualizadaEm: 6,
      },
      {
        idDaSala: "BBBB-BBBB",
        rotulo: "mercado",
        papel: "dono",
        criadaEm: 10,
        atualizadaEm: 20,
      },
    ]);
  });

  it("descarta documento com id fora do contrato em vez de derrubar a leitura", async () => {
    mockGetDocs.mockResolvedValueOnce({
      docs: [
        documentoDoIndice("AB", { rotulo: "quebrada" }),
        documentoDoIndice("AAAA-AAAA", { rotulo: "contas" }),
      ],
    });

    const salas = await carregarSalasDoPerfil("u1");

    expect(salas.map((sala) => sala.idDaSala)).toEqual(["AAAA-AAAA"]);
  });

  it("falha da consulta vira ErroDePersistencia (com a causa original)", async () => {
    const causa = Object.assign(new Error("Sem permissão"), {
      code: "permission-denied",
    });
    mockGetDocs.mockRejectedValueOnce(causa);

    await expect(carregarSalasDoPerfil("u1")).rejects.toBeInstanceOf(
      ErroDePersistencia,
    );
  });
});

describe("gravarSalaNoPerfil", () => {
  const sala = {
    idDaSala: "ABCD-EFGH",
    rotulo: "  contas   da casa ",
    papel: "dono" as const,
    criadaEm: 100,
    atualizadaEm: 200,
  };

  it("grava no caminho do perfil pelo ponto único de escrita", async () => {
    await gravarSalaNoPerfil({ usuarioId: "u1", sala });

    const configuracao = ultimaConfiguracao();
    expect(configuracao.caminho).toBe("perfis/u1/salas/ABCD-EFGH");
    expect(configuracao.operacao).toBe("setDoc");
    expect(configuracao.prioridade).toBe("low");
    expect(configuracao.chaveDeDeduplicacao).toBe("perfil:sala:u1:ABCD-EFGH");
    expect(configuracao.dados).toEqual({
      rotulo: "contas da casa",
      papel: "dono",
      criadaEm: 100,
      atualizadaEm: 200,
    });
  });

  it("a escrita direta usa o documento da sala no perfil", async () => {
    await gravarSalaNoPerfil({ usuarioId: "u1", sala });

    await ultimaConfiguracao().escritaDireta();

    expect(mockDoc).toHaveBeenCalledWith(
      "db-mock",
      "perfis",
      "u1",
      "salas",
      "ABCD-EFGH",
    );
    expect(mockSetDoc).toHaveBeenCalledWith(expect.objectContaining({ path: "perfis/u1/salas/ABCD-EFGH" }), {
      rotulo: "contas da casa",
      papel: "dono",
      criadaEm: 100,
      atualizadaEm: 200,
    });
  });

  it("rótulo inválido falha ANTES de qualquer escrita", async () => {
    await expect(
      gravarSalaNoPerfil({ usuarioId: "u1", sala: { ...sala, rotulo: "  " } }),
    ).rejects.toBeInstanceOf(ErroDeValidacao);

    expect(mockEscreverNoFirestore).not.toHaveBeenCalled();
  });
});

describe("esquecerSalaNoPerfil", () => {
  it("remove o documento do índice pelo ponto único, sem tocar na sala", async () => {
    await esquecerSalaNoPerfil({ usuarioId: "u1", idDaSala: "abcd-efgh" });

    const configuracao = ultimaConfiguracao();
    expect(configuracao.caminho).toBe("perfis/u1/salas/ABCD-EFGH");
    expect(configuracao.operacao).toBe("deleteDoc");
    expect(configuracao.prioridade).toBe("low");
    expect(configuracao.chaveDeDeduplicacao).toBe("perfil:sala:u1:ABCD-EFGH");

    await configuracao.escritaDireta();
    expect(mockDeleteDoc).toHaveBeenCalledWith({
      path: "perfis/u1/salas/ABCD-EFGH",
    });
  });
});

describe("política de enfileiramento", () => {
  it("permission-denied NÃO entra na fila (nunca seria aceito)", async () => {
    await gravarSalaNoPerfil({
      usuarioId: "u1",
      sala: {
        idDaSala: "ABCD-EFGH",
        rotulo: "mercado",
        papel: "dono",
        criadaEm: 1,
        atualizadaEm: 1,
      },
    });

    const decidir = ultimaConfiguracao().deveEnfileirarNoErro;
    expect(decidir).toBeDefined();
    expect(decidir?.({ code: "permission-denied" })).toBe(false);
  });

  it("falha de rede continua indo para a fila offline", async () => {
    await gravarSalaNoPerfil({
      usuarioId: "u1",
      sala: {
        idDaSala: "ABCD-EFGH",
        rotulo: "mercado",
        papel: "dono",
        criadaEm: 1,
        atualizadaEm: 1,
      },
    });

    const decidir = ultimaConfiguracao().deveEnfileirarNoErro;
    expect(decidir?.({ code: "unavailable" })).toBe(true);
    expect(decidir?.(new Error("offline"))).toBe(true);
  });
});
