export type AdjustmentReason =
  | "OK"
  | "UNIT_DUPLICATED_FROM_TOTAL"
  | "TOTAL_PRIORIZED_RECALCULATION";

export interface FinancialIntegrity {
  corrected: boolean;
  reason: AdjustmentReason;
  originalUnitPrice?: number;
  originalTotalPrice?: number;
  invariantApplied: boolean;
}

export interface FinancialInvariantInput {
  name?: string;
  qty: number;
  unitPrice: number;
  totalPrice?: number;
}

export interface FinancialInvariantOutput {
  name?: string;
  qty: number;
  unitPrice: number;
  totalPrice: number;
  adjustmentReason: AdjustmentReason;
  rawInput?: {
    unitPrice: number;
    totalPrice?: number;
  };
}
