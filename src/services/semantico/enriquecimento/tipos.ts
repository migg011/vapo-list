export interface ItemDeEnriquecimento {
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

export type PrioridadeDeEnriquecimento = "high" | "medium" | "low";

export interface TarefaDeEnriquecimento {
  item: ItemDeEnriquecimento;
  priority: PrioridadeDeEnriquecimento;
  score: number;
}
