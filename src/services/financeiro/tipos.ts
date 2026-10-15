export type MotivoDoAjuste =
  | "OK"
  | "UNIT_DUPLICATED_FROM_TOTAL"
  | "TOTAL_PRIORIZED_RECALCULATION"
  | "SINGLE_PRICE_TREATED_AS_TOTAL";

export type ConfiancaFinanceira =
  | "EXPLICIT_UNIT"
  | "DERIVED_FROM_TOTAL"
  | "COLLISION_CORRECTED"
  | "HEURISTIC_TOTAL_INFERENCE";

export interface IntegridadeFinanceira {
  corrigido: boolean;
  motivo: MotivoDoAjuste;
  precoUnitarioOriginal?: number;
  precoTotalOriginal?: number;
  invarianteAplicada: boolean;
}

export interface EntradaDaInvarianteFinanceira {
  name?: string;
  qty: number;
  precoUnitario: number;
  totalPrice?: number;
}

export interface SaidaDaInvarianteFinanceira {
  name?: string;
  qty: number;
  precoUnitario: number;
  totalPrice: number;
  motivoDoAjuste: MotivoDoAjuste;
  entradaBruta?: {
    precoUnitario: number;
    totalPrice?: number;
  };
}

export interface EntradaDaInferenciaFinanceira {
  name?: string;
  qty: number;
  rawPrices: number[];
  price?: number;
  /** When true (NFC-e / OCR mode), a single price with qty>1 is treated as
   *  totalPrice and precoUnitario is derivado. When false (manual text mode),
   *  single price is treated as precoUnitario and totalPrice = qty × precoUnitario. */
  preferirInferenciaDeTotal?: boolean;
}

export interface SnapshotFinanceiro {
  quantidade: number;
  precoUnitario: number | null;
  totalPrice: number | null;
  subtotal: number | null;
  corrigido: boolean;
  motivo: MotivoDoAjuste | null;
  invarianteAplicada: boolean;
  valoresOriginais: {
    precoUnitario: number | null;
    totalPrice: number | null;
    qty: number;
    rawPrices: number[];
  };
}

export interface ResultadoDaInferenciaFinanceira {
  quantidade: number;
  precoUnitario: number | null;
  totalPrice: number | null;
  confianca: ConfiancaFinanceira | null;
  corrigido: boolean;
  motivo: MotivoDoAjuste | null;
  invarianteAplicada: boolean;
  valoresOriginais: {
    qty: number;
    rawPrices: number[];
    precoUnitario: number | null;
    totalPrice: number | null;
  };
  snapshot: SnapshotFinanceiro;
}
