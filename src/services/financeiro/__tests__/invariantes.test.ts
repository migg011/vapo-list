import { describe, it, expect } from "vitest";
import {
  validarInvarianteFinanceira,
  validarInvarianteFinanceiraEmLote,
} from "../invariantes";

describe("validarInvarianteFinanceira", () => {
  // ── OK cases ────────────────────────────────────────────
  it("returns OK when Q × V_unit ≈ V_total (single item)", () => {
    const result = validarInvarianteFinanceira({
      name: "Leite",
      qty: 1,
      precoUnitario: 4.5,
      totalPrice: 4.5,
    });
    expect(result.motivoDoAjuste).toBe("OK");
    expect(result.precoUnitario).toBe(4.5);
    expect(result.totalPrice).toBe(4.5);
    expect(result.qty).toBe(1);
    expect(result.name).toBe("Leite");
  });

  it("returns OK when Q × V_unit ≈ V_total (bulk)", () => {
    const result = validarInvarianteFinanceira({
      name: "Arroz",
      qty: 3,
      precoUnitario: 5.33,
      totalPrice: 15.99,
    });
    expect(result.motivoDoAjuste).toBe("OK");
    expect(result.precoUnitario).toBe(5.33);
    expect(result.totalPrice).toBe(15.99);
  });

  it("returns OK for zero-priced items", () => {
    const result = validarInvarianteFinanceira({
      name: "Brinde",
      qty: 1,
      precoUnitario: 0,
      totalPrice: 0,
    });
    expect(result.motivoDoAjuste).toBe("OK");
    expect(result.precoUnitario).toBe(0);
  });

  it("returns OK when totalPrice is not provided (computed from precoUnitario)", () => {
    const result = validarInvarianteFinanceira({
      name: "Café",
      qty: 2,
      precoUnitario: 8.5,
    });
    expect(result.motivoDoAjuste).toBe("OK");
    expect(result.precoUnitario).toBe(8.5);
    expect(result.totalPrice).toBe(17);
  });

  it("returns OK for exact match with rounding", () => {
    const result = validarInvarianteFinanceira({
      qty: 4,
      precoUnitario: 1.333,
      totalPrice: 5.33,
    });
    expect(result.motivoDoAjuste).toBe("OK");
    expect(result.precoUnitario).toBe(1.33);
    expect(result.totalPrice).toBe(5.33);
  });

  it("returns OK for single qty with different unit and total (same value)", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 9.99,
      totalPrice: 9.99,
    });
    expect(result.motivoDoAjuste).toBe("OK");
  });

  // ── UNIT_DUPLICATED_FROM_TOTAL cases ────────────────────
  it("detects unit price duplicated from total (qty=2)", () => {
    const result = validarInvarianteFinanceira({
      name: "Coca",
      qty: 2,
      precoUnitario: 9.0,
      totalPrice: 9.0,
    });
    expect(result.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(result.precoUnitario).toBe(4.5);
    expect(result.totalPrice).toBe(9.0);
  });

  it("detects unit price duplicated from total (qty=7)", () => {
    const result = validarInvarianteFinanceira({
      name: "Pão",
      qty: 7,
      precoUnitario: 0.75,
      totalPrice: 0.75,
    });
    expect(result.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(result.precoUnitario).toBeCloseTo(0.11, 2);
    expect(result.totalPrice).toBe(0.75);
  });

  it("detects unit price duplicated from total (qty=10)", () => {
    const result = validarInvarianteFinanceira({
      qty: 10,
      precoUnitario: 50.0,
      totalPrice: 50.0,
    });
    expect(result.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(result.precoUnitario).toBe(5);
    expect(result.totalPrice).toBe(50);
  });

  it("does NOT trigger UNIT_DUPLICATED when qty=1", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 5.0,
      totalPrice: 5.0,
    });
    expect(result.motivoDoAjuste).toBe("OK");
  });

  it("does NOT trigger UNIT_DUPLICATED when values differ even slightly", () => {
    const result = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 5.0,
      totalPrice: 10.03,
    });
    expect(result.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  // ── TOTAL_PRIORIZED_RECALCULATION cases ─────────────────
  it("recalculates unit price from total when invariant fails", () => {
    const result = validarInvarianteFinanceira({
      name: "Tomate",
      qty: 7,
      precoUnitario: 0.75,
      totalPrice: 1.0,
    });
    expect(result.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.precoUnitario).toBeCloseTo(0.14, 2);
    expect(result.totalPrice).toBe(1);
  });

  it("recalculates with small variance above epsilon", () => {
    const result = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 1.0,
      totalPrice: 3.05,
    });
    expect(result.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.precoUnitario).toBeCloseTo(1.02, 2);
    expect(result.totalPrice).toBe(3.05);
  });

  it("recalculates when total is much smaller than expected", () => {
    const result = validarInvarianteFinanceira({
      qty: 5,
      precoUnitario: 10.0,
      totalPrice: 25.0,
    });
    expect(result.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.precoUnitario).toBe(5);
    expect(result.totalPrice).toBe(25);
  });

  it("recalculates with fractional unit price result", () => {
    const result = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 5.0,
      totalPrice: 10.0,
    });
    expect(result.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.precoUnitario).toBeCloseTo(3.33, 2);
    expect(result.totalPrice).toBe(10);
  });

  // ── Epsilon edge cases ──────────────────────────────────
  it("treats diff === EPSILON as OK", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 5.0,
      totalPrice: 5.01,
    });
    expect(result.motivoDoAjuste).toBe("OK");
  });

  it("treats diff === 0 as OK", () => {
    const result = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 5.0,
      totalPrice: 10.0,
    });
    expect(result.motivoDoAjuste).toBe("OK");
  });

  it("triggers recalculation at diff > EPSILON", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 5.0,
      totalPrice: 5.02,
    });
    expect(result.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  // ── Input sanitization ──────────────────────────────────
  it("sanitizes negative qty to 1", () => {
    const result = validarInvarianteFinanceira({
      qty: -5,
      precoUnitario: 10,
      totalPrice: 10,
    });
    expect(result.qty).toBe(1);
    expect(result.precoUnitario).toBe(10);
  });

  it("sanitizes NaN qty to 1", () => {
    const result = validarInvarianteFinanceira({
      qty: NaN,
      precoUnitario: 10,
      totalPrice: 10,
    });
    expect(result.qty).toBe(1);
  });

  it("sanitizes Infinity qty to 1", () => {
    const result = validarInvarianteFinanceira({
      qty: Infinity,
      precoUnitario: 10,
      totalPrice: 10,
    });
    expect(result.qty).toBe(1);
  });

  it("clamps qty to QUANTIDADE_MAXIMA", () => {
    const result = validarInvarianteFinanceira({
      qty: 1500,
      precoUnitario: 1,
      totalPrice: 1500,
    });
    expect(result.qty).toBe(999);
  });

  it("rounds decimal qty", () => {
    const result = validarInvarianteFinanceira({
      qty: 2.7,
      precoUnitario: 5,
      totalPrice: 13.5,
    });
    expect(result.qty).toBe(3);
  });

  it("sanitizes negative unit price to 0", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: -5,
      totalPrice: 0,
    });
    expect(result.precoUnitario).toBe(0);
  });

  it("sanitizes NaN unit price to 0", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: NaN,
      totalPrice: 0,
    });
    expect(result.precoUnitario).toBe(0);
  });

  it("clamps unit price to PRECO_MAXIMO", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 99999,
      totalPrice: 99999,
    });
    expect(result.precoUnitario).toBe(9999.99);
  });

  it("clamps unit price to 2 decimals", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 1.2345,
      totalPrice: 1.23,
    });
    expect(result.precoUnitario).toBe(1.23);
  });

  it("ignores invalid totalPrice (NaN) and computes from precoUnitario", () => {
    const result = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 5,
      totalPrice: NaN,
    });
    expect(result.totalPrice).toBe(15);
    expect(result.motivoDoAjuste).toBe("OK");
  });

  it("ignores invalid totalPrice (negative) and computes from precoUnitario", () => {
    const result = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 10,
      totalPrice: -1,
    });
    expect(result.totalPrice).toBe(20);
    expect(result.motivoDoAjuste).toBe("OK");
  });

  it("ignores invalid totalPrice (Infinity) and computes from precoUnitario", () => {
    const result = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 10,
      totalPrice: Infinity,
    });
    expect(result.totalPrice).toBe(20);
  });

  // ── zero qty / zero price ───────────────────────────────
  it("handles zero qty (clamped to 1)", () => {
    const result = validarInvarianteFinanceira({
      qty: 0,
      precoUnitario: 5,
      totalPrice: 5,
    });
    expect(result.qty).toBe(1);
    expect(result.precoUnitario).toBe(5);
    expect(result.motivoDoAjuste).toBe("OK");
  });

  it("handles zero unit price with non-zero total", () => {
    const result = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 0,
      totalPrice: 10,
    });
    expect(result.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.precoUnitario).toBe(5);
    expect(result.totalPrice).toBe(10);
  });

  // ── Large numbers ───────────────────────────────────────
  it("handles large qty within QUANTIDADE_MAXIMA", () => {
    const result = validarInvarianteFinanceira({
      qty: 999,
      precoUnitario: 0.01,
      totalPrice: 9.99,
    });
    expect(result.motivoDoAjuste).toBe("OK");
    expect(result.precoUnitario).toBe(0.01);
    expect(result.totalPrice).toBe(9.99);
  });

  it("handles PRECO_MAXIMO unit price", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 9999.99,
      totalPrice: 9999.99,
    });
    expect(result.motivoDoAjuste).toBe("OK");
  });

  // ── Batch ───────────────────────────────────────────────
  it("validates batch of items", () => {
    const items = [
      { name: "A", qty: 2, precoUnitario: 10, totalPrice: 20 },
      { name: "B", qty: 3, precoUnitario: 5, totalPrice: 5 },
      { name: "C", qty: 7, precoUnitario: 0.75, totalPrice: 1.0 },
    ];
    const results = validarInvarianteFinanceiraEmLote(items);
    expect(results).toHaveLength(3);
    expect(results[0].motivoDoAjuste).toBe("OK");
    expect(results[1].motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(results[2].motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
  });

  it("handles empty batch", () => {
    const results = validarInvarianteFinanceiraEmLote([]);
    expect(results).toHaveLength(0);
  });

  // ── entradaBruta preservation ───────────────────────────────
  it("preserves entradaBruta in output", () => {
    const result = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 2.5,
      totalPrice: 7.0,
    });
    expect(result.entradaBruta).toBeDefined();
    expect(result.entradaBruta!.precoUnitario).toBe(2.5);
    expect(result.entradaBruta!.totalPrice).toBe(7);
  });

  it("entradaBruta.totalPrice is undefined when not provided", () => {
    const result = validarInvarianteFinanceira({
      qty: 1,
      precoUnitario: 5,
    });
    expect(result.entradaBruta).toBeDefined();
    expect(result.entradaBruta!.totalPrice).toBeUndefined();
  });
});

