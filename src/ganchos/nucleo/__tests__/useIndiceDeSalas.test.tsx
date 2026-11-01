import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useIndiceDeSalas } from "../useIndiceDeSalas";
import {
  CHAVE_DO_INDICE_LOCAL,
  gravarIndiceLocal,
} from "@/servicos/salas/cacheLocalDeSalas";
import { ErroDeValidacao } from "@/servicos/erros/erros";
import type { SalaDoIndice } from "@/servicos/salas/indiceDeSalas";

/* ────────────────────────── Mocks ────────────────────────── */

const mockCarregar = vi.hoisted(() => vi.fn());
const mockGravar = vi.hoisted(() =>
  vi.fn(async () => ({ kind: "direct" as const })),
);
const mockEsquecer = vi.hoisted(() =>
  vi.fn(async () => ({ kind: "direct" as const })),
);
const mockVerificarAcesso = vi.hoisted(() => vi.fn());
const mockDegradar = vi.hoisted(() => vi.fn());

vi.mock("@/servicos/salas/perfilDeSalas", () => ({
  carregarSalasDoPerfil: mockCarregar,
  gravarSalaNoPerfil: mockGravar,
  esquecerSalaNoPerfil: mockEsquecer,
}));

vi.mock("@/servicos/salas/acessoASala", () => ({
  verificarAcessoASala: mockVerificarAcesso,
}));

vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: mockDegradar,
}));

/* ────────────────────────── Helpers ──────────────────────── */

function sala(
  idDaSala: string,
  overrides: Partial<SalaDoIndice> = {},
): SalaDoIndice {
  return {
    idDaSala,
    rotulo: idDaSala,
    papel: "participante",
    criadaEm: 100,
    atualizadaEm: 100,
    ...overrides,
  };
}

function semearIndiceLocal(salas: SalaDoIndice[]): void {
  gravarIndiceLocal(salas);
}

async function aguardarCarregamento(result: {
  current: { estaCarregando: boolean };
}): Promise<void> {
  await waitFor(() => expect(result.current.estaCarregando).toBe(false));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockCarregar.mockResolvedValue([]);
  mockVerificarAcesso.mockResolvedValue({ situacao: "indeterminado" });
  mockGravar.mockResolvedValue({ kind: "direct" });
  mockEsquecer.mockResolvedValue({ kind: "direct" });
});

/* ────────────────────────── Tests ────────────────────────── */

describe("useIndiceDeSalas — boot", () => {
  it("começa pelo cache local, antes de qualquer rede", () => {
    semearIndiceLocal([sala("AAAA-AAAA", { rotulo: "mercado", papel: "dono" })]);

    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: null, idDaSalaAtiva: null }),
    );

    expect(result.current.salas).toEqual([
      sala("AAAA-AAAA", { rotulo: "mercado", papel: "dono" }),
    ]);
    expect(mockCarregar).not.toHaveBeenCalled();
  });

  it("mescla o índice remoto por versão (LWW), mantendo o local no empate", async () => {
    semearIndiceLocal([
      sala("AAAA-AAAA", { rotulo: "antigo", atualizadaEm: 100 }),
      sala("CCCC-CCCC", { rotulo: "só local", atualizadaEm: 500 }),
    ]);
    mockCarregar.mockResolvedValueOnce([
      sala("AAAA-AAAA", { rotulo: "novo", atualizadaEm: 200 }),
      sala("BBBB-BBBB", { rotulo: "só remoto", atualizadaEm: 300 }),
      sala("CCCC-CCCC", { rotulo: "remoto empatado", atualizadaEm: 500 }),
    ]);

    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: null }),
    );

    await aguardarCarregamento(result);

    expect(mockCarregar).toHaveBeenCalledWith("u1");
    expect(result.current.salas).toEqual([
      sala("AAAA-AAAA", { rotulo: "novo", atualizadaEm: 200 }),
      sala("CCCC-CCCC", { rotulo: "só local", atualizadaEm: 500 }),
      sala("BBBB-BBBB", { rotulo: "só remoto", atualizadaEm: 300 }),
    ]);
  });

  it("falha remota mantém o cache local e registra a degradação", async () => {
    const causa = new Error("sem permissão");
    semearIndiceLocal([sala("AAAA-AAAA", { rotulo: "mercado", papel: "dono" })]);
    mockCarregar.mockRejectedValueOnce(causa);

    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: null }),
    );

    await aguardarCarregamento(result);

    expect(result.current.salas).toEqual([
      sala("AAAA-AAAA", { rotulo: "mercado", papel: "dono" }),
    ]);
    expect(mockDegradar).toHaveBeenCalledWith(
      expect.objectContaining({
        modulo: "IndiceDeSalas",
        causa,
        chave: "indice-remoto:u1",
      }),
    );
  });
});

