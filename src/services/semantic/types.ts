export interface SemanticFingerprint {
  version: "v1";
  brand: string;
  product: string;
  variant: string;
  volume: string;
  raw: string;
}

export type FingerprintSource = "heuristic" | "ai" | "fallback" | "manual";

export interface Confidence {
  level: "high" | "medium" | "low";
  score: number;
}

export interface RevisionSnapshot {
  displayName?: string;
  categoryId?: string;
  confidence?: Confidence;
  source?: FingerprintSource;
}

export interface SemanticDictionaryEntry {
  canonicalFingerprint: string;
  canonicalName: string;
  displayName: string;
  categoryId: string;
  categoryLabel: string;
  source: FingerprintSource;
  confidence: Confidence;
  reviewed: boolean;
  updatedAt: number;
  normalizerVersion: string;
  eans?: string[];
  revision?: {
    previousSnapshot?: RevisionSnapshot;
    changeReason?: string;
    changedBy?: string;
    version: number;
  };
}

export interface SemanticLookupResult {
  hit: boolean;
  entry?: SemanticDictionaryEntry;
  fingerprint: string;
}
