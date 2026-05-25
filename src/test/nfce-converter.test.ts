import { describe, it, expect } from "vitest";
import { convertNFCeItems } from "../services/nfce/convertNFCeItems";
import type { NFCeProduct } from "../services/nfce/types";

function makeItem(overrides: Partial<NFCeProduct> = {}): NFCeProduct {
  return {
    name: "ARROZ BRANCO 5KG",
    qty: 1,
    price: 25.9,
    ...overrides,
  };
}

describe("convertNFCeItems", () => {
  it("converts a single NFCeProduct to ParsedItem", () => {
    const items = convertNFCeItems([makeItem()]);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("arroz branco 5kg");
    expect(items[0].qty).toBe(1);
    expect(items[0].price).toBeCloseTo(25.9);
    expect(typeof items[0].categoryId).toBe("string");
  });

  it("lowercases and normalizes NFC-e names", () => {
    const items = convertNFCeItems([makeItem({ name: "LEITE INTEGRAL 1L" })]);
    expect(items[0].name).toBe("leite integral 1l");
  });

  it("deduplicates items with the same normalized name", () => {
    const items = convertNFCeItems([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "Arroz Branco 5kg" }),
    ]);
    expect(items).toHaveLength(1);
  });

  it("deduplicates items with the same name ignoring spaces", () => {
    const items = convertNFCeItems([
      makeItem({ name: "CAFÉ 500G" }),
      makeItem({ name: "CAFÉ  500G" }),
    ]);
    expect(items).toHaveLength(1);
  });

  it("skips items with name too short", () => {
    const items = convertNFCeItems([makeItem({ name: "A" })]);
    expect(items).toHaveLength(0);
  });

  it("skips items with empty name after sanitization", () => {
    const items = convertNFCeItems([makeItem({ name: "   " })]);
    expect(items).toHaveLength(0);
  });

  it("filters out items with price exceeding MAX_PRICE", () => {
    const items = convertNFCeItems([makeItem({ price: 100000 })]);
    expect(items).toHaveLength(0);
  });

  it("filters out items with qty exceeding MAX_QTY", () => {
    const items = convertNFCeItems([makeItem({ qty: 5000 })]);
    expect(items).toHaveLength(0);
  });

  it("handles items without price", () => {
    const items = convertNFCeItems([makeItem({ price: undefined })]);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBeUndefined();
  });

  it("clamps qty to 1 when qty is 0", () => {
    const items = convertNFCeItems([makeItem({ qty: 0 })]);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(1);
  });

  it("assigns a category to each item", () => {
    const items = convertNFCeItems([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "LEITE INTEGRAL 1L" }),
    ]);
    items.forEach((item) => {
      expect(typeof item.categoryId).toBe("string");
      expect(item.categoryId.length).toBeGreaterThan(0);
    });
  });

  it("handles empty input", () => {
    const items = convertNFCeItems([]);
    expect(items).toHaveLength(0);
  });

  it("preserves multiple different items", () => {
    const items = convertNFCeItems([
      makeItem({ name: "ARROZ BRANCO 5KG" }),
      makeItem({ name: "FEIJÃO PRETO 1KG" }),
      makeItem({ name: "LEITE INTEGRAL 1L" }),
    ]);
    expect(items).toHaveLength(3);
    expect(items[0].name).toBe("arroz branco 5kg");
    expect(items[1].name).toBe("feijão preto 1kg");
    expect(items[2].name).toBe("leite integral 1l");
  });
});
