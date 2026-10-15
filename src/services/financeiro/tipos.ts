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
  /** Quando true (modo NFC-e / OCR), um preço único com qty>1 é tratado como
   *  precoTotal e o precoUnitario é derivado. Quando false (modo texto manual),
   *  o preço único é tratado como precoUnitario e precoTotal = qty × precoUnitario. */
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
