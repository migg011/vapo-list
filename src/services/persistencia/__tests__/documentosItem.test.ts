import { describe, it, expect } from "vitest";
import { itemDoDocumento } from "../documentosItem";

describe("itemDoDocumento", () => {
  it("aplica fallbacks e MAPEAMENTO_DE_CATEGORIAS_LEGADO", () => {
    const item = itemDoDocumento("x", { categoryId: "hortifruti" });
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
    const item = itemDoDocumento("x", { price: null, totalPrice: null });
    expect(item.price).toBeUndefined();
    expect(item.totalPrice).toBeUndefined();
  });

  it("SANEAMENTO NA INGESTÃO: createdAt heterogêneo vira number puro", () => {
    const ts = { seconds: 1700000000, nanoseconds: 500000000 };
    const date = new Date(1700000000500);
    const viaToMillis = { toMillis: () => 1700000000500 };

    expect(itemDoDocumento("a", { createdAt: ts as unknown as number }).createdAt).toBe(1700000000500);
    expect(itemDoDocumento("b", { createdAt: date as unknown as number }).createdAt).toBe(1700000000500);
    expect(itemDoDocumento("c", { createdAt: viaToMillis as unknown as number }).createdAt).toBe(1700000000500);
    expect(itemDoDocumento("d", { createdAt: "2024-01-01T00:00:00Z" as unknown as number }).createdAt).toBe(1704067200000);
    // Ausente → fallback Date.now() (nunca Timestamp/POJO no estado).
    expect(typeof itemDoDocumento("e", {}).createdAt).toBe("number");
  });

  it("preserva valores presentes", () => {
    const item = itemDoDocumento("x", {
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
