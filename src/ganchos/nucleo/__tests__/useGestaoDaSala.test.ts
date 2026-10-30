import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useGestaoDaSala } from "../useGestaoDaSala";
import { armazenamento } from "@/utilitarios/armazenamento";

/* ────────────────────────── Mocks ────────────────────────── */

const mockWriteBatch = vi.hoisted(() => vi.fn());
const mockDoc = vi.hoisted(() => vi.fn((...args: unknown[]) => ({ _kind: "doc", _path: args.slice(1) })));
const mockSetDoc = vi.hoisted(() => vi.fn());
const mockGetDoc = vi.hoisted(() => vi.fn());
const mockServerTimestamp = vi.hoisted(() => vi.fn(() => "server-ts"));
const mockAuth = vi.hoisted(() => ({ currentUser: null }));

vi.mock("@/biblioteca/firebase", () => ({
  db: "db-mock",
  auth: mockAuth,
}));

vi.mock("firebase/firestore", () => ({
  doc: mockDoc,
  setDoc: mockSetDoc,
  getDoc: mockGetDoc,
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

    await expect(
      act(async () => { await result.current.criarSala(); }),
    ).rejects.toThrow("Missing or insufficient permissions");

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

    await expect(
      act(async () => { await result.current.criarSala(); }),
    ).rejects.toThrow();

    expect(mockSetDoc).not.toHaveBeenCalled();
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });
});

describe("useGestaoDaSala — entrarNaSala (entrada determinística)", () => {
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
    // Pré-checagem + re-validação pós-escrita (sem timers)
    expect(mockGetDoc).toHaveBeenCalledTimes(2);

    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    const [participantRef, participantData] = mockSetDoc.mock.calls[0];
    expect(participantRef._path).toEqual(["salas", "ABCD-EFGH", "participantes", "user-2"]);
    expect(participantData).toMatchObject({ uid: "user-2", name: "Bia" });

    expect(armazenamento.lerTexto("sharedListId")).toBe("ABCD-EFGH");
    expect(onRoomJoined).toHaveBeenCalledWith("ABCD-EFGH");
    expect(result.current.idDaSala).toBe("ABCD-EFGH");
  });

  it("rejeita entrada em sala inexistente — sem participante, sem sessão", async () => {
    mockGetDoc.mockResolvedValueOnce(makeSnapshot(false));

    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    await expect(
      act(async () => { await result.current.entrarNaSala("ZZZZ-ZZZZ"); }),
    ).rejects.toThrow("Lista não encontrada");

    expect(mockSetDoc).not.toHaveBeenCalled();
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });

  it("sala deletada no meio do fluxo (entre validação e registro) bloqueia a entrada", async () => {
    // 1ª leitura: sala existe e está ativa
    mockGetDoc.mockResolvedValueOnce(makeSnapshot(true, { status: "active" }));
    // A sala é deletada enquanto o participante é gravado...
    mockSetDoc.mockResolvedValueOnce(undefined);
    // 2ª leitura (re-validação): sala não existe mais
    mockGetDoc.mockResolvedValueOnce(makeSnapshot(false));

    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    await expect(
      act(async () => { await result.current.entrarNaSala("ABCD-EFGH"); }),
    ).rejects.toThrow("Lista não encontrada");

    // Sessão NÃO persiste — a navegação não acontece
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });

  it("sala deletada com status 'deleted' durante a entrada também bloqueia", async () => {
    mockGetDoc
      .mockResolvedValueOnce(makeSnapshot(true, { status: "active" }))
      .mockResolvedValueOnce(makeSnapshot(true, { status: "deleted" }));

    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    await expect(
      act(async () => { await result.current.entrarNaSala("ABCD-EFGH"); }),
    ).rejects.toThrow("Lista não encontrada");

    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
  });

  it("falha de permissão ao gravar o participante é PROPAGADA (não engolida)", async () => {
    mockGetDoc.mockResolvedValueOnce(makeSnapshot(true, { status: "active" }));
    mockSetDoc.mockRejectedValueOnce(new Error("Missing or insufficient permissions"));

    const { result } = renderHook(() => useGestaoDaSala("user-2", "Bia"));
    await act(async () => {});

    await expect(
      act(async () => { await result.current.entrarNaSala("ABCD-EFGH"); }),
    ).rejects.toThrow("Missing or insufficient permissions");

    // Sem confirmação → sem sessão local
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
    expect(result.current.idDaSala).toBeNull();
  });

  it("recarga da página no meio do processo: sem idDaSala persistido, entrada é refeita do zero", async () => {
    // Simula o reload ANTES da confirmação: localStorage vazio, hook recém-montado
    mockGetDoc
      .mockResolvedValueOnce(makeSnapshot(true, { status: "active" }))
      .mockResolvedValueOnce(makeSnapshot(true, { status: "active" }));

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
