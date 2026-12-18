import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useListaDeCompras } from "@/ganchos/nucleo/useListaDeCompras";
import type { Item, Categoria, RegistroDoHistorico } from "@/tipos";

const { syncState, roomMgmt, indice, mocks, capturado } = vi.hoisted(() => ({
  syncState: {
    itens: [] as Item[],
    categorias: [] as Categoria[],
    categoriasCustomizadas: {} as Record<string, string>,
    preferenciasDeCategorizacao: null,
    historico: [] as RegistroDoHistorico[],
    estaPronto: true,
    estaCarregando: false,
    erroDeSincronizacao: null as string | null,
    tentarNovamenteSincronizacao: vi.fn(),
    idDoDonoDaSala: "u1",
    nomeDoDonoDaSala: "User",
    statusDaSala: "active",
  },
  roomMgmt: {
    idDaSala: "ROOM",
    estaInicializando: false,
    currentUserId: "u1",
    criarSala: vi.fn(),
    entrarNaSala: vi.fn(),
    definirSalaAtiva: vi.fn(),
    sairDaSala: vi.fn(),
  },
  indice: {
    salas: [] as Array<{
      idDaSala: string;
      rotulo: string;
      papel: "dono" | "participante";
      criadaEm: number;
      atualizadaEm: number;
    }>,
    salasDoDono: [] as Array<{
      idDaSala: string;
      rotulo: string;
      papel: "dono" | "participante";
      criadaEm: number;
      atualizadaEm: number;
    }>,
    estaCarregando: false,
    registrar: vi.fn(),
    renomear: vi.fn(),
    esquecer: vi.fn(),
  },
  mocks: {
    definirNomeDeExibicao: vi.fn(),
    apagarSala: vi.fn(),
    iniciarAgendadorDeReproducao: vi.fn(),
    pararAgendadorDeReproducao: vi.fn(),
  },
  capturado: {
    onSessionEnd: undefined as undefined | ((motivo: string) => void),
  },
}));

const authState = vi.hoisted(() => ({ uid: "u1", loading: false }));
vi.mock("@/biblioteca/useAutenticacao", () => ({ useAutenticacao: () => authState }));
vi.mock("@/ganchos/nucleo/useNomeDeExibicao", () => ({
  useNomeDeExibicao: () => ({ displayName: "User", definirNomeDeExibicao: mocks.definirNomeDeExibicao }),
}));
vi.mock("@/ganchos/nucleo/useGestaoDaSala", () => ({ useGestaoDaSala: () => roomMgmt }));
vi.mock("@/ganchos/nucleo/useIndiceDeSalas", () => ({ useIndiceDeSalas: () => indice }));
vi.mock("@/ganchos/nucleo/usePosseDaSala", () => ({
  usePosseDaSala: () => ({ ehDono: true, estaApagando: false, apagarSala: mocks.apagarSala }),
}));
vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: vi.fn(), dismissToast: vi.fn() }),
}));
vi.mock("@/servicos/foraLinha/reproducao", () => ({
  iniciarAgendadorDeReproducao: mocks.iniciarAgendadorDeReproducao,
  pararAgendadorDeReproducao: mocks.pararAgendadorDeReproducao,
}));
vi.mock("@/ganchos/nucleo/useSincronizacaoFirebase", () => ({
  useSincronizacaoFirebase: (
    _idDaSala: string,
    onSessionEnd?: (motivo: string) => void,
  ) => {
    capturado.onSessionEnd = onSessionEnd;
    return syncState;
  },
}));

const CATEGORY: Categoria = { id: "mercado", name: "Mercado", color: "#f00" };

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

function makeHistory(id: string): RegistroDoHistorico {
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
  authState.loading = false;
  syncState.estaCarregando = false;
  syncState.erroDeSincronizacao = null;
  syncState.itens = [];
  syncState.categorias = [];
  syncState.categoriasCustomizadas = {};
  syncState.preferenciasDeCategorizacao = null;
  syncState.historico = [];
  roomMgmt.idDaSala = "ROOM";
  capturado.onSessionEnd = undefined;
  vi.clearAllMocks();
});

