import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useShoppingList } from "@/hooks/useShoppingList";
import type { Item, Category, HistoryRecord } from "@/types";

const { syncState, roomMgmt, mocks } = vi.hoisted(() => ({
  syncState: {
    items: [] as Item[],
    categories: [] as Category[],
    customCategories: {} as Record<string, string>,
    categorizationPreferences: null,
    history: [] as HistoryRecord[],
    isReady: true,
    isLoading: false,
    roomOwnerId: "u1",
    roomOwnerName: "User",
    roomStatus: "active",
  },
  roomMgmt: {
    sharedListId: "ROOM",
    isInitializing: false,
    currentUserId: "u1",
    createRoom: vi.fn(),
    joinRoom: vi.fn(),
    leaveRoom: vi.fn(),
  },
  mocks: {
    setDisplayName: vi.fn(),
    deleteRoom: vi.fn(),
    iniciarAgendadorDeReproducao: vi.fn(),
    pararAgendadorDeReproducao: vi.fn(),
  },
}));

vi.mock("@/biblioteca/useAutenticacao", () => ({ useAutenticacao: () => ({ uid: "u1" }) }));
vi.mock("@/hooks/core/useDisplayName", () => ({
  useDisplayName: () => ({ displayName: "User", setDisplayName: mocks.setDisplayName }),
}));
vi.mock("@/hooks/core/useRoomManagement", () => ({ useRoomManagement: () => roomMgmt }));
vi.mock("@/hooks/core/useRoomOwnership", () => ({
  useRoomOwnership: () => ({ isOwner: true, isDeleting: false, deleteRoom: mocks.deleteRoom }),
}));
vi.mock("@/hooks/ui/useFeedback", () => ({
  useFeedback: () => ({ isOnline: true, isSyncing: false }),
}));
vi.mock("@/services/foraLinha/reproducao", () => ({
  iniciarAgendadorDeReproducao: mocks.iniciarAgendadorDeReproducao,
  pararAgendadorDeReproducao: mocks.pararAgendadorDeReproducao,
}));
vi.mock("@/hooks/core/useFirebaseSync", () => ({ useFirebaseSync: () => syncState }));

const CATEGORY: Category = { id: "mercado", name: "Mercado", color: "#f00" };

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    name: `Item ${id}`,
    categoryId: "mercado",
    qty: 1,
    status: "pending",
    createdAt: 1000,
    ...overrides,
  };
}

const FIXED_CREATED_AT = 1786308078805;

function makeHistory(id: string): HistoryRecord {
  return {
    id,
    monthName: `Mês ${id}`,
    finalizedAt: FIXED_CREATED_AT,
    itemsCount: 0,
    totalSpent: 0,
    totalProjected: 0,
    items: [],
    categoryTotals: {},
  };
}

beforeEach(() => {
  syncState.items = [];
  syncState.categories = [];
  syncState.customCategories = {};
  syncState.categorizationPreferences = null;
  syncState.history = [];
  roomMgmt.sharedListId = "ROOM";
  vi.clearAllMocks();
});

