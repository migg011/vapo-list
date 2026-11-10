import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useGestaoDaSala } from "../useGestaoDaSala";
import { armazenamento } from "@/utilitarios/armazenamento";

/* ────────────────────────── Mocks ────────────────────────── */

const mockWriteBatch = vi.hoisted(() => vi.fn());
const mockDoc = vi.hoisted(() => vi.fn((...args: unknown[]) => ({ _kind: "doc", _path: args.slice(1) })));
const mockSetDoc = vi.hoisted(() => vi.fn());
const mockGetDoc = vi.hoisted(() => vi.fn());
const mockDeleteDoc = vi.hoisted(() => vi.fn());
const mockServerTimestamp = vi.hoisted(() => vi.fn(() => "server-ts"));
const mockAuth = vi.hoisted(() => ({ currentUser: null }));

vi.mock("@/biblioteca/firebase", () => ({
  db: "db-mock",
  auth: mockAuth,
}));

vi.mock("@/servicos/persistencia/firestore", () => ({
  doc: mockDoc,
  setDoc: mockSetDoc,
  getDoc: mockGetDoc,
  deleteDoc: mockDeleteDoc,
  serverTimestamp: mockServerTimestamp,
  writeBatch: mockWriteBatch,
}));

/* ────────────────────────── Helpers ──────────────────────── */

function makeSnapshot(exists: boolean, data?: Record<string, unknown>) {
  return { exists: () => exists, data: () => data };
}

/** Registra a ordem em que side effects acontecem. */
function trackOrder() {
  const order: string[] = [];
  mockWriteBatch.mockImplementation(() => ({
    set: vi.fn(() => { order.push("batch.set"); }),
    commit: vi.fn().mockImplementation(async () => { order.push("batch.commit"); }),
  }));
  // Espiona a FRONTEIRA de armazenamento, não o objeto global: qual
  // `localStorage` o ambiente instala (jsdom, polyfill do setup, experimental
  // do Node) variou entre a máquina local e o CI, e o espião na instância
  // deixava de ver a escrita lá.
  const gravarOriginal = armazenamento.gravarTexto.bind(armazenamento);
  const spy = vi.spyOn(armazenamento, "gravarTexto").mockImplementation((key, value) => {
    order.push(`localStorage.${key}`);
    gravarOriginal(key, value);
  });
  return { order, spy };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockWriteBatch.mockImplementation(() => ({
    set: vi.fn(),
    commit: vi.fn().mockResolvedValue(undefined),
  }));
  mockSetDoc.mockResolvedValue(undefined);
  mockGetDoc.mockResolvedValue(makeSnapshot(true, { status: "active" }));
  mockDeleteDoc.mockResolvedValue(undefined);
  mockAuth.currentUser = null;
});

/* ────────────────────────── Tests ────────────────────────── */

describe("useGestaoDaSala — criarSala (atomicidade)", () => {
  it("grava sala + participante no MESMO lote e só persiste sessão após o commit", async () => {
    const { order, spy } = trackOrder();
    const onRoomCreated = vi.fn();

    const { result } = renderHook(() =>
      useGestaoDaSala("user-1", "Ana", { onRoomCreated }),
    );
    await act(async () => {});

    let listId = "";
    await act(async () => {
      listId = await result.current.criarSala();
    });
    spy.mockRestore();

    // Uma única operação de lote — nenhuma gravação individual fora dele
    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    expect(mockSetDoc).not.toHaveBeenCalled();

    const batch = mockWriteBatch.mock.results[0].value;
    expect(batch.set).toHaveBeenCalledTimes(2);

    // Escrita 1: documento da sala
    const [roomRef, roomData] = batch.set.mock.calls[0];
    expect(roomRef._path).toEqual(["salas", listId]);
    expect(roomData).toMatchObject({
      ownerId: "user-1",
      ownerName: "Ana",
      status: "active",
      customCategories: {},
    });

    // Escrita 2: participante criador — no mesmo lote
    const [participantRef, participantData] = batch.set.mock.calls[1];
    expect(participantRef._path).toEqual(["salas", listId, "participantes", "user-1"]);
    expect(participantData).toMatchObject({ uid: "user-1", name: "Ana", joinedAt: "server-ts" });

    // Ordem estrita: lote setado → commit confirmado → SÓ ENTÃO localStorage/estado
    expect(order).toEqual(["batch.set", "batch.set", "batch.commit", "localStorage.sharedListId"]);
    expect(onRoomCreated).toHaveBeenCalledWith(listId);
    expect(result.current.idDaSala).toBe(listId);
  });

  it("falha na escrita do participante rejeita o lote inteiro — sem sala órfã, sem sessão", async () => {
    // O servidor rejeita o lote (ex.: PERMISSION_DENIED em qualquer escrita)
    mockWriteBatch.mockImplementation(() => ({
      set: vi.fn(),
      commit: vi.fn().mockRejectedValue(new Error("Missing or insufficient permissions")),
    }));

    const onRoomCreated = vi.fn();
    const { result } = renderHook(() =>
      useGestaoDaSala("user-1", "Ana", { onRoomCreated }),
    );
    await act(async () => {});

    await act(async () => {
      await expect(result.current.criarSala()).rejects.toThrow("Missing or insufficient permissions");
    });

    // Nenhuma gravação parcial vazou para o Firestore
    expect(mockSetDoc).not.toHaveBeenCalled();
    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    // A sessão NÃO foi persistida — consistência cliente/servidor preservada
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(onRoomCreated).not.toHaveBeenCalled();
    expect(result.current.idDaSala).toBeNull();
  });

  it("falha de rede no commit também rejeita — nenhum documento criado, nenhum estado local", async () => {
    mockWriteBatch.mockImplementation(() => ({
      set: vi.fn(),
      commit: vi.fn().mockRejectedValue(new Error("Failed to get document because the client is offline.")),
    }));

    const { result } = renderHook(() => useGestaoDaSala("user-1", "Ana"));
    await act(async () => {});

    await act(async () => {
      await expect(result.current.criarSala()).rejects.toThrow();
    });

    expect(mockSetDoc).not.toHaveBeenCalled();
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });
});

