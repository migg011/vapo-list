export interface FinancialMetrics {
  singlePriceInferenceCount: number;
  financialCollisionCorrections: number;
  staleSubtotalPrevented: number;
  downstreamRecalculationBlocked: number;
  invariantViolations: number;
  parserPriceAmbiguities: number;
  /** Semantic enrichment payloads discarded because the item changed after scheduling */
  semanticGuardDiscardStale: number;
  /** Semantic enrichment payloads discarded because the item was already enriched */
  semanticGuardAlreadyEnriched: number;
  /** Semantic enrichment payloads blocked because they contained financial fields */
  semanticGuardBlockFinancialField: number;
  /** Items where financial monotonicity was enforced (totalPrice = qty × price) */
  semanticGuardFinancialMonotonicity: number;
  /** Semantic enrichment payloads successfully applied */
  semanticGuardApplied: number;
}

const metrics: FinancialMetrics = {
  singlePriceInferenceCount: 0,
  financialCollisionCorrections: 0,
  staleSubtotalPrevented: 0,
  downstreamRecalculationBlocked: 0,
  invariantViolations: 0,
  parserPriceAmbiguities: 0,
  semanticGuardDiscardStale: 0,
  semanticGuardAlreadyEnriched: 0,
  semanticGuardBlockFinancialField: 0,
  semanticGuardFinancialMonotonicity: 0,
  semanticGuardApplied: 0,
};

export function recordFinancialMetric(
  key: keyof FinancialMetrics,
  increment: number = 1,
): void {
  if (increment < 0) return;
  metrics[key] += increment;
}

export function getFinancialMetrics(): Readonly<FinancialMetrics> {
  return { ...metrics };
}

export function resetFinancialMetrics(): void {
  for (const key of Object.keys(metrics) as (keyof FinancialMetrics)[]) {
    metrics[key] = 0;
  }
}

export function logFinancialMetrics(): void {
  /* console output removed — kept for future integration */
}
