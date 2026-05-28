export type AdjustmentReason =
  | "OK"
  | "UNIT_DUPLICATED_FROM_TOTAL"
  | "TOTAL_PRIORIZED_RECALCULATION"
  | "SINGLE_PRICE_TREATED_AS_TOTAL";

export type FinancialConfidence =
  | "EXPLICIT_UNIT"
  | "DERIVED_FROM_TOTAL"
  | "COLLISION_CORRECTED"
  | "HEURISTIC_TOTAL_INFERENCE";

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

export interface FinancialInferenceInput {
  name?: string;
  qty: number;
  rawPrices: number[];
  price?: number;
  /** When true (NFC-e / OCR mode), a single price with qty>1 is treated as
   *  totalPrice and unitPrice is derived. When false (manual text mode),
   *  single price is treated as unitPrice and totalPrice = qty × unitPrice. */
  preferTotalInference?: boolean;
}

export interface FinancialSnapshot {
  quantity: number;
  unitPrice: number | null;
  totalPrice: number | null;
  subtotal: number | null;
  corrected: boolean;
  reason: AdjustmentReason | null;
  invariantApplied: boolean;
  originalValues: {
    unitPrice: number | null;
    totalPrice: number | null;
    qty: number;
    rawPrices: number[];
  };
}

export interface FinancialInferenceResult {
  quantity: number;
  unitPrice: number | null;
  totalPrice: number | null;
  confidence: FinancialConfidence | null;
  corrected: boolean;
  reason: AdjustmentReason | null;
  invariantApplied: boolean;
  originalValues: {
    qty: number;
    rawPrices: number[];
    unitPrice: number | null;
    totalPrice: number | null;
  };
  snapshot: FinancialSnapshot;
}
