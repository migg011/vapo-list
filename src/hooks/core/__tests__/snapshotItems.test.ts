import { describe, it, expect } from "vitest";
import {
  areItemFieldsEqual,
  areHistoryRecordsEqual,
  areRecordsEqual,
  arePreferencesEqual,
  mapSnapshotItem,
  stabilizeIdentical,
} from "../snapshotItems";
import type { Item, HistoryRecord } from "@/types";

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "a",
    name: "Arroz",
    categoryId: "mercado",
    qty: 1,
    status: "pending",
    createdAt: 1000,
    ...overrides,
  };
}

describe("areItemFieldsEqual", () => {
  it("true quando todos os campos mapeados são iguais", () => {
    expect(areItemFieldsEqual(makeItem(), makeItem())).toBe(true);
  });

  it("compara createdAt como NUMBER puro (invariante: estado sempre numérico)", () => {
    const a = makeItem({ createdAt: 5000 });
    const b = makeItem({ createdAt: 5000 });
    expect(areItemFieldsEqual(a, b)).toBe(true);
  });

  it("false quando createdAt difere", () => {
    const a = makeItem({ createdAt: 5000 });
    const b = makeItem({ createdAt: 6000 });
    expect(areItemFieldsEqual(a, b)).toBe(false);
  });

  it("trata undefined/null de price e totalPrice como equivalentes", () => {
    const a = makeItem({ price: null as unknown as undefined, totalPrice: null as unknown as undefined });
    const b = makeItem({ price: undefined, totalPrice: undefined });
    expect(areItemFieldsEqual(a, b)).toBe(true);
  });

  it("false em cada campo de negócio", () => {
    expect(areItemFieldsEqual(makeItem({ name: "X" }), makeItem())).toBe(false);
    expect(areItemFieldsEqual(makeItem({ categoryId: "X" }), makeItem())).toBe(false);
    expect(areItemFieldsEqual(makeItem({ qty: 2 }), makeItem())).toBe(false);
    expect(areItemFieldsEqual(makeItem({ status: "bought" }), makeItem())).toBe(false);
    expect(areItemFieldsEqual(makeItem({ price: 5 }), makeItem())).toBe(false);
    expect(areItemFieldsEqual(makeItem({ totalPrice: 10 }), makeItem())).toBe(false);
    expect(areItemFieldsEqual(makeItem({ authorityVersion: 2 }), makeItem())).toBe(false);
    expect(areItemFieldsEqual(makeItem({ originId: "tab-1" }), makeItem())).toBe(false);
  });

  it("ignora campos fora do mapeamento (semanticVersion, canonicalName...)", () => {
    const a = makeItem({ semanticVersion: 3, canonicalName: "Arroz" });
    const b = makeItem({ semanticVersion: 4, canonicalName: "Arroz" });
    expect(areItemFieldsEqual(a, b)).toBe(true);
  });
});

describe("stabilizeIdentical", () => {
  it("emissão idêntica: retorna o array anterior e changed=false", () => {
    const previous = [makeItem({ id: "a" }), makeItem({ id: "b", name: "Feijão" })];
    const candidates = [makeItem({ id: "a" }), makeItem({ id: "b", name: "Feijão" })];
    const result = stabilizeIdentical(previous, candidates, areItemFieldsEqual);
    expect(result.changed).toBe(false);
    expect(result.items).toBe(previous);
  });

  it("mudança pontual: só o item alterado ganha nova referência", () => {
    const previous = [makeItem({ id: "a" }), makeItem({ id: "b", name: "Feijão" })];
    const candidates = [makeItem({ id: "a" }), makeItem({ id: "b", name: "Feijão", qty: 3 })];
    const result = stabilizeIdentical(previous, candidates, areItemFieldsEqual);
    expect(result.changed).toBe(true);
    expect(result.items[0]).toBe(previous[0]);
    expect(result.items[1]).not.toBe(previous[1]);
  });

  it("tamanhos diferentes: sempre changed", () => {
    const previous = [makeItem({ id: "a" })];
    const candidates = [makeItem({ id: "a" }), makeItem({ id: "b", name: "Feijão" })];
    expect(stabilizeIdentical(previous, candidates, areItemFieldsEqual).changed).toBe(true);
  });

  it("item removido no meio: changed e refs preservadas dos inalterados", () => {
    const previous = [makeItem({ id: "a" }), makeItem({ id: "b", name: "Feijão" }), makeItem({ id: "c", name: "Café" })];
    const candidates = [makeItem({ id: "a" }), makeItem({ id: "c", name: "Café" })];
    const result = stabilizeIdentical(previous, candidates, areItemFieldsEqual);
    expect(result.changed).toBe(true);
    expect(result.items[0]).toBe(previous[0]);
  });

  it("item adicionado no meio: changed; prefixo preservado, cauda desloca de índice (trade-off O(N))", () => {
    const previous = [makeItem({ id: "a" }), makeItem({ id: "c", name: "Café" })];
    const candidates = [makeItem({ id: "a" }), makeItem({ id: "b", name: "Feijão" }), makeItem({ id: "c", name: "Café" })];
    const result = stabilizeIdentical(previous, candidates, areItemFieldsEqual);
    expect(result.changed).toBe(true);
    expect(result.items[0]).toBe(previous[0]);
    expect(result.items[2]).not.toBe(previous[1]);
  });

  it("ordem trocada (createdAt): changed", () => {
    const previous = [makeItem({ id: "a", createdAt: 1000 }), makeItem({ id: "b", createdAt: 2000 })];
    const candidates = [makeItem({ id: "b", createdAt: 2000 }), makeItem({ id: "a", createdAt: 1000 })];
    const result = stabilizeIdentical(previous, candidates, areItemFieldsEqual);
    expect(result.changed).toBe(true);
  });
});

