import { MAX_PRICE, MAX_QTY } from "@/constants/financial";
import { recordFinancialMetric } from "./metrics";
import type {
  AdjustmentReason,
  FinancialInvariantInput,
  FinancialInvariantOutput,
  FinancialInferenceInput,
  FinancialInferenceResult,
  FinancialConfidence,
  FinancialSnapshot,
} from "./types";

const EPSILON = 0.01;

function sanitizeQty(raw: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || isNaN(raw) || raw < 1)
    return 1;
  return Math.min(Math.round(raw), MAX_QTY);
}

function sanitizePrice(raw: number): number {
  if (
    typeof raw !== "number" ||
    !Number.isFinite(raw) ||
    isNaN(raw) ||
    raw < 0
  )
    return 0;
  return Math.min(Math.round(raw * 100) / 100, MAX_PRICE);
}

function sanitizeTotalPrice(raw: unknown): number | undefined {
  if (
    raw === undefined ||
    raw === null ||
    typeof raw !== "number" ||
    !Number.isFinite(raw) ||
    isNaN(raw) ||
    raw < 0
  ) {
    return undefined;
  }
  return Math.round(raw * 100) / 100;
}

export function validateFinancialInvariant(
  input: FinancialInvariantInput,
): FinancialInvariantOutput {
  const { name } = input;
  const qty = sanitizeQty(input.qty);
  const unitPrice = sanitizePrice(input.unitPrice);
  const rawTotalPrice = sanitizeTotalPrice(input.totalPrice);

  const totalPrice =
    rawTotalPrice !== undefined
      ? Math.min(rawTotalPrice, MAX_PRICE * MAX_QTY)
      : Math.round(qty * unitPrice * 100) / 100;

  const rawInput = {
    unitPrice: input.unitPrice,
    totalPrice: input.totalPrice,
  };

  if (qty > 1 && Math.abs(unitPrice - totalPrice) < EPSILON) {
    const correctedUnitPrice = Math.min(
      Math.round((totalPrice / qty) * 100) / 100,
      MAX_PRICE,
    );
    return {
      name,
      qty,
      unitPrice: correctedUnitPrice,
      totalPrice,
      adjustmentReason: "UNIT_DUPLICATED_FROM_TOTAL" as AdjustmentReason,
      rawInput,
    };
  }

  const expectedTotal = Math.round(qty * unitPrice * 100) / 100;
  const diff = Math.abs(expectedTotal - totalPrice);

  if (diff > EPSILON) {
    const correctedUnitPrice = Math.min(
      Math.round((totalPrice / qty) * 100) / 100,
      MAX_PRICE,
    );
    return {
      name,
      qty,
      unitPrice: correctedUnitPrice,
      totalPrice,
      adjustmentReason: "TOTAL_PRIORIZED_RECALCULATION" as AdjustmentReason,
      rawInput,
    };
  }

  return {
    name,
    qty,
    unitPrice,
    totalPrice,
    adjustmentReason: "OK" as AdjustmentReason,
    rawInput,
  };
}

export function validateFinancialInvariantBatch(
  items: FinancialInvariantInput[],
): FinancialInvariantOutput[] {
  return items.map((item) => validateFinancialInvariant(item));
}

function buildSnapshot(
  quantity: number,
  unitPrice: number | null,
  totalPrice: number | null,
  corrected: boolean,
  reason: AdjustmentReason | null,
  invariantApplied: boolean,
  originalQty: number,
  originalUnitPrice: number | null,
  originalTotalPrice: number | null,
  rawPrices: number[],
): FinancialSnapshot {
  const subtotal =
    unitPrice !== null && totalPrice !== null
      ? Math.min(totalPrice, MAX_PRICE * MAX_QTY)
      : null;
  return {
    quantity,
    unitPrice,
    totalPrice,
    subtotal,
    corrected,
    reason,
    invariantApplied,
    originalValues: {
      unitPrice: originalUnitPrice,
      totalPrice: originalTotalPrice,
      qty: originalQty,
      rawPrices,
    },
  };
}

function confidenceFromReason(
  reason: AdjustmentReason,
): FinancialConfidence {
  switch (reason) {
    case "OK":
      return "EXPLICIT_UNIT";
    case "UNIT_DUPLICATED_FROM_TOTAL":
      return "COLLISION_CORRECTED";
    case "TOTAL_PRIORIZED_RECALCULATION":
      return "DERIVED_FROM_TOTAL";
    case "SINGLE_PRICE_TREATED_AS_TOTAL":
      return "HEURISTIC_TOTAL_INFERENCE";
  }
}