describe("useShoppingList render stability", () => {
  it("referência nova com conteúdo idêntico: lista inteira estável (bailout em cascata)", () => {
    syncState.categories = [CATEGORY];
    syncState.items = [makeItem("a")];
    syncState.history = [makeHistory("2026-08")];

    const { result, rerender } = renderHook(() => useShoppingList());
    const first = result.current;

    // Pior caso de ruído: provedor emite NOVAS referências com conteúdo igual.
    syncState.items = [makeItem("a")];
    syncState.history = [makeHistory("2026-08")];
    rerender();

    expect(result.current).toBe(first);
    expect(result.current.items).toBe(first.items);
    expect(result.current.categories).toBe(first.categories);
    expect(result.current.history).toBe(first.history);
    expect(result.current.stats).toBe(first.stats);
    expect(result.current.itemsByCategory).toBe(first.itemsByCategory);
    expect(result.current.categoryReports).toBe(first.categoryReports);
  });

  it("mudança real (qty): items e stats mudam, handlers permanecem estáveis", () => {
    syncState.categories = [CATEGORY];
    syncState.items = [makeItem("a", { qty: 1, price: 5, totalPrice: 5 })];

    const { result, rerender } = renderHook(() => useShoppingList());
    const first = result.current;

    syncState.items = [makeItem("a", { qty: 2, price: 5, totalPrice: 10 })];
    rerender();

    expect(result.current.items).not.toBe(first.items);
    expect(result.current.items[0].qty).toBe(2);
    expect(result.current.stats).not.toBe(first.stats);
    expect(result.current.stats.projected).toBe(10);
    expect(result.current.itemsByCategory).not.toBe(first.itemsByCategory);

    expect(result.current.addItem).toBe(first.addItem);
    expect(result.current.toggleBought).toBe(first.toggleBought);
    expect(result.current.updateQty).toBe(first.updateQty);
    expect(result.current.removeItem).toBe(first.removeItem);
    expect(result.current.setItemCategory).toBe(first.setItemCategory);
    expect(result.current.displayName).toBe(first.displayName);
    expect(result.current.sharedListId).toBe(first.sharedListId);
  });

  it("status de item muda (bought): stats.pending/spent refletem, demais refs estáveis", () => {
    syncState.categories = [CATEGORY];
    syncState.items = [makeItem("a", { status: "pending", price: 5, totalPrice: 5 })];

    const { result, rerender } = renderHook(() => useShoppingList());
    const first = result.current;

    syncState.items = [makeItem("a", { status: "bought", price: 5, totalPrice: 5 })];
    rerender();

    expect(result.current.stats.pending).toBe(0);
    expect(result.current.stats.bought).toBe(1);
    expect(result.current.stats.spent).toBe(5);
    expect(result.current.addItem).toBe(first.addItem);
  });

  it("troca de sala: customCategories e preferências locais são ZERADOS (sem vazamento entre sessões)", () => {
    // Sala ROOM com categorias customizadas sincronizadas do Firestore.
    syncState.customCategories = { "arroz": "mercado" };
    syncState.categories = [CATEGORY];
    syncState.items = [makeItem("a")];

    const { result, rerender } = renderHook(() => useShoppingList());
    expect(result.current.customCategories).toEqual({ "arroz": "mercado" });

    // Usuário entra na sala ROOM-2: o Firestore da sala nova NÃO tem nada custom.
    roomMgmt.sharedListId = "ROOM-2";
    syncState.customCategories = {};
    syncState.categories = [CATEGORY];
    syncState.items = [];
    rerender();

    // Sem o efeito de reset, o estado local da sala anterior persistiria — regressão.
    expect(result.current.customCategories).toEqual({});
    expect(result.current.categorizationPreferences).toBeNull();
    expect(result.current.items).toEqual([]);

    // Troca para ROOM-3 (que TEM categorias custom): re-sincroniza do Firestore
    // da sala nova — o estado local não fica travado na sala anterior.
    roomMgmt.sharedListId = "ROOM-3";
    syncState.customCategories = { "leite": "laticinios" };
    rerender();
    expect(result.current.customCategories).toEqual({ "leite": "laticinios" });
  });

  it("metadados mudam (roomOwnerName): identidade do hook muda, MAS refs de dados permanecem", () => {
    syncState.categories = [CATEGORY];
    syncState.items = [makeItem("a", { price: 5, totalPrice: 5 })];
    syncState.history = [makeHistory("2026-08")];

    const { result, rerender } = renderHook(() => useShoppingList());
    const first = result.current;

    syncState.roomOwnerName = "Outro Usuário";
    rerender();

    expect(result.current).not.toBe(first);
    expect(result.current.items).toBe(first.items);
    expect(result.current.categories).toBe(first.categories);
    expect(result.current.history).toBe(first.history);
    expect(result.current.stats).toBe(first.stats);
    expect(result.current.itemsByCategory).toBe(first.itemsByCategory);
    expect(result.current.addItem).toBe(first.addItem);
  });
});