describe("useGestaoDaSala — entrarNaSala (entrada determinística)", () => {
  it("reentrar reconhece o participante existente sem sobrescrever seu vínculo", async () => {
    const recusado = Object.assign(new Error('O participante não pode ser editado'), { code: 'permission-denied' });
    mockSetDoc.mockRejectedValueOnce(recusado);
    mockGetDoc
      .mockResolvedValueOnce(makeSnapshot(false))
      .mockResolvedValueOnce(makeSnapshot(true, { uid: 'user-2', name: 'Bia', joinedAt: 1 }))
      .mockResolvedValueOnce(makeSnapshot(true, { status: 'active' }))
      .mockResolvedValueOnce(makeSnapshot(true, { status: 'active' }));
    const { result } = renderHook(() => useGestaoDaSala('user-2', 'Bia'));

    await act(async () => {
      await expect(result.current.entrarNaSala('ABCD-EFGH')).resolves.toBe('ABCD-EFGH');
    });

    expect(mockGetDoc.mock.calls[1][0]._path).toEqual(['salas', 'ABCD-EFGH', 'participantes', 'user-2']);
    expect(mockDeleteDoc).not.toHaveBeenCalled();
    expect(result.current.idDaSala).toBe('ABCD-EFGH');
  });

  it("falha ao entrar em outra sala preserva a sala atual", async () => {
    armazenamento.gravarTexto('sharedListId', 'ATUAL-1234');
    mockSetDoc.mockRejectedValueOnce(new Error('Rede indisponível'));
    const { result } = renderHook(() => useGestaoDaSala('user-2', 'Bia'));

    await act(async () => {
      await expect(result.current.entrarNaSala('ABCD-EFGH')).rejects.toThrow('Rede indisponível');
    });

    expect(result.current.idDaSala).toBe('ATUAL-1234');
    expect(armazenamento.lerTexto('sharedListId')).toBe('ATUAL-1234');
  });

  it("adiciona participante, re-valida a sala e persiste a sessão", async () => {
    mockGetDoc
      .mockResolvedValueOnce(makeSnapshot(true, { status: "active", idDoDono: "user-1" }))
      .mockResolvedValueOnce(makeSnapshot(true, { status: "active", idDoDono: "user-1" }));

    const onRoomJoined = vi.fn();
    const { result } = renderHook(() =>
      useGestaoDaSala("user-2", "Bia", { onRoomJoined }),
    );
    await act(async () => {});

    let joined = "";
    await act(async () => {
      joined = await result.current.entrarNaSala("abcd-efgh");
    });

    expect(joined).toBe("ABCD-EFGH");
    // Nova ordem: 1 setDoc + 2 getDoc
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockGetDoc).toHaveBeenCalledTimes(2);
    expect(mockSetDoc.mock.invocationCallOrder[0]).toBeLessThan(mockGetDoc.mock.invocationCallOrder[0]);
    expect(mockGetDoc.mock.invocationCallOrder[1]).toBeLessThan(onRoomJoined.mock.invocationCallOrder[0]);
    expect(mockDeleteDoc).not.toHaveBeenCalled();

    const [participantRef, participantData] = mockSetDoc.mock.calls[0];
    expect(participantRef._path).toEqual(["salas", "ABCD-EFGH", "participantes", "user-2"]);
    expect(participantData).toMatchObject({ uid: "user-2", name: "Bia" });

    expect(armazenamento.lerTexto("sharedListId")).toBe("ABCD-EFGH");
    expect(onRoomJoined).toHaveBeenCalledWith("ABCD-EFGH");
    expect(result.current.idDaSala).toBe("ABCD-EFGH");
  });

  it("rejeita entrada em sala inexistente — participante criado mas removido (rollback)", async () => {
    mockGetDoc.mockResolvedValueOnce(makeSnapshot(false));

    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    await act(async () => {
      await expect(result.current.entrarNaSala("ZZZZ-ZZZZ")).rejects.toThrow("Lista não encontrada");
    });

    // Participante foi criado e depois removido
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
    expect(mockGetDoc).toHaveBeenCalledTimes(1);
    expect(mockDeleteDoc.mock.calls[0][0]._path).toEqual(["salas", "ZZZZ-ZZZZ", "participantes", "user-2"]);
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });

  it("sala deletada no meio do fluxo (após criar participante) bloqueia a entrada", async () => {
    mockGetDoc
      .mockResolvedValueOnce(makeSnapshot(true, { status: "active" }))
      .mockResolvedValueOnce(makeSnapshot(false));

    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    await act(async () => {
      await expect(result.current.entrarNaSala("ABCD-EFGH")).rejects.toThrow("Lista não encontrada");
    });

    // Participante criado e removido (rollback)
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
    expect(mockGetDoc).toHaveBeenCalledTimes(2);
    expect(mockDeleteDoc.mock.calls[0][0]._path).toEqual(["salas", "ABCD-EFGH", "participantes", "user-2"]);
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });

  it("remove o participante quando a primeira leitura encontra a sala excluída", async () => {
    mockGetDoc.mockResolvedValueOnce(makeSnapshot(true, { status: "deleted" }));
    const aoEntrarNaSala = vi.fn();
    const { result } = renderHook(() =>
      useGestaoDaSala("user-2", "Bia", { onRoomJoined: aoEntrarNaSala }),
    );

    await act(async () => {
      await expect(result.current.entrarNaSala("ABCD-EFGH")).rejects.toThrow("Lista não encontrada");
    });

    expect(mockGetDoc).toHaveBeenCalledTimes(1);
    expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
    expect(mockDeleteDoc.mock.calls[0][0]._path).toEqual(["salas", "ABCD-EFGH", "participantes", "user-2"]);
    expect(aoEntrarNaSala).not.toHaveBeenCalled();
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });

  it("aguarda a revalidação antes de persistir a sessão e notificar a entrada", async () => {
    let confirmarLeitura: () => void = () => {};
    const leituraPendente = new Promise<void>((resolver) => { confirmarLeitura = resolver; });
    mockGetDoc
      .mockResolvedValueOnce(makeSnapshot(true, { status: "active" }))
      .mockImplementationOnce(async () => {
        await leituraPendente;
        return makeSnapshot(true, { status: "active" });
      });
    const aoEntrarNaSala = vi.fn();
    const { result } = renderHook(() =>
      useGestaoDaSala("user-2", "Bia", { onRoomJoined: aoEntrarNaSala }),
    );

    await act(async () => {
      const entradaPendente = result.current.entrarNaSala("ABCD-EFGH");
      await vi.waitFor(() => expect(mockGetDoc).toHaveBeenCalledTimes(2));

      expect(armazenamento.lerTexto("sharedListId")).toBeNull();
      expect(result.current.idDaSala).toBeNull();
      expect(aoEntrarNaSala).not.toHaveBeenCalled();

      confirmarLeitura();
      await entradaPendente;
    });

    expect(armazenamento.lerTexto("sharedListId")).toBe("ABCD-EFGH");
    expect(result.current.idDaSala).toBe("ABCD-EFGH");
    expect(aoEntrarNaSala).toHaveBeenCalledWith("ABCD-EFGH");
  });

  it("sala deletada com status 'deleted' durante a entrada também bloqueia", async () => {
    mockGetDoc
      .mockResolvedValueOnce(makeSnapshot(true, { status: "active" }))
      .mockResolvedValueOnce(makeSnapshot(true, { status: "deleted" }));

    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    await act(async () => {
      await expect(result.current.entrarNaSala("ABCD-EFGH")).rejects.toThrow("Lista não encontrada");
    });

    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
    expect(mockGetDoc).toHaveBeenCalledTimes(2);
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });

  it("falha de permissão ao gravar o participante é PROPAGADA (não engolida)", async () => {
    // setDoc falha → erro propagado (sem getDoc, sem sessão)
    mockSetDoc.mockRejectedValueOnce(new Error("Missing or insufficient permissions"));

    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    await act(async () => {
      await expect(result.current.entrarNaSala("ABCD-EFGH")).rejects.toThrow("Missing or insufficient permissions");
    });

    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockGetDoc).not.toHaveBeenCalled();
    expect(mockDeleteDoc).not.toHaveBeenCalled();
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });

  it("recarga da página no meio do processo: sem idDaSala persistido, entrada é refeita do zero", async () => {
    // Simula o reload ANTES da confirmação: localStorage vazio, hook recém-montado
    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    let joined = "";
    await act(async () => {
      joined = await result.current.entrarNaSala("ABCD-EFGH");
    });

    expect(joined).toBe("ABCD-EFGH");
    expect(armazenamento.lerTexto("sharedListId")).toBe("ABCD-EFGH");
    expect(result.current.idDaSala).toBe("ABCD-EFGH");
  });
});
