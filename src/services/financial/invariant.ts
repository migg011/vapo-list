import { MAX_PRICE, MAX_QTY } from "@/constants/financial";
import type {
  AdjustmentReason,
  FinancialInvariantInput,
  FinancialInvariantOutput,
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

  // Rule 1: Q > 1 and V_unit === V_total (within epsilon)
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

  // Check invariant: |Q × V_unit - V_total| ≤ 0.01
  const expectedTotal = Math.round(qty * unitPrice * 100) / 100;
  const diff = Math.abs(expectedTotal - totalPrice);

  if (diff > EPSILON) {
    // Rule 2: Trust V_total, recalculate V_unit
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

  // Invariant holds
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
