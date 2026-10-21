export interface FingerprintSemantico {
  versao: "v1";
  marca: string;
  produto: string;
  variante: string;
  volume: string;
  bruto: string;
}

export type FonteDoFingerprint = "heuristic" | "ai" | "fallback" | "manual";

export interface ConfiancaSemantica {
  level: "high" | "medium" | "low";
  score: number;
}

export interface EntradaDoDicionarioSemantico {
  canonicalFingerprint: string;
  canonicalName: string;
  displayName: string;
  categoryId: string;
  categoryLabel: string;
  source: FonteDoFingerprint;
  confidence: ConfiancaSemantica;
  reviewed: boolean;
  updatedAt: number;
  normalizerVersion: string;
  eans?: string[];
}

export interface ResultadoDaBuscaSemantica {
  acerto: boolean;
  entrada?: EntradaDoDicionarioSemantico;
  fingerprint: string;
}
