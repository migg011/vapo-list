export interface MetricasFinanceiras {
  inferenciasDePrecoUnico: number;
  correcoesDeColisaoFinanceira: number;
  subtotaisObsoletosImpedidos: number;
  recalculosDerivadosBloqueados: number;
  violacoesDeInvariante: number;
  ambiguidadesDePrecoNoParser: number;
  /** Semantic enrichment payloads descartado because the item alterou after scheduling */
  guardaSemanticaDescartesObsoletos: number;
  /** Semantic enrichment payloads descartado because the item was already enriched */
  guardaSemanticaJaEnriquecidos: number;
  /** Semantic enrichment payloads blocked because they contained financial fields */
  guardaSemanticaBloqueiosDeCampoFinanceiro: number;
  /** Items where financial monotonicity was enforced (totalPrice = qty × price) */
  guardaSemanticaMonotonicidadeFinanceira: number;
  /** Semantic enrichment payloads successfully aplicado */
  guardaSemanticaAplicados: number;
}

const metrics: MetricasFinanceiras = {
  inferenciasDePrecoUnico: 0,
  correcoesDeColisaoFinanceira: 0,
  subtotaisObsoletosImpedidos: 0,
  recalculosDerivadosBloqueados: 0,
  violacoesDeInvariante: 0,
  ambiguidadesDePrecoNoParser: 0,
  guardaSemanticaDescartesObsoletos: 0,
  guardaSemanticaJaEnriquecidos: 0,
  guardaSemanticaBloqueiosDeCampoFinanceiro: 0,
  guardaSemanticaMonotonicidadeFinanceira: 0,
  guardaSemanticaAplicados: 0,
};

export function registrarMetricaFinanceira(
  key: keyof MetricasFinanceiras,
  incremento: number = 1,
): void {
  if (incremento < 0) return;
  metrics[key] += incremento;
}

export function obterMetricasFinanceiras(): Readonly<MetricasFinanceiras> {
  return { ...metrics };
}

export function reiniciarMetricasFinanceiras(): void {
  for (const key of Object.keys(metrics) as (keyof MetricasFinanceiras)[]) {
    metrics[key] = 0;
  }
}

export function imprimirMetricasFinanceiras(): void {
  /* console output removed — kept for future integration */
}
