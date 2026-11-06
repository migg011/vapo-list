import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import { Profiler } from "react";
import { useSincronizacaoFirebase } from "../useSincronizacaoFirebase";
import type { Item } from "@/tipos";

/* ────────────────────────── Mocks ────────────────────────── */

const mockDoc = vi.hoisted(() => vi.fn((_db: unknown, ...parts: string[]) => ({ path: parts.join("/"), kind: "doc" })));
const mockCollection = vi.hoisted(() => vi.fn((_db: unknown, ...parts: string[]) => ({ path: parts.join("/"), kind: "collection" })));
const mockGetDoc = vi.hoisted(() => vi.fn(async () => ({ exists: () => true, data: () => ({ status: "active" }) })));
const listeners = vi.hoisted(() => new Map<string, (snap: unknown) => void>());
const mockOnSnapshot = vi.hoisted(() => vi.fn(
  (ref: { path: string }, _options: { includeMetadataChanges: boolean }, cb: (snap: unknown) => void) => {
    listeners.set(ref.path, cb);
    return () => { listeners.delete(ref.path); };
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

const ITEM_A = { id: "a", name: "Arroz", categoryId: "mercado", qty: 1, status: "pending", createdAt: 1000, price: 5, totalPrice: 5, authorityVersion: 1, originId: "t1" };
const ITEM_B = { id: "b", name: "Feijão", categoryId: "mercado", qty: 2, status: "pending", createdAt: 2000, price: 8, totalPrice: 16, authorityVersion: 1, originId: "t1" };
const ITEM_C = { id: "c", name: "Café", categoryId: "mercado", qty: 1, status: "pending", createdAt: 3000, price: 20, totalPrice: 20, authorityVersion: 1, originId: "t1" };

const SALA = {
  idDoDono: "u1",
  ownerName: "Ana",
  status: "active",
  categories: [{ id: "mercado", name: "Mercado", color: "#f00" }],
  categoriasCustomizadas: { arroz: "mercado" },
  preferenciasDeCategorizacao: { defaultCategory: "mercado" },
};

type DocLike = { id: string; data: Record<string, unknown> };

function wrapDocs(items: Array<Record<string, unknown> & { id: string }>): DocLike[] {
  return items.map((it) => ({ id: it.id, data: it }));
}

function snapshot(docs: DocLike[], metadata: { fromCache: boolean; hasPendingWrites: boolean }) {
  return {
    docs: docs.map((d) => ({ id: d.id, data: () => d.data })),
    metadata,
  };
}

function emit(path: string, docs: DocLike[], metadata: { fromCache: boolean; hasPendingWrites: boolean }) {
  act(() => {
    listeners.get(path)!(snapshot(docs, metadata));
  });
}

function emitSala(overrides: Partial<typeof SALA> = {}) {
  act(() => {
    listeners.get("salas/room-1")!({
      exists: () => true,
      data: () => ({ ...SALA, ...overrides }),
      metadata: { fromCache: false, hasPendingWrites: false },
    });
  });
}

let lastItems: Item[] | null = null;
let commitCount = 0;

function Harness() {
  const sync = useSincronizacaoFirebase("room-1");
  lastItems = sync.itens;
  return (
    <div>
      {sync.itens.map((it) => (
        <span key={it.id} data-testid={`item-${it.id}`}>{it.name}:{it.qty}</span>
      ))}
    </div>
  );
}

function renderHarness() {
  lastItems = null;
  commitCount = 0;
  const view = render(
    <Profiler id="sync-harness" onRender={() => { commitCount += 1; }}>
      <Harness />
    </Profiler>,
  );
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  listeners.clear();
  cleanup();
});

/* ────────────────────────── Tests ────────────────────────── */

describe("useSincronizacaoFirebase render stability", () => {
  it('solicita confirmações por metadados para não manter a lista vazia após gravações pendentes', () => {
    renderHarness();
    expect(mockOnSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'salas/room-1/items' }),
      { includeMetadataChanges: true },
      expect.any(Function),
      expect.any(Function),
    );
    emitSala();
    emit('salas/room-1/items', wrapDocs([ITEM_A]), { fromCache: true, hasPendingWrites: true });
    expect(lastItems).toHaveLength(0);
    emit('salas/room-1/items', wrapDocs([ITEM_A]), { fromCache: false, hasPendingWrites: false });
    expect(screen.getByTestId('item-a')).toHaveTextContent('Arroz:1');
  });

  it("bootstrap: sala + items renderizam a lista", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });

    expect(screen.getByTestId("item-a").textContent).toBe("Arroz:1");
    expect(screen.getByTestId("item-b").textContent).toBe("Feijão:2");
    expect(screen.getByTestId("item-c").textContent).toBe("Café:1");
    expect(lastItems).toHaveLength(3);
  });

  it("emissão idêntica (cache → servidor): zero commits e referências preservadas", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;
    const refs = [...lastItems!];

    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: false, hasPendingWrites: false });

    expect(commitCount).toBe(baseline);
    expect(lastItems![0]).toBe(refs[0]);
    expect(lastItems![1]).toBe(refs[1]);
    expect(lastItems![2]).toBe(refs[2]);
  });

  it("burst de 20 emissões idênticas: zero commits", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;

    act(() => {
      for (let i = 0; i < 20; i += 1) {
        listeners.get("salas/room-1/items")!(snapshot(wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: false, hasPendingWrites: false }));
      }
    });

    expect(commitCount).toBe(baseline);
  });

  it("mudança real em um item: 1 commit e só aquele item troca de referência", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;
    const refs = [...lastItems!];

    emit("salas/room-1/items", wrapDocs([{ ...ITEM_A, qty: 2 }, ITEM_B, ITEM_C]), { fromCache: false, hasPendingWrites: false });

    expect(commitCount).toBe(baseline + 1);
    expect(screen.getByTestId("item-a").textContent).toBe("Arroz:2");
    expect(lastItems![0]).not.toBe(refs[0]);
    expect(lastItems![1]).toBe(refs[1]);
    expect(lastItems![2]).toBe(refs[2]);
  });

  it("rajada de 5 mudanças no mesmo tick: coalesce em 1 commit", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;

    act(() => {
      for (let i = 0; i < 5; i += 1) {
        const docs = [ITEM_A, ITEM_B, ITEM_C].map((it) => ({ ...it, qty: it.qty + i + 1 }));
        listeners.get("salas/room-1/items")!(snapshot(wrapDocs(docs), { fromCache: false, hasPendingWrites: false }));
      }
    });

    expect(commitCount).toBe(baseline + 1);
    expect(screen.getByTestId("item-a").textContent).toBe("Arroz:6");
  });

  it("sala re-emitida com conteúdo idêntico: zero commits", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;

    emitSala();

    expect(commitCount).toBe(baseline);
  });

  it("sala com categorias alteradas: 1 commit; itens inalterados mantêm referência", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;
    const refs = [...lastItems!];

    emitSala({ categories: [{ id: "mercado", name: "Mercado 2", color: "#f00" }] });

    expect(commitCount).toBe(baseline + 1);
    expect(lastItems![0]).toBe(refs[0]);
    expect(lastItems![1]).toBe(refs[1]);
    expect(lastItems![2]).toBe(refs[2]);
  });

  it("histórico idêntico: zero commits; histórico alterado: 1 commit", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const histA: DocLike = { id: "2026-01", data: { id: "2026-01", monthName: "janeiro de 2026", finalizedAt: 100, totalSpent: 10, totalProjected: 20, itemsCount: 1, items: [{ id: "i1", name: "Arroz", qty: 1, price: 10, status: "bought" }], categoryTotals: {} } };
    const histB: DocLike = { id: "2026-02", data: { id: "2026-02", monthName: "fevereiro de 2026", finalizedAt: 200, totalSpent: 30, totalProjected: 40, itemsCount: 1, items: [], categoryTotals: {} } };

    emit("salas/room-1/historico", [histA, histB], { fromCache: false, hasPendingWrites: false });
    const baseline = commitCount;

    emit("salas/room-1/historico", [histA, histB], { fromCache: false, hasPendingWrites: false });
    expect(commitCount).toBe(baseline);

    emit("salas/room-1/historico", [{ ...histA, data: { ...histA.data, totalSpent: 99 } }, histB], { fromCache: false, hasPendingWrites: false });
    expect(commitCount).toBe(baseline + 1);
  });

  it("snapshot com hasPendingWrites: descartado sem re-render", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;
    const refs = [...lastItems!];

    emit("salas/room-1/items", wrapDocs([{ ...ITEM_A, qty: 99 }, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: true });

    expect(commitCount).toBe(baseline);
    expect(lastItems![0]).toBe(refs[0]);
    expect(screen.getByTestId("item-a").textContent).toBe("Arroz:1");
  });

  it("stress 50 snapshots reais em rajada: coalesce em 1 commit e estado final correto", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;

    // Rajada de 50 emissões com valores divergentes (pior caso de reconexão):
    // o diff canônico + startTransition coalescem tudo em UM commit.
    act(() => {
      for (let i = 0; i < 50; i += 1) {
        const docs = [ITEM_A, ITEM_B, ITEM_C].map((it) => ({
          ...it,
          qty: it.qty + i + 1,
          price: (it.price ?? 0) + i * 0.1,
          totalPrice: Math.round(((it.totalPrice ?? 0) + i * 0.5) * 100) / 100,
          authorityVersion: it.authorityVersion + i + 1,
        }));
        listeners.get("salas/room-1/items")!(snapshot(wrapDocs(docs), { fromCache: false, hasPendingWrites: false }));
      }
    });

    expect(commitCount).toBe(baseline + 1);
    expect(screen.getByTestId("item-a").textContent).toBe("Arroz:51");
    expect(screen.getByTestId("item-b").textContent).toBe("Feijão:52");
    expect(screen.getByTestId("item-c").textContent).toBe("Café:51");
  });

  it("sem inversão de estado: burst hasPendingWrites (dados velhos) seguido de confirmação", () => {
    renderHarness();
    emitSala();
    emit("salas/room-1/items", wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: true, hasPendingWrites: false });
    const baseline = commitCount;

    // Reconexão offline: o servidor re-emite dados ANTIGOS enquanto a fila local
    // ainda não confirmou. hasPendingWrites=true → descartado, NENHUM flicker.
    act(() => {
      for (let i = 0; i < 10; i += 1) {
        listeners.get("salas/room-1/items")!(snapshot(wrapDocs([ITEM_A, ITEM_B, ITEM_C]), { fromCache: false, hasPendingWrites: true }));
      }
    });
    expect(commitCount).toBe(baseline);
    expect(screen.getByTestId("item-a").textContent).toBe("Arroz:1");

    // Confirmação do servidor (sem pending): estado definitivo aplicado UMA vez.
    emit("salas/room-1/items", wrapDocs([{ ...ITEM_A, qty: 7 }, ITEM_B, ITEM_C]), { fromCache: false, hasPendingWrites: false });

    expect(commitCount).toBe(baseline + 1);
    expect(screen.getByTestId("item-a").textContent).toBe("Arroz:7");
  });
});