describe("useIndiceDeSalas — sala ativa", () => {
  it("registra a sala ativa na hora e corrige o papel após verificar o acesso", async () => {
    mockVerificarAcesso.mockResolvedValueOnce({
      situacao: "acesso-confirmado",
      papel: "dono",
    });

    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: "AAAA-AAAA" }),
    );

    await waitFor(() =>
      expect(result.current.salas).toEqual([
        expect.objectContaining({ idDaSala: "AAAA-AAAA", papel: "dono" }),
      ]),
    );

    expect(mockVerificarAcesso).toHaveBeenCalledWith("AAAA-AAAA", "u1");
    expect(mockGravar).toHaveBeenCalledWith({
      usuarioId: "u1",
      sala: expect.objectContaining({
        idDaSala: "AAAA-AAAA",
        papel: "dono",
      }),
    });
  });

  it("sala sem permissão sai do índice e some do perfil", async () => {
    semearIndiceLocal([
      sala("AAAA-AAAA", { rotulo: "mercado", papel: "dono" }),
      sala("BBBB-BBBB", { rotulo: "contas", papel: "dono" }),
    ]);
    mockVerificarAcesso.mockResolvedValueOnce({ situacao: "sem-permissao" });

    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: "AAAA-AAAA" }),
    );

    await waitFor(() =>
      expect(result.current.salas.map((entrada) => entrada.idDaSala)).toEqual([
        "BBBB-BBBB",
      ]),
    );

    expect(mockEsquecer).toHaveBeenCalledWith({
      usuarioId: "u1",
      idDaSala: "AAAA-AAAA",
    });
    // As demais salas do dono não são tocadas: o compartilhamento seletivo
    // não pode vazar nem perder o índice das outras.
    expect(mockEsquecer).toHaveBeenCalledTimes(1);
  });

  it("sala inexistente também sai do índice", async () => {
    mockVerificarAcesso.mockResolvedValueOnce({ situacao: "sala-inexistente" });

    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: "AAAA-AAAA" }),
    );

    await waitFor(() => expect(result.current.salas).toEqual([]));
    expect(mockEsquecer).toHaveBeenCalledWith({
      usuarioId: "u1",
      idDaSala: "AAAA-AAAA",
    });
  });

  it("verificação indeterminada (offline) mantém a entrada otimista", async () => {
    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: "AAAA-AAAA" }),
    );

    await aguardarCarregamento(result);

    expect(result.current.salas).toEqual([
      expect.objectContaining({ idDaSala: "AAAA-AAAA" }),
    ]);
    expect(mockEsquecer).not.toHaveBeenCalled();
  });

  it("sem sessão, a sala ativa entra no índice mas não vai para o perfil", async () => {
    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: null, idDaSalaAtiva: "AAAA-AAAA" }),
    );

    expect(result.current.salas).toEqual([
      expect.objectContaining({ idDaSala: "AAAA-AAAA" }),
    ]);
    expect(mockVerificarAcesso).not.toHaveBeenCalled();
    expect(mockGravar).not.toHaveBeenCalled();
  });
});

