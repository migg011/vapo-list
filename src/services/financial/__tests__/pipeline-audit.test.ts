import { describe, it, expect } from "vitest";
import { validateFinancialInvariant } from "../invariant";

// ─── Pipeline audit: stale propagation, object spread, subtotal immutability ───

describe("Financial pipeline audit — stale propagation", () => {
  // Simulates the exact scenario: "RETENTOR DE VALVULA ORIGINAL HONDA 2 20,00 20,00"
  it("detects parser collision when unitPrice == totalPrice with qty > 1", () => {
    // Simulate parser output: both prices are 20.00 (duplicated)
    const rawPrices = [20.0, 20.0];
    const qty = 2;

    // ParsedItem.price would be 20.00 (last extracted price)
    const extractedPrice = rawPrices[rawPrices.length - 1];

    // Before fix: no invariant → unitPrice = 20.00, total computed = 40.00
    const wrongTotal = extractedPrice * qty; // 40.00
    expect(wrongTotal).toBe(40.0);

    // After fix: invariant with rawPrices[0] as unitGuess, rawPrices[1] as totalGuess
    const unitGuess = rawPrices[0];
    const totalGuess = rawPrices[rawPrices.length - 1];
    const invariant = validateFinancialInvariant({
      qty,
      unitPrice: unitGuess,
      totalPrice: totalGuess,
    });

    // Invariant detects qty>1 && unitPrice≈totalPrice
    expect(invariant.adjustmentReason).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(invariant.unitPrice).toBe(10.0); // Corrected: 20.00 / 2
    expect(invariant.totalPrice).toBe(20.0); // Anchored: original total

    // Subtotal MUST equal totalPrice after correction
    const recomputedSubtotal = invariant.unitPrice * invariant.qty;
    expect(Math.abs(recomputedSubtotal - invariant.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("handles normal 2-price line correctly (unit != total)", () => {
    const rawPrices = [10.0, 20.0]; // unit=10, total=20
    const qty = 2;

    const unitGuess = rawPrices[0];
    const totalGuess = rawPrices[rawPrices.length - 1];
    const invariant = validateFinancialInvariant({
      qty,
      unitPrice: unitGuess,
      totalPrice: totalGuess,
    });

    // 2 × 10 = 20 → invariant holds
    expect(invariant.adjustmentReason).toBe("OK");
    expect(invariant.unitPrice).toBe(10.0);
    expect(invariant.totalPrice).toBe(20.0);

    // Subtotal invariant assertion
    const sub = invariant.unitPrice * invariant.qty;
    expect(Math.abs(sub - invariant.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("handles single-price line (no rawPrices)", () => {
    // Only one price extracted — no duplication detection possible
    const price = 5.99;
    const qty = 3;

    // Without totalPrice, invariant computes total = qty × unitPrice
    const invariant = validateFinancialInvariant({
      qty,
      unitPrice: price,
    });

    expect(invariant.adjustmentReason).toBe("OK");
    expect(invariant.unitPrice).toBe(5.99);
    expect(invariant.totalPrice).toBe(17.97); // 3 × 5.99

    // Subtotal invariant
    expect(Math.abs(invariant.unitPrice * invariant.qty - invariant.totalPrice)).toBeLessThanOrEqual(0.01);
  });

  it("subtotal is immutable after invariant correction", () => {
    // After invariant, subsequent computations MUST use corrected values
    const rawPrices = [20.0, 20.0];
    const qty = 2;

    const invariant = validateFinancialInvariant({
      qty,
      unitPrice: rawPrices[0],
      totalPrice: rawPrices[rawPrices.length - 1],
    });

    // Someone tries to recompute with OLD unitPrice (stale)
    const staleSubtotal = 20.0 * 2; // 40 — wrong!
    const correctSubtotal = invariant.unitPrice * invariant.qty; // 20 — correct

    expect(correctSubtotal).not.toBe(staleSubtotal);
    expect(correctSubtotal).toBe(invariant.totalPrice);
    expect(Math.abs(staleSubtotal - invariant.totalPrice)).toBeGreaterThan(0.01);
  });

  it("object spread does NOT preserve stale price", () => {
    // Simulating: const newItem = { ...oldItem, price: correctedPrice }
    const staleItem = { name: "Retentor", qty: 2, price: 20.0 };

    const invariant = validateFinancialInvariant({
      qty: staleItem.qty,
      unitPrice: staleItem.price,
      totalPrice: staleItem.price, // same value = duplication
    });

    // Correct spread pattern
    const correctedItem = {
      ...staleItem,
      price: invariant.unitPrice,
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

    const invariant = validateFinancialInvariant({
      qty,
      unitPrice: rawPrices[0],
      totalPrice: rawPrices[rawPrices.length - 1],
    });

    // qty=1, so UNIT_DUPLICATED rule doesn't trigger
    expect(invariant.adjustmentReason).toBe("OK");
    expect(invariant.unitPrice).toBe(5.0);
  });

  it("OCR collision: 3 identical prices with qty=3", () => {
    const rawPrices = [15.0, 15.0, 15.0]; // 3 prices, all same
    const qty = 3;

    const invariant = validateFinancialInvariant({
      qty,
      unitPrice: rawPrices[rawPrices.length - 2], // second-to-last = 15
      totalPrice: rawPrices[rawPrices.length - 1], // last = 15
    });

    expect(invariant.adjustmentReason).toBe("UNIT_DUPLICATED_FROM_TOTAL");
    expect(invariant.unitPrice).toBe(5.0); // 15/3
    expect(invariant.totalPrice).toBe(15.0);

    // Subtotal immutability
    expect(invariant.unitPrice * invariant.qty).toBe(invariant.totalPrice);
  });

  it("TOTAL_PRIORIZED_RECALCULATION: unit price does not match qty*total", () => {
    const rawPrices = [0.75, 1.0]; // unit=0.75, total=1.0 but qty=7
    const qty = 7;

    const invariant = validateFinancialInvariant({
      qty,
      unitPrice: rawPrices[0],
      totalPrice: rawPrices[rawPrices.length - 1],
    });

    // 7 × 0.75 = 5.25 ≠ 1.00 → divergence
    expect(invariant.adjustmentReason).toBe("TOTAL_PRIORIZED_RECALCULATION");
    expect(invariant.unitPrice).toBeCloseTo(0.14, 2);
    expect(invariant.totalPrice).toBe(1.0);

    // Subtotal stability: corrected unitPrice may not multiply perfectly back
    // due to 2-decimal rounding, but totalPrice remains authoritative
    expect(invariant.totalPrice).toBe(1.0);
    expect(invariant.unitPrice).toBeCloseTo(0.14, 2);
  });

  it("Firestore payload MUST NOT contain stale financial fields", () => {
    // Simulate Firestore document creation after invariant correction
    const invariant = validateFinancialInvariant({
      qty: 2,
      unitPrice: 20.0,
      totalPrice: 20.0,
    });

    // Payload sent to Firestore
    const firestorePayload = {
      qty: invariant.qty,
      price: invariant.unitPrice,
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
    const unitPrice = 20.0;
    const totalPrice = 20.0;

    const results = Array.from({ length: 5 }, () =>
      validateFinancialInvariant({ qty, unitPrice, totalPrice }),
    );

    results.forEach((r) => {
      expect(r.adjustmentReason).toBe("UNIT_DUPLICATED_FROM_TOTAL");
      expect(r.unitPrice).toBe(10.0);
      expect(r.totalPrice).toBe(20.0);
      expect(Math.abs(r.unitPrice * r.qty - r.totalPrice)).toBeLessThanOrEqual(0.01);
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
      const lastIdx = item.rawPrices.length - 1;
      const unitGuess = item.rawPrices[lastIdx - 1];
      const totalGuess = item.rawPrices[lastIdx];
      const invariant = validateFinancialInvariant({
        name: item.name,
        qty: item.qty,
        unitPrice: unitGuess,
        totalPrice: totalGuess,
      });
      finalPrice = invariant.unitPrice;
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
      const lastIdx = item.rawPrices.length - 1;
      const unitGuess = item.rawPrices[lastIdx - 1];
      const totalGuess = item.rawPrices[lastIdx];
      const invariant = validateFinancialInvariant({
        name: item.name,
        qty: item.qty,
        unitPrice: unitGuess,
        totalPrice: totalGuess,
      });
      finalPrice = invariant.unitPrice;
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
    const invariant = validateFinancialInvariant({
      qty: 3,
      unitPrice: 30.0,
      totalPrice: 30.0, // same value, qty=3 → DUPLICATED
    });

    // Store in Firestore
    const stored = {
      qty: invariant.qty,
      price: invariant.unitPrice,
      totalPrice: invariant.totalPrice,
    };

    // Read back from Firestore
    const fromFirestore = { ...stored };

    // Downstream computation
    const subtotal = fromFirestore.totalPrice ?? (fromFirestore.price * fromFirestore.qty);

    // Must be correct
    expect(subtotal).toBe(30.0);
    expect(stored.price).toBe(10.0); // corrected
    expect(stored.totalPrice).toBe(30.0);
    expect(fromFirestore.price * fromFirestore.qty).toBe(30.0);
  });
});
