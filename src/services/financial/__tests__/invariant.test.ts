import { describe, it, expect } from "vitest";
import {
  validateFinancialInvariant,
  validateFinancialInvariantBatch,
} from "../invariant";

describe("validateFinancialInvariant", () => {
  // ── OK cases ────────────────────────────────────────────
  it("returns OK when Q × V_unit ≈ V_total (single item)", () => {
    const result = validateFinancialInvariant({
      name: "Leite",
      qty: 1,
      unitPrice: 4.5,
      totalPrice: 4.5,
    });
    expect(result.adjustmentReason).toBe("OK");
    expect(result.unitPrice).toBe(4.5);
    expect(result.totalPrice).toBe(4.5);
    expect(result.qty).toBe(1);
    expect(result.name).toBe("Leite");
  });

  it("returns OK when Q × V_unit ≈ V_total (bulk)", () => {
    const result = validateFinancialInvariant({
      name: "Arroz",
      qty: 3,
      unitPrice: 5.33,
      totalPrice: 15.99,
    });
    expect(result.adjustmentReason).toBe("OK");
    expect(result.unitPrice).toBe(5.33);
    expect(result.totalPrice).toBe(15.99);
  });

  it("returns OK for zero-priced items", () => {
    const result = validateFinancialInvariant({
      name: "Brinde",
      qty: 1,
      unitPrice: 0,
      totalPrice: 0,
    });
    expect(result.adjustmentReason).toBe("OK");
    expect(result.unitPrice).toBe(0);
  });

  it("returns OK when totalPrice is not provided (computed from unitPrice)", () => {
    const result = validateFinancialInvariant({
      name: "Café",
      qty: 2,
      unitPrice: 8.5,
    });
    expect(result.adjustmentReason).toBe("OK");
    expect(result.unitPrice).toBe(8.5);
    expect(result.totalPrice).toBe(17);
  });

  it("returns OK for exact match with rounding", () => {
    const result = validateFinancialInvariant({
      qty: 4,
      unitPrice: 1.333,
      totalPrice: 5.33,
    });
    expect(result.adjustmentReason).toBe("OK");
    expect(result.unitPrice).toBe(1.33);
    expect(result.totalPrice).toBe(5.33);
  });

  it("returns OK for single qty with different unit and total (same value)", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: 9.99,
      totalPrice: 9.99,
    });
    expect(result.adjustmentReason).toBe("OK");
  });

  // ── UNIT_DUPLICATED_FROM_TOTAL cases ────────────────────
  it("detects unit price duplicated from total (qty=2)", () => {
    const result = validateFinancialInvariant({
      name: "Coca",
      qty: 2,
      unitPrice: 9.0,
      totalPrice: 9.0,
    });
    expect(result.adjustmentReason).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(result.unitPrice).toBe(4.5);
    expect(result.totalPrice).toBe(9.0);
  });

  it("detects unit price duplicated from total (qty=7)", () => {
    const result = validateFinancialInvariant({
      name: "Pão",
      qty: 7,
      unitPrice: 0.75,
      totalPrice: 0.75,
    });
    expect(result.adjustmentReason).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(result.unitPrice).toBeCloseTo(0.11, 2);
    expect(result.totalPrice).toBe(0.75);
  });

  it("detects unit price duplicated from total (qty=10)", () => {
    const result = validateFinancialInvariant({
      qty: 10,
      unitPrice: 50.0,
      totalPrice: 50.0,
    });
    expect(result.adjustmentReason).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(result.unitPrice).toBe(5);
    expect(result.totalPrice).toBe(50);
  });

  it("does NOT trigger UNIT_DUPLICATED when qty=1", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: 5.0,
      totalPrice: 5.0,
    });
    expect(result.adjustmentReason).toBe("OK");
  });

  it("does NOT trigger UNIT_DUPLICATED when values differ even slightly", () => {
    const result = validateFinancialInvariant({
      qty: 2,
      unitPrice: 5.0,
      totalPrice: 10.03,
    });
    expect(result.adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  // ── TOTAL_PRIORIZED_RECALCULATION cases ─────────────────
  it("recalculates unit price from total when invariant fails", () => {
    const result = validateFinancialInvariant({
      name: "Tomate",
      qty: 7,
      unitPrice: 0.75,
      totalPrice: 1.0,
    });
    expect(result.adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.unitPrice).toBeCloseTo(0.14, 2);
    expect(result.totalPrice).toBe(1);
  });

  it("recalculates with small variance above epsilon", () => {
    const result = validateFinancialInvariant({
      qty: 3,
      unitPrice: 1.0,
      totalPrice: 3.05,
    });
    expect(result.adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.unitPrice).toBeCloseTo(1.02, 2);
    expect(result.totalPrice).toBe(3.05);
  });

  it("recalculates when total is much smaller than expected", () => {
    const result = validateFinancialInvariant({
      qty: 5,
      unitPrice: 10.0,
      totalPrice: 25.0,
    });
    expect(result.adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.unitPrice).toBe(5);
    expect(result.totalPrice).toBe(25);
  });

  it("recalculates with fractional unit price result", () => {
    const result = validateFinancialInvariant({
      qty: 3,
      unitPrice: 5.0,
      totalPrice: 10.0,
    });
    expect(result.adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.unitPrice).toBeCloseTo(3.33, 2);
    expect(result.totalPrice).toBe(10);
  });

  // ── Epsilon edge cases ──────────────────────────────────
  it("treats diff === EPSILON as OK", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: 5.0,
      totalPrice: 5.01,
    });
    expect(result.adjustmentReason).toBe("OK");
  });

  it("treats diff === 0 as OK", () => {
    const result = validateFinancialInvariant({
      qty: 2,
      unitPrice: 5.0,
      totalPrice: 10.0,
    });
    expect(result.adjustmentReason).toBe("OK");
  });

  it("triggers recalculation at diff > EPSILON", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: 5.0,
      totalPrice: 5.02,
    });
    expect(result.adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  // ── Input sanitization ──────────────────────────────────
  it("sanitizes negative qty to 1", () => {
    const result = validateFinancialInvariant({
      qty: -5,
      unitPrice: 10,
      totalPrice: 10,
    });
    expect(result.qty).toBe(1);
    expect(result.unitPrice).toBe(10);
  });

  it("sanitizes NaN qty to 1", () => {
    const result = validateFinancialInvariant({
      qty: NaN,
      unitPrice: 10,
      totalPrice: 10,
    });
    expect(result.qty).toBe(1);
  });

  it("sanitizes Infinity qty to 1", () => {
    const result = validateFinancialInvariant({
      qty: Infinity,
      unitPrice: 10,
      totalPrice: 10,
    });
    expect(result.qty).toBe(1);
  });

  it("clamps qty to MAX_QTY", () => {
    const result = validateFinancialInvariant({
      qty: 1500,
      unitPrice: 1,
      totalPrice: 1500,
    });
    expect(result.qty).toBe(999);
  });

  it("rounds decimal qty", () => {
    const result = validateFinancialInvariant({
      qty: 2.7,
      unitPrice: 5,
      totalPrice: 13.5,
    });
    expect(result.qty).toBe(3);
  });

  it("sanitizes negative unit price to 0", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: -5,
      totalPrice: 0,
    });
    expect(result.unitPrice).toBe(0);
  });

  it("sanitizes NaN unit price to 0", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: NaN,
      totalPrice: 0,
    });
    expect(result.unitPrice).toBe(0);
  });

  it("clamps unit price to MAX_PRICE", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: 99999,
      totalPrice: 99999,
    });
    expect(result.unitPrice).toBe(9999.99);
  });

  it("clamps unit price to 2 decimals", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: 1.2345,
      totalPrice: 1.23,
    });
    expect(result.unitPrice).toBe(1.23);
  });

  it("ignores invalid totalPrice (NaN) and computes from unitPrice", () => {
    const result = validateFinancialInvariant({
      qty: 3,
      unitPrice: 5,
      totalPrice: NaN,
    });
    expect(result.totalPrice).toBe(15);
    expect(result.adjustmentReason).toBe("OK");
  });

  it("ignores invalid totalPrice (negative) and computes from unitPrice", () => {
    const result = validateFinancialInvariant({
      qty: 2,
      unitPrice: 10,
      totalPrice: -1,
    });
    expect(result.totalPrice).toBe(20);
    expect(result.adjustmentReason).toBe("OK");
  });

  it("ignores invalid totalPrice (Infinity) and computes from unitPrice", () => {
    const result = validateFinancialInvariant({
      qty: 2,
      unitPrice: 10,
      totalPrice: Infinity,
    });
    expect(result.totalPrice).toBe(20);
  });

  // ── zero qty / zero price ───────────────────────────────
  it("handles zero qty (clamped to 1)", () => {
    const result = validateFinancialInvariant({
      qty: 0,
      unitPrice: 5,
      totalPrice: 5,
    });
    expect(result.qty).toBe(1);
    expect(result.unitPrice).toBe(5);
    expect(result.adjustmentReason).toBe("OK");
  });

  it("handles zero unit price with non-zero total", () => {
    const result = validateFinancialInvariant({
      qty: 2,
      unitPrice: 0,
      totalPrice: 10,
    });
    expect(result.adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.unitPrice).toBe(5);
    expect(result.totalPrice).toBe(10);
  });

  // ── Large numbers ───────────────────────────────────────
  it("handles large qty within MAX_QTY", () => {
    const result = validateFinancialInvariant({
      qty: 999,
      unitPrice: 0.01,
      totalPrice: 9.99,
    });
    expect(result.adjustmentReason).toBe("OK");
    expect(result.unitPrice).toBe(0.01);
    expect(result.totalPrice).toBe(9.99);
  });

  it("handles MAX_PRICE unit price", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: 9999.99,
      totalPrice: 9999.99,
    });
    expect(result.adjustmentReason).toBe("OK");
  });

  // ── Batch ───────────────────────────────────────────────
  it("validates batch of items", () => {
    const items = [
      { name: "A", qty: 2, unitPrice: 10, totalPrice: 20 },
      { name: "B", qty: 3, unitPrice: 5, totalPrice: 5 },
      { name: "C", qty: 7, unitPrice: 0.75, totalPrice: 1.0 },
    ];
    const results = validateFinancialInvariantBatch(items);
    expect(results).toHaveLength(3);
    expect(results[0].adjustmentReason).toBe("OK");
    expect(results[1].adjustmentReason).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(results[2].adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  it("handles empty batch", () => {
    const results = validateFinancialInvariantBatch([]);
    expect(results).toHaveLength(0);
  });

  // ── rawInput preservation ───────────────────────────────
  it("preserves rawInput in output", () => {
    const result = validateFinancialInvariant({
      qty: 3,
      unitPrice: 2.5,
      totalPrice: 7.0,
    });
    expect(result.rawInput).toBeDefined();
    expect(result.rawInput!.unitPrice).toBe(2.5);
    expect(result.rawInput!.totalPrice).toBe(7);
  });

  it("rawInput.totalPrice is undefined when not provided", () => {
    const result = validateFinancialInvariant({
      qty: 1,
      unitPrice: 5,
    });
    expect(result.rawInput).toBeDefined();
    expect(result.rawInput!.totalPrice).toBeUndefined();
  });
});