describe("useListaDeCompras render stability", () => {
  it("fecha a sala durante o carregamento mantendo o índice e o vínculo para reabrir depois", () => {
    syncState.estaCarregando = true;
    const { result } = renderHook(() => useListaDeCompras());
    act(() => result.current.fecharSala());
    expect(roomMgmt.sairDaSala).toHaveBeenCalledTimes(1);
    expect(indice.esquecer).not.toHaveBeenCalled();
  });

  it("apresenta o erro de sincronização e encaminha a nova tentativa", () => {
    const { result, rerender } = renderHook(() => useListaDeCompras());
    syncState.erroDeSincronizacao = "A conexão está demorando.";
    rerender();
    expect(result.current.erroDeSincronizacao).toBe("A conexão está demorando.");
    act(() => result.current.tentarNovamenteSincronizacao());
    expect(syncState.tentarNovamenteSincronizacao).toHaveBeenCalledTimes(1);
  });

  it("referência nova com conteúdo idêntico: lista inteira estável (bailout em cascata)", () => {
    syncState.categorias = [CATEGORY];
    syncState.itens = [makeItem("a")];
    syncState.historico = [makeHistory("2026-08")];

    const { result, rerender } = renderHook(() => useListaDeCompras());
    const first = result.current;

    // Pior caso de ruído: provedor emite NOVAS referências com conteúdo igual.
    syncState.itens = [makeItem("a")];
    syncState.historico = [makeHistory("2026-08")];
    rerender();

    expect(result.current).toBe(first);
    expect(result.current.itens).toBe(first.itens);
    expect(result.current.categorias).toBe(first.categorias);
    expect(result.current.historico).toBe(first.historico);
    expect(result.current.estatisticas).toBe(first.estatisticas);
    expect(result.current.itensPorCategoria).toBe(first.itensPorCategoria);
    expect(result.current.relatoriosPorCategoria).toBe(first.relatoriosPorCategoria);
  });

  it("mudança real (qty): items e stats mudam, handlers permanecem estáveis", () => {
    syncState.categorias = [CATEGORY];
    syncState.itens = [makeItem("a", { qty: 1, price: 5, totalPrice: 5 })];

    const { result, rerender } = renderHook(() => useListaDeCompras());
    const first = result.current;

    syncState.itens = [makeItem("a", { qty: 2, price: 5, totalPrice: 10 })];
    rerender();

    expect(result.current.itens).not.toBe(first.itens);
    expect(result.current.itens[0].qty).toBe(2);
    expect(result.current.estatisticas).not.toBe(first.estatisticas);
    expect(result.current.estatisticas.projected).toBe(10);
    expect(result.current.itensPorCategoria).not.toBe(first.itensPorCategoria);

    expect(result.current.adicionarItem).toBe(first.adicionarItem);
    expect(result.current.alternarComprado).toBe(first.alternarComprado);
    expect(result.current.atualizarQuantidade).toBe(first.atualizarQuantidade);
    expect(result.current.removerItem).toBe(first.removerItem);
    expect(result.current.definirCategoriaDoItem).toBe(first.definirCategoriaDoItem);
    expect(result.current.nomeDeExibicao).toBe(first.nomeDeExibicao);
    expect(result.current.idDaSala).toBe(first.idDaSala);
  });

  it("fim de sessão esquece a sala encerrada no índice e repassa o motivo", () => {
    const aoEncerrar = vi.fn();
    renderHook(() => useListaDeCompras({ onSessionEnd: aoEncerrar }));

    expect(capturado.onSessionEnd).toBeTypeOf("function");

    act(() => {
      capturado.onSessionEnd?.("owner_deleted");
    });

    // A sala encerrada não pode voltar na tela de iniciação nem no seletor.
    expect(aoEncerrar).toHaveBeenCalledWith("owner_deleted");
    expect(indice.esquecer).toHaveBeenCalledWith("ROOM");
  });

  it("status de item muda (bought): stats.pending/spent refletem, demais refs estáveis", () => {
    syncState.categorias = [CATEGORY];
    syncState.itens = [makeItem("a", { status: "pending", price: 5, totalPrice: 5 })];

    const { result, rerender } = renderHook(() => useListaDeCompras());
    const first = result.current;

    syncState.itens = [makeItem("a", { status: "bought", price: 5, totalPrice: 5 })];
    rerender();

    expect(result.current.estatisticas.pending).toBe(0);
    expect(result.current.estatisticas.bought).toBe(1);
    expect(result.current.estatisticas.spent).toBe(5);
    expect(result.current.adicionarItem).toBe(first.adicionarItem);
  });

  it("troca de sala: categoriasCustomizadas e preferências locais são ZERADOS (sem vazamento entre sessões)", () => {
    // Sala ROOM com categorias customizadas sincronizadas do Firestore.
    syncState.categoriasCustomizadas = { "arroz": "mercado" };
    syncState.categorias = [CATEGORY];
    syncState.itens = [makeItem("a")];

    const { result, rerender } = renderHook(() => useListaDeCompras());
    expect(result.current.categoriasCustomizadas).toEqual({ "arroz": "mercado" });

    // Usuário entra na sala ROOM-2: o Firestore da sala nova NÃO tem nada custom.
    roomMgmt.idDaSala = "ROOM-2";
    syncState.categoriasCustomizadas = {};
    syncState.categorias = [CATEGORY];
    syncState.itens = [];
    rerender();

    // Sem o efeito de reset, o estado local da sala anterior persistiria — regressão.
    expect(result.current.categoriasCustomizadas).toEqual({});
    expect(result.current.preferenciasDeCategorizacao).toBeNull();
    expect(result.current.itens).toEqual([]);

    // Troca para ROOM-3 (que TEM categorias custom): re-sincroniza do Firestore
    // da sala nova — o estado local não fica travado na sala anterior.
    roomMgmt.idDaSala = "ROOM-3";
    syncState.categoriasCustomizadas = { "leite": "laticinios" };
    rerender();
    expect(result.current.categoriasCustomizadas).toEqual({ "leite": "laticinios" });
  });

  it("metadados mudam (nomeDoDonoDaSala): identidade do hook muda, MAS refs de dados permanecem", () => {
    syncState.categorias = [CATEGORY];
    syncState.itens = [makeItem("a", { price: 5, totalPrice: 5 })];
    syncState.historico = [makeHistory("2026-08")];

    const { result, rerender } = renderHook(() => useListaDeCompras());
    const first = result.current;

    syncState.nomeDoDonoDaSala = "Outro Usuário";
    rerender();

    expect(result.current).not.toBe(first);
    expect(result.current.itens).toBe(first.itens);
    expect(result.current.categorias).toBe(first.categorias);
    expect(result.current.historico).toBe(first.historico);
    expect(result.current.estatisticas).toBe(first.estatisticas);
    expect(result.current.itensPorCategoria).toBe(first.itensPorCategoria);
    expect(result.current.adicionarItem).toBe(first.adicionarItem);
  });
});


it('aguarda a autenticação antes de apresentar os comandos de sala', () => {
  authState.loading = true;
  const { result, rerender } = renderHook(() => useListaDeCompras());
  expect(result.current.estaInicializando).toBe(true);
  authState.loading = false;
  rerender();
  expect(result.current.estaInicializando).toBe(false);
});
