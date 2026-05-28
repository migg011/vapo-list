export interface FinancialMetrics {
  singlePriceInferenceCount: number;
  financialCollisionCorrections: number;
  staleSubtotalPrevented: number;
  downstreamRecalculationBlocked: number;
  invariantViolations: number;
  parserPriceAmbiguities: number;
}

const metrics: FinancialMetrics = {
  singlePriceInferenceCount: 0,
  financialCollisionCorrections: 0,
  staleSubtotalPrevented: 0,
  downstreamRecalculationBlocked: 0,
  invariantViolations: 0,
  parserPriceAmbiguities: 0,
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
  console.log("[FinancialMetrics]", JSON.stringify(metrics, null, 2));
}
