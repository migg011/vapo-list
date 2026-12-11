import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";
import { useSincronizacaoFirebase } from "../useSincronizacaoFirebase";
import type { Item } from "@/tipos";

/* ────────────────────────── Mocks ────────────────────────── */

const mockDoc = vi.hoisted(() => vi.fn((_db: unknown, ...parts: string[]) => ({ path: parts.join("/"), kind: "doc" })));
const mockCollection = vi.hoisted(() => vi.fn((_db: unknown, ...parts: string[]) => ({ path: parts.join("/"), kind: "collection" })));
const mockGetDoc = vi.hoisted(() => vi.fn(async () => ({ exists: () => true, data: () => ({ status: "active" }) })));
const listeners = vi.hoisted(() => new Map<string, (snap: unknown) => void>());
const errorListeners = vi.hoisted(() => new Map<string, (error: { code: string; message: string }) => void>());
const mockOnSnapshot = vi.hoisted(() => vi.fn(
  (ref: { path: string }, _options: { includeMetadataChanges: boolean }, cb: (snap: unknown) => void, onError: (error: { code: string; message: string }) => void) => {
    listeners.set(ref.path, cb);
    errorListeners.set(ref.path, onError);
    return () => { listeners.delete(ref.path); errorListeners.delete(ref.path); };
  },
));

vi.mock("@/biblioteca/firebase", () => ({
  db: "db-mock",
}));

vi.mock("firebase/firestore", () => ({
  doc: mockDoc,
  collection: mockCollection,
  onSnapshot: mockOnSnapshot,
  getDoc: mockGetDoc,
}));

/* ────────────────────────── Helpers ──────────────────────── */

const SALA = {
  idDoDono: "u1",
  ownerName: "Ana",
  status: "active",
  categories: [{ id: "mercado", name: "Mercado", color: "#f00" }],
  categoriasCustomizadas: { arroz: "mercado" },
  preferenciasDeCategorizacao: { defaultCategory: "mercado" },
};

const ITEM_DA_SALA_A = {
  id: "a",
  name: "Arroz",
  categoryId: "mercado",
  qty: 1,
  status: "pending",
  createdAt: 1000,
  price: 5,
  totalPrice: 5,
  authorityVersion: 1,
  originId: "t1",
};

const ITEM_DA_SALA_B = {
  id: "b",
  name: "Sabão",
  categoryId: "mercado",
  qty: 2,
  status: "pending",
  createdAt: 2000,
  price: 3,
  totalPrice: 6,
  authorityVersion: 1,
  originId: "t2",
};

function emitSala(sala: string) {
  act(() => {
    listeners.get(`salas/${sala}`)!({
      exists: () => true,
      data: () => SALA,
      ref: { path: `salas/${sala}` },
      metadata: { fromCache: false, hasPendingWrites: false },
    });
  });
}

