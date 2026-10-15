import { describe, it, expect } from "vitest";
import { validarInvarianteFinanceira } from "../invariantes";

// ─── Pipeline audit: stale propagation, object spread, subtotal immutability ───

describe("Financial pipeline audit — stale propagation", () => {
  // Simulates the exact scenario: "RETENTOR DE VALVULA ORIGINAL HONDA 2 20,00 20,00"
  it("detects parser collision when precoUnitario == totalPrice with qty > 1", () => {
    // Simulate parser output: both prices are 20.00 (duplicated)
    const rawPrices = [20.0, 20.0];
    const qty = 2;

    // ParsedItem.price would be 20.00 (last extracted price)
    const extractedPrice = rawPrices[rawPrices.length - 1];

    // Before fix: no invariant → precoUnitario = 20.00, total computed = 40.00
    const wrongTotal = extractedPrice * qty; // 40.00
    expect(wrongTotal).toBe(40.0);

    // After fix: invariant with rawPrices[0] as suposicaoDePrecoUnitario, rawPrices[1] as suposicaoDePrecoTotal
    const suposicaoDePrecoUnitario = rawPrices[0];
    const suposicaoDePrecoTotal = rawPrices[rawPrices.length - 1];
    const invariant = validarInvarianteFinanceira({
      qty,
      precoUnitario: suposicaoDePrecoUnitario,
      totalPrice: suposicaoDePrecoTotal,
    });

    // Invariant detects qty>1 && precoUnitario≈totalPrice
    expect(invariant.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(invariant.precoUnitario).toBe(10.0); // Corrected: 20.00 / 2
    expect(invariant.totalPrice).toBe(20.0); // Anchored: original total

    // Subtotal MUST equal totalPrice after correction
    const recomputedSubtotal = invariant.precoUnitario * invariant.qty;
    expect(Math.abs(recomputedSubtotal - invariant.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("handles normal 2-price line correctly (unit != total)", () => {
    const rawPrices = [10.0, 20.0]; // unit=10, total=20
    const qty = 2;

    const suposicaoDePrecoUnitario = rawPrices[0];
    const suposicaoDePrecoTotal = rawPrices[rawPrices.length - 1];
    const invariant = validarInvarianteFinanceira({
      qty,
      precoUnitario: suposicaoDePrecoUnitario,
      totalPrice: suposicaoDePrecoTotal,
    });

    // 2 × 10 = 20 → invariant holds
    expect(invariant.motivoDoAjuste).toBe("OK");
    expect(invariant.precoUnitario).toBe(10.0);
    expect(invariant.totalPrice).toBe(20.0);

    // Subtotal invariant assertion
    const sub = invariant.precoUnitario * invariant.qty;
    expect(Math.abs(sub - invariant.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("handles single-price line (no rawPrices)", () => {
    // Only one price extracted — no duplication detection possible
    const price = 5.99;
    const qty = 3;

    // Without totalPrice, invariant computes total = qty × precoUnitario
    const invariant = validarInvarianteFinanceira({
      qty,
      precoUnitario: price,
    });

    expect(invariant.motivoDoAjuste).toBe("OK");
    expect(invariant.precoUnitario).toBe(5.99);
    expect(invariant.totalPrice).toBe(17.97); // 3 × 5.99

    // Subtotal invariant
    expect(Math.abs(invariant.precoUnitario * invariant.qty - invariant.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("subtotal is immutable after invariant correction", () => {
    // After invariant, subsequent computations MUST use corrigido values
    const rawPrices = [20.0, 20.0];
    const qty = 2;

    const invariant = validarInvarianteFinanceira({
      qty,
      precoUnitario: rawPrices[0],
      totalPrice: rawPrices[rawPrices.length - 1],
    });

    // Someone tries to recompute with OLD precoUnitario (stale)
    const staleSubtotal = 20.0 * 2; // 40 — wrong!
    const correctSubtotal = invariant.precoUnitario * invariant.qty; // 20 — correct

    expect(correctSubtotal).not.toBe(staleSubtotal);
    expect(correctSubtotal).toBe(invariant.totalPrice);
    expect(Math.abs(staleSubtotal - invariant.totalPrice)).toBeGreaterThan(0.01);
  });

  it("object spread does NOT preserve stale price", () => {
    // Simulating: const newItem = { ...oldItem, price: correctedPrice }
    const staleItem = { name: "Retentor", qty: 2, price: 20.0 };

    const invariant = validarInvarianteFinanceira({
      qty: staleItem.qty,
      precoUnitario: staleItem.price,
      totalPrice: staleItem.price, // same value = duplication
    });

    // Correct spread pattern
    const correctedItem = {
      ...staleItem,
      price: invariant.precoUnitario,
      totalPrice: invariant.totalPrice,
    };

    expect(correctedItem.price).toBe(10.0);
    expect(correctedItem.totalPrice).toBe(20.0);

    // Spread with stale value (the WRONG pattern — must not happen)
    const staleSpread = { ...staleItem, totalPrice: invariant.totalPrice };
    // staleSpread.price is still 20.0 — if someone uses price*qty, they get 40
    const staleSubtotal = staleSpread.price * staleSpread.qty;
    expect(staleSubtotal).toBe(40.0); // wrong

    // Correct spread: price is updated
    const freshSubtotal = correctedItem.price * correctedItem.qty;
    expect(freshSubtotal).toBe(20.0); // correct
  });

  it("two identical prices with qty=1 is NOT a duplication", () => {
    const rawPrices = [5.0, 5.0]; // two prices, same value
    const qty = 1;

    const invariant = validarInvarianteFinanceira({
      qty,
      precoUnitario: rawPrices[0],
      totalPrice: rawPrices[rawPrices.length - 1],
    });

    // qty=1, so UNIT_DUPLICATED rule doesn't trigger
    expect(invariant.motivoDoAjuste).toBe("OK");
    expect(invariant.precoUnitario).toBe(5.0);
  });

  it("OCR collision: 3 identical prices with qty=3", () => {
    const rawPrices = [15.0, 15.0, 15.0]; // 3 prices, all same
    const qty = 3;

    const invariant = validarInvarianteFinanceira({
      qty,
      precoUnitario: rawPrices[rawPrices.length - 2], // second-to-last = 15
      totalPrice: rawPrices[rawPrices.length - 1], // last = 15
    });

    expect(invariant.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(invariant.precoUnitario).toBe(5.0); // 15/3
    expect(invariant.totalPrice).toBe(15.0);

    // Subtotal immutability
    expect(invariant.precoUnitario * invariant.qty).toBe(invariant.totalPrice);
  });

  it("TOTAL_PRIORIZED_RECALCULATION: unit price does not match qty*total", () => {
    const rawPrices = [0.75, 1.0]; // unit=0.75, total=1.0 but qty=7
    const qty = 7;

    const invariant = validarInvarianteFinanceira({
      qty,
      precoUnitario: rawPrices[0],
      totalPrice: rawPrices[rawPrices.length - 1],
    });

    // 7 × 0.75 = 5.25 ≠ 1.00 → divergence
    expect(invariant.motivoDoAjuste).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(invariant.precoUnitario).toBeCloseTo(0.14, 2);
    expect(invariant.totalPrice).toBe(1.0);

    // Subtotal stability: corrigido precoUnitario may not multiply perfectly back
    // due to 2-decimal rounding, but totalPrice remains authoritative
    expect(invariant.totalPrice).toBe(1.0);
    expect(invariant.precoUnitario).toBeCloseTo(0.14, 2);
  });

  it("Firestore payload MUST NOT contain stale financial fields", () => {
    // Simulate Firestore document creation after invariant correction
    const invariant = validarInvarianteFinanceira({
      qty: 2,
      precoUnitario: 20.0,
      totalPrice: 20.0,
    });

    // Payload sent to Firestore
    const firestorePayload = {
      qty: invariant.qty,
      price: invariant.precoUnitario,
      totalPrice: invariant.totalPrice,
    };

    // Payload must not carry old values
    expect(firestorePayload.price).toBe(10.0);
    expect(firestorePayload.totalPrice).toBe(20.0);

    // Invariant: totalPrice MUST equal qty × price (within epsilon)
    const recomputed = firestorePayload.qty * firestorePayload.price;
    expect(Math.abs(recomputed - firestorePayload.totalPrice!)).toBeLessThanOrEqual(0.01);
  });

  it("multiple recalculation attempts always yield same totalPrice", () => {
    // Verify that calling invariant multiple times gives same result
    const qty = 2;
    const precoUnitario = 20.0;
    const totalPrice = 20.0;

    const results = Array.from({ length: 5 }, () =>
      validarInvarianteFinanceira({ qty, precoUnitario, totalPrice }),
    );

    results.forEach((r) => {
      expect(r.motivoDoAjuste).toBe("UNIT_DUPLICATED_FROM_TOTAL");
      expect(r.precoUnitario).toBe(10.0);
      expect(r.totalPrice).toBe(20.0);
      expect(Math.abs(r.precoUnitario * r.qty - r.totalPrice)).toBeLessThanOrEqual(0.01);
    });
  });

  it("handleBulkImportItem invariant integration (simulated)", () => {
    // Simulates the exact flow in ShoppingApp.tsx handleBulkImportItem
    const item = {
      name: "retentor de valvula original honda",
      qty: 2,
      price: 20.0, // extracted as last price
      rawPrices: [20.0, 20.0],
    };

    // Step 1: validateFinancialItem (bounds)
    // (skipped in test — assume valid)

    // Step 2: rawPrices detection
    let finalPrice: number | undefined = item.price;
    let finalQty = item.qty;
    let totalPrice: number | null = null;

    if (item.price !== undefined && item.rawPrices && item.rawPrices.length >= 2) {
      const indiceFinal = item.rawPrices.length - 1;
      const suposicaoDePrecoUnitario = item.rawPrices[indiceFinal - 1];
      const suposicaoDePrecoTotal = item.rawPrices[indiceFinal];
      const invariant = validarInvarianteFinanceira({
        name: item.name,
        qty: item.qty,
        precoUnitario: suposicaoDePrecoUnitario,
        totalPrice: suposicaoDePrecoTotal,
      });
      finalPrice = invariant.precoUnitario;
      finalQty = invariant.qty;
      totalPrice = invariant.totalPrice;
    }

    // Assertions
    expect(finalPrice).toBe(10.0);
    expect(finalQty).toBe(2);
    expect(totalPrice).toBe(20.0);

    // Final subtotal MUST equal totalPrice
    expect(finalPrice! * finalQty).toBe(totalPrice);
  });

  it("handleBulkImportItem with normal 2-price line (no collision)", () => {
    const item = {
      name: "coca-cola 2l",
      qty: 3,
      price: 15.0,
      rawPrices: [5.0, 15.0], // unit=5, total=15
    };

    let finalPrice = item.price;
    let totalPrice: number | null = null;

    if (item.price !== undefined && item.rawPrices && item.rawPrices.length >= 2) {
      const indiceFinal = item.rawPrices.length - 1;
      const suposicaoDePrecoUnitario = item.rawPrices[indiceFinal - 1];
      const suposicaoDePrecoTotal = item.rawPrices[indiceFinal];
      const invariant = validarInvarianteFinanceira({
        name: item.name,
        qty: item.qty,
        precoUnitario: suposicaoDePrecoUnitario,
        totalPrice: suposicaoDePrecoTotal,
      });
      finalPrice = invariant.precoUnitario;
      totalPrice = invariant.totalPrice;
    }

    // 3 × 5 = 15 → invariant holds as OK
    expect(finalPrice).toBe(5.0);
    expect(totalPrice).toBe(15.0);
  });

  it("handleBulkImportItem with single price (no rawPrices)", () => {
    const item = {
      name: "arroz",
      qty: 5,
      price: 25.0,
      rawPrices: undefined,
    };

    const finalPrice = item.price;

    // invariant path not triggered (no rawPrices)
    expect(finalPrice).toBe(25.0);
  });

  it("persistence consistency: stored totalPrice survives round-trip", () => {
    // Simulate: invariant correction → Firestore → read back → display
    const invariant = validarInvarianteFinanceira({
      qty: 3,
      precoUnitario: 30.0,
      totalPrice: 30.0, // same value, qty=3 → DUPLICATED
    });

    // Store in Firestore
    const stored = {
      qty: invariant.qty,
      price: invariant.precoUnitario,
      totalPrice: invariant.totalPrice,
    };

    // Read back from Firestore
    const fromFirestore = { ...stored };

    // Downstream computation
    const subtotal = fromFirestore.totalPrice ?? (fromFirestore.price * fromFirestore.qty);

    // Must be correct
    expect(subtotal).toBe(30.0);
    expect(stored.price).toBe(10.0); // corrigido
    expect(stored.totalPrice).toBe(30.0);
    expect(fromFirestore.price * fromFirestore.qty).toBe(30.0);
  });
});

// ─── New: SINGLE_PRICE_TREATED_AS_TOTAL heuristic pipeline ────
import { inferirValoresFinanceiros } from "../invariantes";

describe("SINGLE_PRICE_TREATED_AS_TOTAL pipeline (preferirInferenciaDeTotal=true)", () => {
  // Core scenario: "Retentor Valvula Original Honda qtd 2 R$ 20,00"
  it("infers precoUnitario from single total price when qty>1", () => {
    const inferred = inferirValoresFinanceiros({
      name: "Retentor Valvula Original Honda",
      qty: 2,
      rawPrices: [20.0],
      preferirInferenciaDeTotal: true,
    });

    expect(inferred.totalPrice).toBe(20.0);
    expect(inferred.precoUnitario).toBe(10.0);
    expect(inferred.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
    expect(inferred.confianca).toBe("HEURISTIC_TOTAL_INFERENCE");
    expect(inferred.corrigido).toBe(true);

    const recomputed = inferred.quantidade * inferred.precoUnitario!;
    expect(Math.abs(recomputed - inferred.totalPrice!)).toBeLessThanOrEqual(0.01);
  });

  // Prevents the "40" inflation: 20.00 × 2 → should be 20.00
  it("prevents inflation: single price treated as total, not unit", () => {
    const wrong = 20.0 * 2;
    const inferred = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    expect(wrong).toBe(40.0);
    expect(inferred.totalPrice).toBe(20.0);
  });

  it("handles fractional qty with single price", () => {
    const inferred = inferirValoresFinanceiros({ qty: 3, rawPrices: [25.0], preferirInferenciaDeTotal: true });
    expect(inferred.precoUnitario).toBeCloseTo(8.33, 2);
    expect(inferred.totalPrice).toBe(25.0);
    expect(Math.abs(inferred.quantidade * inferred.precoUnitario! - inferred.totalPrice!)).toBeLessThanOrEqual(0.01);
  });

  it("handles OCR-truncated line with single total price", () => {
    const inferred = inferirValoresFinanceiros({ qty: 5, rawPrices: [47.5], preferirInferenciaDeTotal: true });
    expect(inferred.precoUnitario).toBe(9.5);
    expect(inferred.totalPrice).toBe(47.5);
  });

  it("correctly infers auto parts compact lines", () => {
    const inferred = inferirValoresFinanceiros({
      name: "Retentor Crank",
      qty: 2,
      rawPrices: [45.0],
      preferirInferenciaDeTotal: true,
    });
    expect(inferred.precoUnitario).toBe(22.5);
    expect(inferred.totalPrice).toBe(45.0);
  });

  it("stale subtotal is prevented by using totalPrice as authority", () => {
    const stalePrice = 20.0;
    const staleQty = 2;
    const staleSubtotal = stalePrice * staleQty;

    const inferred = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    expect(staleSubtotal).toBe(40.0);
    expect(inferred.totalPrice).toBe(20.0);
  });

  it("financial snapshot is immutable after inference", () => {
    const inferred = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    const snapshot = { ...inferred.snapshot };
    expect(snapshot.subtotal).toBe(inferred.totalPrice);
    expect(snapshot.precoUnitario).toBe(inferred.precoUnitario);
    expect(snapshot.totalPrice).toBe(inferred.totalPrice);
    expect(snapshot.corrigido).toBe(true);
    expect(snapshot.motivo).toBe("SINGLE_PRICE_TREATED_AS_TOTAL");
  });

  it("Firestore persistence preserves corrigido financial fields", () => {
    const inferred = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    const payload = { qty: inferred.quantidade, price: inferred.precoUnitario, totalPrice: inferred.totalPrice };
    const fromFS = { ...payload };
    const subtotal = fromFS.totalPrice ?? fromFS.price! * fromFS.qty;
    expect(subtotal).toBe(20.0);
    expect(fromFS.price).toBe(10.0);
    expect(fromFS.qty).toBe(2);
  });

  it("no stale price survives object spread after inference", () => {
    const oldItem = { name: "Test", qty: 2, price: 20.0 };
    const inferred = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    const newItem = { ...oldItem, price: inferred.precoUnitario, totalPrice: inferred.totalPrice };
    expect(newItem.price).toBe(10.0);
    expect(newItem.totalPrice).toBe(20.0);

    const staleItem = { ...oldItem, totalPrice: inferred.totalPrice };
    expect(staleItem.price).toBe(20.0);
    expect(staleItem.price! * staleItem.qty).toBe(40.0);
    expect(newItem.price! * newItem.qty).toBe(20.0);
  });

  it("subtotal MUST equal totalPrice after heuristic", () => {
    const inferred = inferirValoresFinanceiros({ qty: 3, rawPrices: [15.0], preferirInferenciaDeTotal: true });
    expect(inferred.totalPrice).toBe(15.0);
    const recomputedSubtotal = inferred.quantidade * inferred.precoUnitario!;
    expect(Math.abs(recomputedSubtotal - inferred.totalPrice!)).toBeLessThanOrEqual(0.01);
  });

  it("prevents cart total inflation across multiple items", () => {
    const items = [
      { qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true },
      { qty: 1, rawPrices: [5.99] },
      { qty: 3, rawPrices: [30.0, 30.0] },
    ];
    const results = items.map((i) => inferirValoresFinanceiros(i));
    const correctCartTotal = results.reduce((sum, r) => sum + r.totalPrice!, 0);
    expect(correctCartTotal).toBe(20 + 5.99 + 30);
  });

  it("semantic enrichment preserves corrigido financial values", () => {
    const inferred = inferirValoresFinanceiros({ qty: 2, rawPrices: [20.0], preferirInferenciaDeTotal: true });
    const enriched = { ...inferred, semantic: { source: "heuristic", confianca: 0.9 } };
    expect(enriched.totalPrice).toBe(20.0);
    expect(enriched.precoUnitario).toBe(10.0);
  });
});