describe("mapSnapshotItem", () => {
  it("aplica fallbacks e LEGACY_CATEGORY_MAP", () => {
    const item = mapSnapshotItem("x", { categoryId: "hortifruti" });
    expect(item.id).toBe("x");
    expect(item.name).toBe("");
    expect(item.qty).toBe(1);
    expect(item.status).toBe("pending");
    expect(typeof item.createdAt).toBe("number");
    expect(item.price).toBeUndefined();
    expect(item.totalPrice).toBeUndefined();
    expect(item.authorityVersion).toBeUndefined();
  });

  it("normaliza null de price/totalPrice para undefined", () => {
    const item = mapSnapshotItem("x", { price: null, totalPrice: null });
    expect(item.price).toBeUndefined();
    expect(item.totalPrice).toBeUndefined();
  });

  it("SANEAMENTO NA INGESTÃO: createdAt heterogêneo vira number puro", () => {
    const ts = { seconds: 1700000000, nanoseconds: 500000000 };
    const date = new Date(1700000000500);
    const viaToMillis = { toMillis: () => 1700000000500 };

    expect(mapSnapshotItem("a", { createdAt: ts as unknown as number }).createdAt).toBe(1700000000500);
    expect(mapSnapshotItem("b", { createdAt: date as unknown as number }).createdAt).toBe(1700000000500);
    expect(mapSnapshotItem("c", { createdAt: viaToMillis as unknown as number }).createdAt).toBe(1700000000500);
    expect(mapSnapshotItem("d", { createdAt: "2024-01-01T00:00:00Z" as unknown as number }).createdAt).toBe(1704067200000);
    // Ausente → fallback Date.now() (nunca Timestamp/POJO no estado).
    expect(typeof mapSnapshotItem("e", {}).createdAt).toBe("number");
  });

  it("preserva valores presentes", () => {
    const item = mapSnapshotItem("x", {
      name: "Arroz",
      qty: 4,
      price: 12.5,
      totalPrice: 50,
      authorityVersion: 9,
      originId: "tab-1",
      createdAt: 1234,
    });
    expect(item.name).toBe("Arroz");
    expect(item.qty).toBe(4);
    expect(item.price).toBe(12.5);
    expect(item.totalPrice).toBe(50);
    expect(item.authorityVersion).toBe(9);
    expect(item.originId).toBe("tab-1");
    expect(item.createdAt).toBe(1234);
  });
});

describe("areHistoryRecordsEqual", () => {
  function makeRecord(overrides: Partial<HistoryRecord> = {}): HistoryRecord {
    return {
      id: "2026-01",
      monthName: "janeiro de 2026",
      finalizedAt: 100,
      totalSpent: 10,
      totalProjected: 20,
      itemsCount: 1,
      items: [{ id: "i1", name: "Arroz", qty: 1, price: 10, status: "bought", categoryId: "mercado" }],
      categoryTotals: {},
      ...overrides,
    };
  }

  it("true quando idênticos (mesma ref de items)", () => {
    const r = makeRecord();
    expect(areHistoryRecordsEqual(r, { ...r })).toBe(true);
  });

  it("compara conteúdo de items mesmo com refs diferentes", () => {
    const a = makeRecord();
    const b = makeRecord();
    b.items = [{ ...a.items[0] }];
    expect(areHistoryRecordsEqual(a, b)).toBe(true);
  });

  it("false quando itens congelados diferem", () => {
    const a = makeRecord();
    const b = makeRecord();
    b.items = [{ id: "i1", name: "Arroz", qty: 2, price: 10, status: "bought", categoryId: "mercado" }];
    expect(areHistoryRecordsEqual(a, b)).toBe(false);
  });

  it("false em campos escalares", () => {
    const base = makeRecord();
    expect(areHistoryRecordsEqual(base, makeRecord({ totalSpent: 99 }))).toBe(false);
    expect(areHistoryRecordsEqual(base, makeRecord({ id: "2026-02" }))).toBe(false);
    expect(areHistoryRecordsEqual(base, makeRecord({ finalizedAt: 200 }))).toBe(false);
  });
});

describe("areRecordsEqual / arePreferencesEqual", () => {
  it("maps de string iguais/diferentes", () => {
    expect(areRecordsEqual({ a: "1" }, { a: "1" })).toBe(true);
    expect(areRecordsEqual({ a: "1" }, { a: "2" })).toBe(false);
    expect(areRecordsEqual({ a: "1" }, { a: "1", b: "2" })).toBe(false);
    expect(areRecordsEqual(null, null)).toBe(true);
    expect(areRecordsEqual(undefined, undefined)).toBe(true);
    expect(areRecordsEqual({ a: "1" }, undefined)).toBe(false);
  });

  it("preferências idênticas por valor", () => {
    const a = { defaultCategory: "mercado", enabled: true };
    const b = { defaultCategory: "mercado", enabled: true };
    const c = { defaultCategory: "outros", enabled: true };
    expect(arePreferencesEqual(a, b)).toBe(true);
    expect(arePreferencesEqual(a, c)).toBe(false);
    expect(arePreferencesEqual(null, null)).toBe(true);
    expect(arePreferencesEqual(a, null)).toBe(false);
  });
});