function emitItens(sala: string, itens: Array<Record<string, unknown> & { id: string }>) {
  act(() => {
    listeners.get(`salas/${sala}/itens`)!({
      docs: itens.map((item) => ({ id: item.id, data: () => item })),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
  });
}

interface EstadoObservado {
  itens: Item[];
  estaPronto: boolean;
  estaCarregando: boolean;
  idDoDonoDaSala: string | null;
  nomeDoDonoDaSala: string | null;
  erroDeSincronizacao: string | null;
  tentarNovamenteSincronizacao: () => void;
}

let estado: EstadoObservado | null = null;

function Harness({ sala, onSessionEnd }: { sala: string | null; onSessionEnd?: (reason: "owner_deleted" | "not_found") => void }) {
  const sync = useSincronizacaoFirebase(sala, onSessionEnd);
  estado = {
    itens: sync.itens,
    estaPronto: sync.estaPronto,
    estaCarregando: sync.estaCarregando,
    idDoDonoDaSala: sync.idDoDonoDaSala,
    nomeDoDonoDaSala: sync.nomeDoDonoDaSala,
    erroDeSincronizacao: sync.erroDeSincronizacao,
    tentarNovamenteSincronizacao: sync.tentarNovamenteSincronizacao,
  };
  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  listeners.clear();
  errorListeners.clear();
  cleanup();
  estado = null;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/* ────────────────────────── Tests ────────────────────────── */

describe("useSincronizacaoFirebase — troca de sala", () => {
  it("avisa quando a conexão fica pendente e permite tentar novamente sem aceitar respostas antigas", () => {
    vi.useFakeTimers();
    const aoEncerrar = vi.fn();
    render(<Harness sala="room-1" onSessionEnd={aoEncerrar} />);
    const respostaAntiga = listeners.get("salas/room-1");
    act(() => vi.advanceTimersByTime(15_000));
    expect(estado?.erroDeSincronizacao).toMatch(/demorando/);
    expect(estado?.estaPronto).toBe(false);
    expect(aoEncerrar).not.toHaveBeenCalled();
    act(() => estado?.tentarNovamenteSincronizacao());
    expect(estado?.erroDeSincronizacao).toBeNull();
    act(() => respostaAntiga?.({
      exists: () => true, data: () => SALA,
      metadata: { fromCache: false, hasPendingWrites: false },
    }));
    expect(estado?.estaPronto).toBe(false);
    emitSala("room-1");
    act(() => vi.advanceTimersByTime(15_000));
    expect(estado?.estaPronto).toBe(true);
    expect(estado?.erroDeSincronizacao).toBeNull();
  });

  it("cancela o aviso pendente ao fechar a sala", () => {
    vi.useFakeTimers();
    const tela = render(<Harness sala="room-1" />);
    act(() => vi.advanceTimersByTime(10_000));
    tela.rerender(<Harness sala={null} />);
    act(() => vi.advanceTimersByTime(20_000));
    expect(estado?.estaCarregando).toBe(false);
    expect(estado?.erroDeSincronizacao).toBeNull();
    expect(listeners.size).toBe(0);
  });

  it.each(["", "/itens", "/historico"])("encerra a sessão ao perder permissão em salas/room-1%s", (suffix) => {
    const onSessionEnd = vi.fn();
    render(<Harness sala="room-1" onSessionEnd={onSessionEnd} />);
    emitSala("room-1");
    act(() => {
      errorListeners.get(`salas/room-1${suffix}`)?.({ code: "permission-denied", message: "Vínculo removido" });
      errorListeners.get("salas/room-1")?.({ code: "permission-denied", message: "Sala removida" });
    });
    expect(onSessionEnd).toHaveBeenCalledExactlyOnceWith("not_found");
  });

  it("mantém a sessão quando a falha é temporária", () => {
    const onSessionEnd = vi.fn();
    render(<Harness sala="room-1" onSessionEnd={onSessionEnd} />);
    emitSala("room-1");
    act(() => {
      errorListeners.get("salas/room-1/itens")?.({ code: "unavailable", message: "Rede indisponível" });
    });
    expect(onSessionEnd).not.toHaveBeenCalled();
  });

  it("descarta o estado da sala anterior no instante da troca (sem misturar contextos)", () => {
    const view = render(<Harness sala="room-1" />);
    emitSala("room-1");
    emitItens("room-1", [ITEM_DA_SALA_A]);

    expect(estado?.itens).toHaveLength(1);
    expect(estado?.estaPronto).toBe(true);
    expect(estado?.idDoDonoDaSala).toBe("u1");

    view.rerender(<Harness sala="room-2" />);

    // O estado da sala A não sobrevive nem por um render: nada de item de A
    // com o caminho de B ativo.
    expect(estado?.itens).toEqual([]);
    expect(estado?.estaPronto).toBe(false);
    expect(estado?.estaCarregando).toBe(true);
    expect(estado?.idDoDonoDaSala).toBeNull();
    expect(estado?.nomeDoDonoDaSala).toBeNull();

    // Os listeners da sala antiga foram cancelados.
    expect(listeners.has("salas/room-1")).toBe(false);
    expect(listeners.has("salas/room-1/itens")).toBe(false);
    expect(listeners.has("salas/room-1/historico")).toBe(false);
  });

  it("a sala nova popula o estado sem herdar nada da anterior", () => {
    const view = render(<Harness sala="room-1" />);
    emitSala("room-1");
    emitItens("room-1", [ITEM_DA_SALA_A]);

    view.rerender(<Harness sala="room-2" />);
    emitSala("room-2");
    emitItens("room-2", [ITEM_DA_SALA_B]);

    expect(estado?.itens).toHaveLength(1);
    expect(estado?.itens[0].id).toBe("b");
    expect(estado?.estaPronto).toBe(true);
    expect(estado?.estaCarregando).toBe(false);
    expect(estado?.idDoDonoDaSala).toBe("u1");
  });

  it("voltar para nulo também limpa tudo e encerra o carregamento", () => {
    const view = render(<Harness sala="room-1" />);
    emitSala("room-1");
    emitItens("room-1", [ITEM_DA_SALA_A]);

    view.rerender(<Harness sala={null} />);

    expect(estado?.itens).toEqual([]);
    expect(estado?.estaPronto).toBe(false);
    expect(estado?.estaCarregando).toBe(false);
    expect(listeners.size).toBe(0);
  });
});
