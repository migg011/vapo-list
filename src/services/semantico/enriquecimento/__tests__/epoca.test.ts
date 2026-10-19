/**
 * Fluxo 5 — Época de enriquecimento (editVersion) no writeback.
 *
 * A trava de época torna a proteção "late async mutation" estruturalmente ativa:
 * o agendador captura o estado do item ANTES da IA; o writeback compara com o
 * estado ATUAL. Edição manual após o agendamento → previsão tardia descartada.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Item } from "@/types";
import type { EntradaDoDicionarioSemantico } from "@/services/semantico/tipos";

vi.mock("@/lib/firebase", () => ({ db: "db-mock", getDb: () => "db-mock" }));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  updateDoc: vi.fn(async () => {}),
}));

const writeThroughSpy = vi.fn();
vi.mock("@/services/offline/writeThrough", () => ({
  writeThrough: (...args: unknown[]) => {
    writeThroughSpy(...args);
    return Promise.resolve({ kind: "direct" });
  },
}));

import {
  capturarEpocaDeEnriquecimento,
  obterEpocaDeEnriquecimento,
  limparEpocasDeEnriquecimento,
} from "../epoca";
import { enriquecerItemDoDicionario } from "../gravacaoDeRetorno";

const LIST_ID = "LISTA-1";

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-1",
    name: "LEITE INTEGRAL 1L",
    categoryId: "default",
    qty: 3,
    price: 5.5,
    totalPrice: 10, // financeiramente NÃO resolvido (3×5.5 = 16.5) → guard de monotonia não bloqueia
    status: "pending",
    createdAt: 1000,
    authorityVersion: 1,
    semanticVersion: 0,
    editVersion: 0,
    ...overrides,
  };
}

function makeEntry(): EntradaDoDicionarioSemantico {
  return {
    canonicalFingerprint: "fp-leite-integral-1l",
    canonicalName: "LEITE INTEGRAL 1L",
    displayName: "Leite Integral 1L",
    categoryId: "laticinios",
    categoryLabel: "Laticínios",
    confidence: { level: "high" as const, score: 0.95 },
    source: "heuristic",
    reviewed: true,
    normalizerVersion: "1.0",
    updatedAt: Date.now(),
  };
}

beforeEach(() => {
  limparEpocasDeEnriquecimento();
  writeThroughSpy.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Fluxo 5 — trava de época (editVersion) no writeback", () => {
  it("captura a época com snapshot financeiro e TTL de 10 minutos", () => {
    const item = makeItem();
    const epoch = capturarEpocaDeEnriquecimento("fp-x", item);

    expect(epoch.editVersion).toBe(0);
    expect(epoch.financialSnapshot).toEqual({ qty: 3, price: 5.5, totalPrice: 10 });
    expect(obterEpocaDeEnriquecimento("fp-x")).toBe(epoch);

    // TTL expirado → época descartada.
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    expect(obterEpocaDeEnriquecimento("fp-x")).toBeUndefined();
  });

  it("edição manual após o agendamento: writeback descarta com stale_manual_edit", async () => {
    const item = makeItem();
    capturarEpocaDeEnriquecimento("fp-leite-integral-1l", item);

    // Usuário edita o preço DEPOIS do agendamento (editVersion 0 → 2).
    const itemNow = makeItem({ editVersion: 2, price: 50, totalPrice: 150 });

    const result = await enriquecerItemDoDicionario(itemNow, makeEntry(), LIST_ID);

    expect(result).toEqual({ applied: false, reason: "stale_manual_edit" });
    expect(writeThroughSpy).not.toHaveBeenCalled();
  });

  it("sem edição manual: writeback aplica, sem NENHUM campo financeiro no payload", async () => {
    const item = makeItem();
    capturarEpocaDeEnriquecimento("fp-leite-integral-1l", item);

    const result = await enriquecerItemDoDicionario(item, makeEntry(), LIST_ID);

    expect(result.applied).toBe(true);
    expect(writeThroughSpy).toHaveBeenCalledTimes(1);

    const [path, operation, payload] = writeThroughSpy.mock.calls[0] as [string, string, Record<string, unknown>];
    expect(path).toBe(`salas/${LIST_ID}/items/item-1`);
    expect(operation).toBe("updateDoc");
    expect(payload.displayName).toBe("Leite Integral 1L");
    expect(payload.categoryId).toBe("laticinios");
    expect(payload.semanticVersion).toBe(1);
    // Invariante de autoridade: pipeline semântico NUNCA escreve valores monetários.
    for (const fin of ["qty", "price", "totalPrice", "subtotal"]) {
      expect(payload[fin]).toBeUndefined();
    }
  });

  it("sem época capturada (fallback): contexto atual ainda protege o writeback", async () => {
    const item = makeItem();

    const result = await enriquecerItemDoDicionario(item, makeEntry(), LIST_ID);

    expect(result.applied).toBe(true);
    expect(writeThroughSpy).toHaveBeenCalledTimes(1);
  });
});
