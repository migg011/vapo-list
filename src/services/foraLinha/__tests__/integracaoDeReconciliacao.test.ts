import { describe, it, expect, beforeEach, vi } from "vitest";

const mockDoc = vi.hoisted(() => vi.fn((...args: unknown[]) => ({ _path: args })));
const mockGetDoc = vi.hoisted(() => vi.fn());
vi.mock("firebase/firestore", () => ({
  doc: mockDoc,
  getDoc: mockGetDoc,
  updateDoc: vi.fn(),
  type: { DocumentData: Object },
}));
vi.mock("@/biblioteca/firebase", () => ({
  db: "db-mock",
}));

import { detectarEReconciliar, limparEstadoDeSincronizacao, obterEstadoDeSincronizacao, obterMetricasDeConflito, limparMetricasDeConflito } from "../reconciliacao";

function makeSnap(exists: boolean, data: Record<string, unknown> = {}) {
  return {
    exists: () => exists,
    data: () => data,
  };
}

describe("reconciliation integration — detectAndReconcile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    limparEstadoDeSincronizacao("salas/test/items/item-1");
    limparMetricasDeConflito();
  });

  it("1. authorityVersion stale: skip quando queuedAv <= serverAv", async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap(true, { authorityVersion: 5, updatedAt: 100 }),
    );

    const result = await detectarEReconciliar(
      "salas/list-1/items/item-1",
      50,
      ["name"],
      false,
      3,
    );

    expect(result.action).toBe("skip");
    expect(result.reason).toContain("authorityVersion_stale");
    expect(result.reason).toContain("queued=3");
    expect(result.reason).toContain("server=5");
    expect(obterEstadoDeSincronizacao("salas/list-1/items/item-1")).toBe("reconciled");
  });

  it("2. authorityVersion equal: skip quando queuedAv === serverAv", async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap(true, { authorityVersion: 5, updatedAt: 100 }),
    );

    const result = await detectarEReconciliar(
      "salas/list-1/items/item-1",
      50,
      ["name"],
      false,
      5,
    );

    expect(result.action).toBe("skip");
    expect(result.reason).toContain("authorityVersion_stale:queued=5<=server=5");
  });

  it("3. authorityVersion maior: escreve quando queuedAv > serverAv", async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap(true, { authorityVersion: 3, updatedAt: 100 }),
    );

    const result = await detectarEReconciliar(
      "salas/list-1/items/item-1",
      200,
      ["name"],
      false,
      5,
    );

    expect(result.action).toBe("write");
    expect(result.reason).toBe("no_conflict");
  });

  it("4. sem queuedAuthorityVersion: usa a verificação por timestamp (não conflita)", async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap(true, { authorityVersion: 0, updatedAt: 100 }),
    );

    const result = await detectarEReconciliar(
      "salas/list-1/items/item-1",
      200,
      ["name"],
      false,
    );

    expect(result.action).toBe("write");
    expect(result.reason).toBe("no_conflict");
  });

  it("5. documento não existe: escreve (document_created_while_offline)", async () => {
    mockGetDoc.mockResolvedValue(makeSnap(false));

    const result = await detectarEReconciliar(
      "salas/list-1/items/item-1",
      50,
      ["name"],
      false,
    );

    expect(result.action).toBe("write");
    expect(result.reason).toBe("document_created_while_offline");
  });

  it("6. delete em documento ja deletado: skip", async () => {
    mockGetDoc.mockResolvedValue(makeSnap(false));

    const result = await detectarEReconciliar(
      "salas/list-1/items/item-1",
      50,
      [],
      true,
    );

    expect(result.action).toBe("skip");
    expect(result.reason).toBe("document_already_deleted");
  });

  it("7. campos conflitam: LWW conflict", async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap(true, { name: "novo", authorityVersion: 0, updatedAt: 200 }),
    );

    const result = await detectarEReconciliar(
      "salas/list-1/items/item-1",
      50,
      ["name", "qty"],
      false,
    );

    expect(result.action).toBe("write");
    expect(result.reason).toContain("lww_conflict");
    expect(result.reason).toContain("name");
    expect(obterEstadoDeSincronizacao("salas/list-1/items/item-1")).toBe("divergent");
  });

  it("8. campos nao conflitam: field_compatible_no_overlap", async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap(true, { name: "novo", authorityVersion: 0, updatedAt: 200 }),
    );

    const result = await detectarEReconciliar(
      "salas/list-1/items/item-1",
      50,
      ["qty", "price"],
      false,
    );

    expect(result.action).toBe("write");
    expect(result.reason).toBe("field_compatible_no_overlap");
  });

  it("9. conflict metrics sao rastreadas corretamente", async () => {
    const m1 = obterMetricasDeConflito();
    expect(m1.total).toBe(0);

    mockGetDoc.mockResolvedValue(
      makeSnap(true, { authorityVersion: 5, updatedAt: 100 }),
    );
    await detectarEReconciliar("salas/list-1/items/item-1", 50, ["name"], false, 3);

    const m2 = obterMetricasDeConflito();
    expect(m2.total).toBe(1);
  });

  it("10. authorityVersion stale nao conta como LWW no conflictMetrics", async () => {
    mockGetDoc.mockResolvedValue(
      makeSnap(true, { authorityVersion: 5, updatedAt: 100 }),
    );
    await detectarEReconciliar("salas/list-1/items/item-1", 50, ["name"], false, 3);

    const m = obterMetricasDeConflito();
    expect(m.lww).toBe(0);
  });
});