// ─── Main inferential entry point ───────────────────────────────
//
// Accepts raw parser data (qty, rawPrices[]) and returns the
// best financial inference with confidence metadata.
//
// Heuristic matrix:
//
//   rawPrices.length | qty   | behavior
//   ─────────────────┼───────┼──────────────────────────────────────
//   0                | any   | No inference possible; returns nulls
//   1                | 1     | unitPrice = totalPrice = rawPrices[0]
//   1                | >1    | SINGLE_PRICE_TREATED_AS_TOTAL
//   2+               | any   | Delegates to validateFinancialInvariant
//
export function inferFinancialValues(
  input: FinancialInferenceInput,
): FinancialInferenceResult {
  const { name } = input;
  const originalQty = input.qty;
  const rawPrices = [...input.rawPrices];
  const originalUnitPrice: number | null = input.price ?? null;
  const originalTotalPrice: number | null =
    rawPrices.length > 0 ? rawPrices[rawPrices.length - 1] : null;

  // ── No prices at all ─────────────────────────────────────
  if (rawPrices.length === 0) {
    const result: FinancialInferenceResult = {
      quantity: originalQty,
      unitPrice: null,
      totalPrice: null,
      confidence: null,
      corrected: false,
      reason: null,
      invariantApplied: false,
      originalValues: {
        qty: originalQty,
        rawPrices,
        unitPrice: originalUnitPrice,
        totalPrice: originalTotalPrice,
      },
      snapshot: buildSnapshot(
        originalQty, null, null, false, null, false,
        originalQty, originalUnitPrice, originalTotalPrice, rawPrices,
      ),
    };
    return result;
  }

  // ── Single price with qty=1 ──────────────────────────────
  if (rawPrices.length === 1 && originalQty <= 1) {
    const unitPrice = sanitizePrice(rawPrices[0]);
    const totalPrice = Math.round(unitPrice * 1 * 100) / 100;
    const result: FinancialInferenceResult = {
      quantity: 1,
      unitPrice,
      totalPrice,
      confidence: "EXPLICIT_UNIT",
      corrected: false,
      reason: "OK",
      invariantApplied: true,
      originalValues: {
        qty: originalQty,
        rawPrices,
        unitPrice: originalUnitPrice,
        totalPrice: originalTotalPrice,
      },
      snapshot: buildSnapshot(
        1, unitPrice, totalPrice, false, "OK", true,
        originalQty, originalUnitPrice, originalTotalPrice, rawPrices,
      ),
    };
    return result;
  }

  // ── HEURISTIC: Single price with qty > 1 ─────────────────
  // When preferTotalInference is true (NFC-e / OCR mode), a single price
  // with qty > 1 is treated as the line TOTAL and unitPrice is derived.
  // When false (manual text mode), the single price is treated as unitPrice.
  if (rawPrices.length === 1 && originalQty > 1) {
    if (input.preferTotalInference) {
      const singlePrice = sanitizePrice(rawPrices[0]);
      const derivedUnit = sanitizePrice(singlePrice / originalQty);

      recordFinancialMetric("singlePriceInferenceCount");

      return {
        quantity: originalQty,
        unitPrice: derivedUnit,
        totalPrice: singlePrice,
        confidence: "HEURISTIC_TOTAL_INFERENCE" as FinancialConfidence,
        corrected: true,
        reason: "SINGLE_PRICE_TREATED_AS_TOTAL" as AdjustmentReason,
        invariantApplied: true,
        originalValues: {
          qty: originalQty,
          rawPrices,
          unitPrice: originalUnitPrice,
          totalPrice: originalTotalPrice,
        },
        snapshot: buildSnapshot(
          originalQty, derivedUnit, singlePrice, true,
          "SINGLE_PRICE_TREATED_AS_TOTAL", true,
          originalQty, originalUnitPrice, originalTotalPrice, rawPrices,
        ),
      };
    }

    // Manual text mode: single price is unitPrice, total = qty × unitPrice
    const unitPrice = sanitizePrice(rawPrices[0]);
    const totalPrice = Math.round(originalQty * unitPrice * 100) / 100;
    return {
      quantity: originalQty,
      unitPrice,
      totalPrice,
      confidence: "EXPLICIT_UNIT" as FinancialConfidence,
      corrected: false,
      reason: "OK" as AdjustmentReason,
      invariantApplied: true,
      originalValues: {
        qty: originalQty,
        rawPrices,
        unitPrice: originalUnitPrice,
        totalPrice: originalTotalPrice,
      },
      snapshot: buildSnapshot(
        originalQty, unitPrice, totalPrice, false, "OK", true,
        originalQty, originalUnitPrice, originalTotalPrice, rawPrices,
      ),
    };
  }

  // ── Multiple prices: delegate to invariant ───────────────
  const lastIdx = rawPrices.length - 1;
  const unitGuess = rawPrices[lastIdx - 1];
  const totalGuess = rawPrices[lastIdx];

  const invariant = validateFinancialInvariant({
    name,
    qty: originalQty,
    unitPrice: unitGuess,
    totalPrice: totalGuess,
  });

  const reason = invariant.adjustmentReason;
  const corrected = reason !== "OK";

  if (corrected) {
    if (reason === "UNIT_DUPLICATED_FROM_TOTAL") {
      recordFinancialMetric("financialCollisionCorrections");
    } else if (reason === "TOTAL_PRIORIZED_RECALCULATION") {
      recordFinancialMetric("invariantViolations");
    }
    recordFinancialMetric("parserPriceAmbiguities");
  }

  const result: FinancialInferenceResult = {
    quantity: invariant.qty,
    unitPrice: invariant.unitPrice,
    totalPrice: invariant.totalPrice,
    confidence: confidenceFromReason(reason),
    corrected,
    reason,
    invariantApplied: true,
    originalValues: {
      qty: originalQty,
      rawPrices,
      unitPrice: originalUnitPrice,
      totalPrice: originalTotalPrice,
    },
    snapshot: buildSnapshot(
      invariant.qty, invariant.unitPrice, invariant.totalPrice,
      corrected, reason, true,
      originalQty, originalUnitPrice, originalTotalPrice, rawPrices,
    ),
  };
  return result;
}

export function inferFinancialValuesBatch(
  items: FinancialInferenceInput[],
): FinancialInferenceResult[] {
  return items.map((item) => inferFinancialValues(item));
}
