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

export interface InstantaneaDaRevisao {
  displayName?: string;
  categoryId?: string;
  confidence?: ConfiancaSemantica;
  source?: FonteDoFingerprint;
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
  revision?: {
    previousSnapshot?: InstantaneaDaRevisao;
    changeReason?: string;
    changedBy?: string;
    version: number;
  };
}

export interface ResultadoDaBuscaSemantica {
  acerto: boolean;
  entrada?: EntradaDoDicionarioSemantico;
  fingerprint: string;
}
