/**
 * Fluxo 3 — useGestaoDeCategorias: reassign atômico no removerCategoria,
 * adicionarCategoria case-insensitive e definirCategoriaDoItem com updater funcional.
 *
 * Mocks na fronteira (firebase/firestore, escreverNoFirestore, toasts, prefs);
 * lógica de derivação (chaveDeCategoria, CATEGORIAS_PADRAO) é REAL.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { Item, Categoria } from "@/tipos";

const writeThroughSpy = vi.hoisted(() => vi.fn());
const touchRoomSpy = vi.hoisted(() => vi.fn());
const batchOps = vi.hoisted(() => ({ committed: [] as unknown[] }));
const recordPreferenceSpy = vi.hoisted(() => vi.fn());

vi.mock("@/biblioteca/firebase", () => ({ db: "db-mock" }));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  setDoc: vi.fn(async () => {}),
  updateDoc: vi.fn(async () => {}),
  serverTimestamp: () => "SERVER_TS",
}));

vi.mock("@/servicos/foraLinha/escritaNoFirestore", () => ({
  escreverNoFirestore: (configuracao: unknown) => {
    writeThroughSpy(configuracao);
    const { escritaDireta } = configuracao as {
      escritaDireta?: () => Promise<void>;
    };
    if (typeof escritaDireta === "function") {
      return escritaDireta().then(() => ({ kind: "direct" }));
    }
    return Promise.resolve({ kind: "direct" });
  },
}));

vi.mock("@/servicos/salas/atividadeDaSala", () => ({ marcarSalaAtiva: touchRoomSpy }));

vi.mock("@/biblioteca/utilitariosDeLote", () => ({
  executarLoteEmPartes: vi.fn(async (_db: unknown, batch: unknown[]) => {
    batchOps.committed.push(...batch);
  }),
}));

vi.mock("@/ganchos/itens/usePreferenciasDoUsuario", () => ({
  usePreferenciasDoUsuario: () => ({
    recordPreference: recordPreferenceSpy,
    redefinirPreferencias: vi.fn(),
  }),
}));

import { useGestaoDeCategorias } from "../useGestaoDeCategorias";
import { chaveDeCategoria } from "@/servicos/categorizacao/chaveDeCategoria";

const SALA = "LISTA-1";

// "padaria" é uma categoria CUSTOM (não está em CATEGORIAS_PADRAO);
// "hortifruti" é uma categoria DEFAULT de verdade.
const CATEGORIES: Categoria[] = [
  { id: "mercado", name: "Mercado", color: "#f00" },
  { id: "padaria", name: "Padaria", color: "#0f0" },
];

function makeItem(id: string, categoryId: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    name: `Item ${id}`,
    categoryId,
    qty: 1,
    status: "pending",
    createdAt: 1000,
    authorityVersion: 1,
    ...overrides,
  };
}

const setup = (items: Item[], categories: Categoria[], categoriasCustomizadas: Record<string, string> = {}) => {
  const onSetCustomCategories = vi.fn((updater) => {
    if (typeof updater === "function") {
      categoriasCustomizadas = updater(categoriasCustomizadas);
    } else {
      categoriasCustomizadas = { ...updater };
    }
  });
  const { result } = renderHook(() =>
    useGestaoDeCategorias({
      items,
      categories,
      categoriasCustomizadas,
      preferenciasDeCategorizacao: null,
      idDaSala: SALA,
      ready: true,
      onSetCustomCategories,
      onSetPreferences: vi.fn(),
    }),
  );
  return { result, onSetCustomCategories, getCustomCategories: () => categoriasCustomizadas };
};

beforeEach(() => {
  writeThroughSpy.mockClear();
  touchRoomSpy.mockClear();
  batchOps.committed.length = 0;
  recordPreferenceSpy.mockClear();
});

describe("Fluxo 3 — useGestaoDeCategorias", () => {
  it("removerCategoria reatribui TODOS os órfãos a 'outros' no mesmo lote (writeBatch)", async () => {
    const items = [
      makeItem("itA", "padaria", { editVersion: 2 }),
      makeItem("itB", "padaria", { editVersion: 0 }),
      makeItem("itC", "mercado"),
    ];
    const { result } = setup(items, CATEGORIES);

    await act(async () => {
      result.current.removerCategoria("padaria");
      await Promise.resolve();
    });

    expect(writeThroughSpy).toHaveBeenCalledTimes(1);
    const { caminho, operacao, dados } = writeThroughSpy.mock.calls[0][0] as {
      caminho: string;
      operacao: string;
      dados: Array<{ type: string; path: string; data: Record<string, unknown> }>;
    };
    expect(caminho).toBe(`salas/${SALA}`);
    expect(operacao).toBe("writeBatch");

    // Primeiro op: remoção da categoria do doc da sala.
    expect(dados[0]).toEqual({
      type: "update",
      path: `salas/${SALA}`,
      data: { categories: CATEGORIES.filter((c) => c.id !== "padaria") },
    });

    // Reassign: TODOS os itens órfãos apontam para 'outros' com editVersion + 1.
    const orphanOps = dados.slice(1);
    expect(orphanOps).toHaveLength(2);
    const byPath = Object.fromEntries(orphanOps.map((op) => [op.path, op.data]));
    expect(byPath[`salas/${SALA}/itens/itA`].categoryId).toBe("outros");
    expect(byPath[`salas/${SALA}/itens/itA`].editVersion).toBe(3);
    expect(byPath[`salas/${SALA}/itens/itB`].categoryId).toBe("outros");
    expect(byPath[`salas/${SALA}/itens/itB`].editVersion).toBe(1);
    // Item de outra categoria: intocado.
    expect(orphanOps.some((op) => op.path.includes("itC"))).toBe(false);

    // O batch direto (online) reflete as MESMAS operações atômicas.
    expect(batchOps.committed.length).toBeGreaterThan(0);
  });

  it("removerCategoria em categoria DEFAULT: no-op (nunca enfileira)", () => {
    const items = [makeItem("itA", "hortifruti")];
    const { result } = setup(items, CATEGORIES);

    act(() => {
      result.current.removerCategoria("hortifruti");
    });

    expect(writeThroughSpy).not.toHaveBeenCalled();
  });

  it("adicionarCategoria case-insensitive: 'Padaria' com 'padaria' já existente → mesmo id, sem write", () => {
    const { result } = setup([], CATEGORIES);

    const id = result.current.adicionarCategoria("Padaria");

    expect(id).toBe("padaria");
    expect(writeThroughSpy).not.toHaveBeenCalled();
  });

  it("adicionarCategoria com nome igual a uma categoria existente (id diferente) reutiliza a existente", () => {
    const comFrios: Categoria[] = [
      ...CATEGORIES,
      { id: "laticinios", name: "Frios", color: "#42A5F5" },
    ];
    const { result } = setup([], comFrios);

    const id = result.current.adicionarCategoria("Frios");

    expect(id).toBe("laticinios");
    expect(writeThroughSpy).not.toHaveBeenCalled();
  });

  it("adicionarCategoria nova categoria: id slug-normalizado + writeThrough setDoc", () => {
    const { result } = setup([], CATEGORIES);

    const id = result.current.adicionarCategoria("Adega de Bebidas");

    expect(id).toBe("adega-de-bebidas");
    expect(writeThroughSpy).toHaveBeenCalledTimes(1);
    const { caminho, operacao, dados } = writeThroughSpy.mock.calls[0][0] as {
      caminho: string;
      operacao: string;
      dados: { categories: Categoria[] };
    };
    expect(caminho).toBe(`salas/${SALA}`);
    expect(operacao).toBe("setDoc");
    expect(dados.categories).toHaveLength(CATEGORIES.length + 1);
    expect(dados.categories.some((c) => c.id === "adega-de-bebidas")).toBe(true);
  });

  it("definirCategoriaDoItem usa UPDATER FUNCIONAL (nunca lê estado stale do closure)", () => {
    const items = [makeItem("itA", "mercado", { editVersion: 4 })];
    const { result, onSetCustomCategories, getCustomCategories } = setup(items, CATEGORIES);

    act(() => {
      result.current.definirCategoriaDoItem("itA", "padaria");
    });

    // O callback recebe uma FUNÇÃO; aplicada sobre qualquer estado anterior,
    // ela preserva as demais chaves e sobrescreve APENAS a do item.
    expect(onSetCustomCategories).toHaveBeenCalledTimes(1);
    const updater = onSetCustomCategories.mock.calls[0][0] as (prev: Record<string, string>) => Record<string, string>;
    const key = chaveDeCategoria("Item itA"); // "item ita" — chave real de derivação
    const next = updater({ [key]: "mercado", "outro": "bebidas" });
    expect(next[key]).toBe("padaria");
    expect(next["outro"]).toBe("bebidas");
    expect(getCustomCategories()[key]).toBe("padaria");

    // escreverNoFirestore carrega categoryId + editVersion incrementado.
    const { operacao, dados } = writeThroughSpy.mock.calls[0][0] as {
      operacao: string;
      dados: Array<{ data: Record<string, unknown> }>;
    };
    expect(operacao).toBe("writeBatch");
    const itemOp = dados.find((op) => op.data?.categoryId !== undefined)!;
    expect(itemOp.data.categoryId).toBe("padaria");
    expect(itemOp.data.editVersion).toBe(5);
  });
});
