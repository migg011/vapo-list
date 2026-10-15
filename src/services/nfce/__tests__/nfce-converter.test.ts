import { describe, it, expect } from "vitest";
import { convertNFCeItems } from "@/services/nfce/convertNFCeItems";
import type { NFCeProduct } from "@/services/nfce/types";

function makeItem(overrides: Partial<NFCeProduct> = {}): NFCeProduct {
  return {
    name: "ARROZ BRANCO 5KG",
    qty: 1,
    price: 25.9,
    ...overrides,
  };
}

describe("convertNFCeItems", () => {
  it("converts a single NFCeProduct to ParsedItem", async () => {
    const items = await convertNFCeItems([makeItem()]);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("Arroz Branco 5 kg");
    expect(items[0].qty).toBe(1);
    expect(items[0].price).toBeCloseTo(25.9);
    expect(typeof items[0].categoryId).toBe("string");
  });

  it("normalizes names to Title Case", async () => {
    const items = await convertNFCeItems([makeItem({ name: "LEITE INTEGRAL 1L" })]);
    expect(items[0].name).toBe("Leite Integral 1 l");
  });

  it("deduplicates same normalized name", async () => {
    const items = await convertNFCeItems([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "Arroz Branco 5kg" }),
    ]);
    expect(items).toHaveLength(1);
  });

  it("deduplicates names differing only in punctuation", async () => {
    const items = await convertNFCeItems([
      makeItem({ name: "CAFÉ 500G" }),
      makeItem({ name: "CAFÉ  500G" }),
    ]);
    expect(items).toHaveLength(1);
  });

  it("skips items with name too short", async () => {
    expect(await convertNFCeItems([makeItem({ name: "A" })])).toHaveLength(0);
  });

  it("skips items with empty name after normalization", async () => {
    expect(await convertNFCeItems([makeItem({ name: "   " })])).toHaveLength(0);
  });

  it("filters out price > PRECO_MAXIMO (9999.99)", async () => {
    expect(await convertNFCeItems([makeItem({ price: 100000 })])).toHaveLength(0);
  });

  it("filters out qty > QUANTIDADE_MAXIMA (999)", async () => {
    expect(await convertNFCeItems([makeItem({ qty: 5000 })])).toHaveLength(0);
  });

  it("handles items without price", async () => {
    const items = await convertNFCeItems([makeItem({ price: undefined })]);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBeUndefined();
  });

  it("clamps qty=0 to 1", async () => {
    const items = await convertNFCeItems([makeItem({ qty: 0 })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("filters Infinity price", async () => {
    expect(await convertNFCeItems([makeItem({ price: Infinity })])).toHaveLength(0);
  });

  it("filters NaN price", async () => {
    expect(await convertNFCeItems([makeItem({ price: NaN })])).toHaveLength(0);
  });

  it("clamps Infinity qty to 1", async () => {
    const items = await convertNFCeItems([makeItem({ qty: Infinity })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("rounds fractional qty", async () => {
    const items = await convertNFCeItems([makeItem({ qty: 1.5 })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(2);
  });

  it("rounds price to 2 decimals", async () => {
    const items = await convertNFCeItems([makeItem({ price: 10.123 })]);
    expect(items[0].price).toBe(10.12);
  });

  it("handles price=0", async () => {
    const items = await convertNFCeItems([makeItem({ price: 0 })]);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(0);
  });

  it("assigns category to each item", async () => {
    const items = await convertNFCeItems([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "LEITE INTEGRAL 1L" }),
      makeItem({ name: "REFRIGERANTE COCA-COLA" }),
    ]);
    items.forEach((item) => {
      expect(typeof item.categoryId).toBe("string");
      expect(item.categoryId.length).toBeGreaterThan(0);
    });
  });

  it("handles empty input", async () => {
    expect(await convertNFCeItems([])).toEqual([]);
  });

  it("preserves multiple different items", async () => {
    const items = await convertNFCeItems([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "FEIJÃO PRETO 1KG" }),
      makeItem({ name: "LEITE INTEGRAL 1L" }),
    ]);
    expect(items).toHaveLength(3);
  });
});