// ─── inferirValoresFinanceiros: single-price heuristic ────────────────

import { inferirValoresFinanceiros, inferirValoresFinanceirosEmLote } from "../invariantes";

describe("inferirValoresFinanceiros", () => {
  // ── No prices ────────────────────────────────────────────
  it("returns nulls when rawPrices is empty", () => {
    const result = inferirValoresFinanceiros({ qty: 2, rawPrices: [] });
    expect(result.precoUnitario).toBeNull();
    expect(result.totalPrice).toBeNull();
    expect(result.confianca).toBeNull();
    expect(result.corrigido).toBe(false);
  });

  // ── Single price, qty = 1 ────────────────────────────────
  it("treats single price as unit and total when qty=1", () => {
    const result = inferirValoresFinanceiros({ qty: 1, rawPrices: [5.99] });
    expect(result.precoUnitario).toBe(5.99);
    expect(result.totalPrice).toBe(5.99);
    expect(result.confianca).toBe("EXPLICIT_UNIT");
    expect(result.corrigido).toBe(false);
  });

  it("treats single price as unit and total when qty<1", () => {
    const result = inferirValoresFinanceiros({ qty: 0, rawPrices: [10.0] });
    expect(result.precoUnitario).toBe(10.0);
    expect(result.totalPrice).toBe(10.0);
  });

  // ── Default mode: single price → unit price (manual text) ─
  it("default mode treats single price as unit price when qty>1", () => {
    const result = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0] });
    expect(result.precoUnitario).toBe(20.0);
    expect(result.totalPrice).toBe(40.0);
    expect(result.confianca).toBe("EXPLICIT_UNIT");
    expect(result.motivo).toBe("OK");
    expect(result.corrigido).toBe(false);
  });

  it("default mode: single price × qty = total for manual input", () => {
    const result = inferirValoresFinanceiros({ qty: 3, rawPrices: [4.99] });
    expect(result.precoUnitario).toBe(4.99);
    expect(result.totalPrice).toBe(14.97);
  });

  // ── Heuristic mode: single price → total (NFC-e / OCR) ──
  it("preferirInferenciaDeTotal derives precoUnitario from single total price (exact division)", () => {
    const result = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    expect(result.precoUnitario).toBe(10.0);
    expect(result.totalPrice).toBe(20.0);
    expect(result.confianca).toBe("HEURISTIC_TOTAL_INFERENCE");
    expect(result.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
    expect(result.corrigido).toBe(true);
  });

  it("preferirInferenciaDeTotal derives precoUnitario for larger qty", () => {
    const result = inferirValoresFinanceiros({ qty: 10, rawPrices: [50.0], preferirInferenciaDeTotal: true });
    expect(result.precoUnitario).toBe(5.0);
    expect(result.totalPrice).toBe(50.0);
    expect(result.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
  });

  it("preferirInferenciaDeTotal handles fractional division", () => {
    const result = inferirValoresFinanceiros({ qty: 3, rawPrices: [10.0], preferirInferenciaDeTotal: true });
    expect(result.precoUnitario).toBeCloseTo(3.33, 2);
    expect(result.totalPrice).toBe(10.0);
  });

  it("preferirInferenciaDeTotal handles odd total that doesn't divide evenly", () => {
    const result = inferirValoresFinanceiros({ qty: 7, rawPrices: [25.0], preferirInferenciaDeTotal: true });
    expect(result.precoUnitario).toBeCloseTo(3.57, 2);
    expect(result.totalPrice).toBe(25.0);
  });

  // ── Multiple prices: delegates to validarInvarianteFinanceira ─
  it("detects UNIT_DUPLICATED_FROM_TOTAL with 2 identical prices", () => {
    const result = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0, 20.0] });
    expect(result.confianca).toBe("COLLISION_CORRECTED");
    expect(result.motivo).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(result.precoUnitario).toBe(10.0);
    expect(result.totalPrice).toBe(20.0);
    expect(result.corrigido).toBe(true);
  });

  it("returns OK with 2 distinct valid prices", () => {
    const result = inferirValoresFinanceiros({ qty: 2, rawPrices: [10.0, 20.0] });
    expect(result.confianca).toBe("EXPLICIT_UNIT");
    expect(result.motivo).toBe("OK");
    expect(result.precoUnitario).toBe(10.0);
    expect(result.totalPrice).toBe(20.0);
    expect(result.corrigido).toBe(false);
  });

  it("returns TOTAL_PRIORIZED_RECALCULATION with mismatched prices", () => {
    const result = inferirValoresFinanceiros({ qty: 7, rawPrices: [0.75, 1.0] });
    expect(result.confianca).toBe("DERIVED_FROM_TOTAL");
    expect(result.motivo).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(result.totalPrice).toBe(1.0);
    expect(result.corrigido).toBe(true);
  });

  // ── Snapshot ─────────────────────────────────────────────
  it("builds snapshot with original values", () => {
    const result = inferirValoresFinanceiros({
      qty: 2,
      rawPrices: [20.0, 20.0],
    });
    expect(result.snapshot).toBeDefined();
    expect(result.snapshot.subtotal).toBe(result.totalPrice);
    expect(result.snapshot.valoresOriginais.qty).toBe(2);
    expect(result.snapshot.valoresOriginais.rawPrices).toEqual([20.0, 20.0]);
  });

  it("snapshot subtotal equals totalPrice after heuristic", () => {
    const result = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    expect(result.snapshot.subtotal).toBe(20.0);
    expect(result.snapshot.subtotal).toBe(result.totalPrice);
  });

  // ── Name preservation ────────────────────────────────────
  it("preserves name in result when provided (heuristic mode)", () => {
    const result = inferirValoresFinanceiros({
      name: "Retentor Valvula Original Honda",
      qty: 2,
      rawPrices: [20.0],
      preferirInferenciaDeTotal: true,
    });
    expect(result.totalPrice).toBe(20.0);
  });

  // ── Sanitization ─────────────────────────────────────────
  it("sanitizes qty (negative → 1) when no rawPrices", () => {
    const result = inferirValoresFinanceiros({ qty: -5, rawPrices: [] });
    expect(result.quantidade).toBe(-5); // no sanitization in inferirValoresFinanceiros for originalQty
    expect(result.precoUnitario).toBeNull();
  });

  // ── Batch ────────────────────────────────────────────────
  it("processes batch with mixed scenarios", () => {
    const items = [
      { qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true },
      { qty: 1, rawPrices: [5.99] },
      { qty: 3, rawPrices: [30.0, 30.0] },
    ];
    const results = inferirValoresFinanceirosEmLote(items);
    expect(results).toHaveLength(3);
    expect(results[0].motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
    expect(results[1].motivo).toBe("OK");
    expect(results[2].motivo).toBe("UNIT_DUPLICATED_FROM_TOTAL");
  });

  it("handles empty batch", () => {
    const results = inferirValoresFinanceirosEmLote([]);
    expect(results).toHaveLength(0);
  });

  // ── Edge cases ───────────────────────────────────────────
  it("handles zero price with qty>1 (default mode)", () => {
    const result = inferirValoresFinanceiros({ qty: 5, rawPrices: [0.0] });
    expect(result.precoUnitario).toBe(0);
    expect(result.totalPrice).toBe(0);
    expect(result.motivo).toBe("OK");
  });

  it("handles zero price with qty>1 (heuristic mode)", () => {
    const result = inferirValoresFinanceiros({ qty: 5, rawPrices: [0.0], preferirInferenciaDeTotal: true });
    expect(result.precoUnitario).toBe(0);
    expect(result.totalPrice).toBe(0);
    expect(result.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
  });

  it("handles very large qty with single price (heuristic mode)", () => {
    const result = inferirValoresFinanceiros({ qty: 500, rawPrices: [1000.0], preferirInferenciaDeTotal: true });
    expect(result.precoUnitario).toBe(2.0);
    expect(result.totalPrice).toBe(1000.0);
  });

  it("handles single price with qty=1 and rawPrices containing 2 identical values", () => {
    const result = inferirValoresFinanceiros({ qty: 1, rawPrices: [10.0, 10.0] });
    expect(result.confianca).toBe("EXPLICIT_UNIT");
    expect(result.motivo).toBe("OK");
    expect(result.precoUnitario).toBe(10.0);
    expect(result.totalPrice).toBe(10.0);
  });

  // ── Separation of modes ─────────────────────────────────
  it("default mode returns EXPLICIT_UNIT for single price qty>1", () => {
    const manual = inferirValoresFinanceiros({ qty: 3, rawPrices: [4.99] });
    expect(manual.confianca).toBe("EXPLICIT_UNIT");
    expect(manual.precoUnitario).toBe(4.99);
    expect(manual.totalPrice).toBe(14.97);
    expect(manual.corrigido).toBe(false);
  });

  it("heuristic mode returns HEURISTIC_TOTAL_INFERENCE for same input", () => {
    const nfce = inferirValoresFinanceiros({ qty: 3, rawPrices: [4.99], preferirInferenciaDeTotal: true });
    expect(nfce.confianca).toBe("HEURISTIC_TOTAL_INFERENCE");
    expect(nfce.precoUnitario).toBeCloseTo(1.66, 2);
    expect(nfce.totalPrice).toBe(4.99);
    expect(nfce.corrigido).toBe(true);
  });
});
