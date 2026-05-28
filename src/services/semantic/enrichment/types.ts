export interface EnrichmentItem {
  fingerprint: string;
  rawName: string;
  categoryId: string;
  source: string;
  confidence: { level: string; score: number };
  occurrences: number;
  eligibleAt: number;
  status: "pending" | "processing" | "completed" | "failed" | "dead";
  retries?: number;
}

export type EnrichmentPriority = "high" | "medium" | "low";

export interface EnrichmentJob {
  item: EnrichmentItem;
  priority: EnrichmentPriority;
  score: number;
}