describe("useIndiceDeSalas — operações do usuário", () => {
  it("registra uma sala nova com rótulo e papel escolhidos", async () => {
    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: null }),
    );
    await aguardarCarregamento(result);

    act(() => {
      result.current.registrar({
        idDaSala: "abcd-efgh",
        rotulo: "  contas   da casa ",
        papel: "dono",
      });
    });

    expect(result.current.salas).toEqual([
      expect.objectContaining({
        idDaSala: "ABCD-EFGH",
        rotulo: "contas da casa",
        papel: "dono",
      }),
    ]);
    expect(mockGravar).toHaveBeenCalledWith({
      usuarioId: "u1",
      sala: expect.objectContaining({ idDaSala: "ABCD-EFGH", rotulo: "contas da casa" }),
    });
  });

  it("ignora código fora do contrato sem tocar no índice", async () => {
    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: null }),
    );
    await aguardarCarregamento(result);

    act(() => {
      result.current.registrar({ idDaSala: "AB", papel: "dono" });
    });

    expect(result.current.salas).toEqual([]);
    expect(mockGravar).not.toHaveBeenCalled();
  });

  it("renomear atualiza a lista local e persiste no perfil", async () => {
    semearIndiceLocal([sala("AAAA-AAAA", { rotulo: "mercado", papel: "dono" })]);
    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: null }),
    );
    await aguardarCarregamento(result);

    act(() => {
      result.current.renomear("AAAA-AAAA", "mercado da semana");
    });

    expect(result.current.salas).toEqual([
      expect.objectContaining({ idDaSala: "AAAA-AAAA", rotulo: "mercado da semana" }),
    ]);
    expect(mockGravar).toHaveBeenCalledWith({
      usuarioId: "u1",
      sala: expect.objectContaining({ rotulo: "mercado da semana" }),
    });
  });

  it("renomear sala ausente é falha de domínio (exceção, não silêncio)", async () => {
    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: null }),
    );
    await aguardarCarregamento(result);

    expect(() => {
      act(() => {
        result.current.renomear("ZZZZ-ZZZZ", "qualquer");
      });
    }).toThrow(ErroDeValidacao);
  });

  it("esquecer remove do índice local e do perfil", async () => {
    semearIndiceLocal([
      sala("AAAA-AAAA", { rotulo: "mercado", papel: "dono" }),
      sala("BBBB-BBBB", { rotulo: "contas", papel: "dono" }),
    ]);
    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: null }),
    );
    await aguardarCarregamento(result);

    act(() => {
      result.current.esquecer("AAAA-AAAA");
    });

    expect(result.current.salas.map((entrada) => entrada.idDaSala)).toEqual([
      "BBBB-BBBB",
    ]);
    expect(mockEsquecer).toHaveBeenCalledWith({
      usuarioId: "u1",
      idDaSala: "AAAA-AAAA",
    });
    expect(
      JSON.parse(localStorage.getItem(CHAVE_DO_INDICE_LOCAL) ?? "[]"),
    ).toHaveLength(1);
  });

  it("salasDoDono filtra só as salas que o usuário possui", async () => {
    semearIndiceLocal([
      sala("AAAA-AAAA", { rotulo: "mercado", papel: "dono" }),
      sala("BBBB-BBBB", { rotulo: "contas", papel: "participante" }),
    ]);

    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: "u1", idDaSalaAtiva: null }),
    );
    await aguardarCarregamento(result);

    expect(result.current.salasDoDono.map((entrada) => entrada.idDaSala)).toEqual([
      "AAAA-AAAA",
    ]);
  });

  it("sem sessão, registrar/renomear/esquecer só mexem no cache local", () => {
    const { result } = renderHook(() =>
      useIndiceDeSalas({ usuarioId: null, idDaSalaAtiva: null }),
    );

    act(() => {
      result.current.registrar({ idDaSala: "AAAA-AAAA", papel: "dono" });
      result.current.renomear("AAAA-AAAA", "mercado");
      result.current.esquecer("AAAA-AAAA");
    });

    expect(result.current.salas).toEqual([]);
    expect(mockGravar).not.toHaveBeenCalled();
    expect(mockEsquecer).not.toHaveBeenCalled();
  });
});
