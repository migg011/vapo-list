import { describe, it, expect, vi, beforeEach } from "vitest";
import { verificarAcessoASala } from "../acessoASala";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

/* ────────────────────────── Mocks ────────────────────────── */

const estado = vi.hoisted(() => ({ banco: "db-mock" as unknown }));

const mockGetDoc = vi.hoisted(() => vi.fn());
const mockDoc = vi.hoisted(() =>
  vi.fn((_db: unknown, ...partes: string[]) => ({ path: partes.join("/") })),
);

vi.mock("@/biblioteca/firebase", () => ({
  get db() {
    return estado.banco;
  },
}));

vi.mock("firebase/firestore", () => ({
  doc: mockDoc,
  getDoc: mockGetDoc,
}));

vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: vi.fn(),
}));

/* ────────────────────────── Helpers ──────────────────────── */

/** Documento da sala como o Firestore entrega (schema novo + antigo). */
function instantaneoDaSala(
  existe: boolean,
  dados?: Record<string, unknown>,
) {
  return {
    exists: () => existe,
    data: () => dados,
    ref: { path: "salas/ABCD-EFGH" },
  };
}

function erroComCodigo(codigo: string): Error {
  return Object.assign(new Error(codigo), { code: codigo });
}

beforeEach(() => {
  vi.clearAllMocks();
  estado.banco = "db-mock";
});

/* ────────────────────────── Tests ────────────────────────── */

describe("verificarAcessoASala", () => {
  it("reconhece o dono pelo id do dono do documento", async () => {
    mockGetDoc.mockResolvedValueOnce(
      instantaneoDaSala(true, { idDoDono: "u1", status: "ativa" }),
    );

    const resultado = await verificarAcessoASala("ABCD-EFGH", "u1");

    expect(mockDoc).toHaveBeenCalledWith("db-mock", "salas", "ABCD-EFGH");
    expect(resultado).toEqual({
      situacao: "acesso-confirmado",
      papel: "dono",
    });
  });

  it("quem não é o dono entra como participante", async () => {
    mockGetDoc.mockResolvedValueOnce(
      instantaneoDaSala(true, { idDoDono: "dono", status: "ativa" }),
    );

    const resultado = await verificarAcessoASala("ABCD-EFGH", "u2");

    expect(resultado).toEqual({
      situacao: "acesso-confirmado",
      papel: "participante",
    });
  });

  it("sem sessão ainda confirma o acesso como participante (não afirma posse)", async () => {
    mockGetDoc.mockResolvedValueOnce(
      instantaneoDaSala(true, { idDoDono: "u1", status: "ativa" }),
    );

    const resultado = await verificarAcessoASala("ABCD-EFGH", null);

    expect(resultado).toEqual({
      situacao: "acesso-confirmado",
      papel: "participante",
    });
  });

  it("documento inexistente vira sala-inexistente", async () => {
    mockGetDoc.mockResolvedValueOnce(instantaneoDaSala(false));

    await expect(verificarAcessoASala("ABCD-EFGH", "u1")).resolves.toEqual({
      situacao: "sala-inexistente",
    });
  });

  it("sala excluída vira sala-inexistente mesmo existindo o documento", async () => {
    mockGetDoc.mockResolvedValueOnce(
      instantaneoDaSala(true, { idDoDono: "u1", status: "excluida" }),
    );

    await expect(verificarAcessoASala("ABCD-EFGH", "u1")).resolves.toEqual({
      situacao: "sala-inexistente",
    });
  });

  it("permission-denied vira sem-permissao (as rules negam get a não-membro)", async () => {
    mockGetDoc.mockRejectedValueOnce(erroComCodigo("permission-denied"));

    await expect(verificarAcessoASala("ABCD-EFGH", "u1")).resolves.toEqual({
      situacao: "sem-permissao",
    });
    expect(registrarDegradacao).not.toHaveBeenCalled();
  });

  it("not-found vira sala-inexistente", async () => {
    mockGetDoc.mockRejectedValueOnce(erroComCodigo("not-found"));

    await expect(verificarAcessoASala("ABCD-EFGH", "u1")).resolves.toEqual({
      situacao: "sala-inexistente",
    });
  });

  it("offline (unavailable) mantém a entrada otimista SEM degradar", async () => {
    mockGetDoc.mockRejectedValueOnce(erroComCodigo("unavailable"));

    await expect(verificarAcessoASala("ABCD-EFGH", "u1")).resolves.toEqual({
      situacao: "indeterminado",
    });
    expect(registrarDegradacao).not.toHaveBeenCalled();
  });

  it("erro desconhecido mantém a entrada e registra a degradação", async () => {
    const causa = new Error("falha estranha");
    mockGetDoc.mockRejectedValueOnce(causa);

    await expect(verificarAcessoASala("ABCD-EFGH", "u1")).resolves.toEqual({
      situacao: "indeterminado",
    });
    expect(registrarDegradacao).toHaveBeenCalledWith(
      expect.objectContaining({
        modulo: "AcessoASala",
        causa,
        chave: "acesso:ABCD-EFGH",
      }),
    );
  });

  it("sem Firestore a verificação é indeterminada (não poda o índice)", async () => {
    estado.banco = null;

    await expect(verificarAcessoASala("ABCD-EFGH", "u1")).resolves.toEqual({
      situacao: "indeterminado",
    });
    expect(mockGetDoc).not.toHaveBeenCalled();
  });
});
