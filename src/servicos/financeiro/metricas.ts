export interface MetricasFinanceiras {
  inferenciasDePrecoUnico: number;
  correcoesDeColisaoFinanceira: number;
  subtotaisObsoletosImpedidos: number;
  recalculosDerivadosBloqueados: number;
  violacoesDeInvariante: number;
  ambiguidadesDePrecoNoParser: number;
  /** Cargas de enriquecimento semântico descartadas porque o item mudou após o agendamento */
  guardaSemanticaDescartesObsoletos: number;
  /** Cargas de enriquecimento semântico descartadas porque o item já estava enriquecido */
  guardaSemanticaJaEnriquecidos: number;
  /** Cargas de enriquecimento semântico bloqueadas por conterem campos financeiros */
  guardaSemanticaBloqueiosDeCampoFinanceiro: number;
  /** Itens em que a monotonia financeira foi imposta (precoTotal = qty × preco) */
  guardaSemanticaMonotonicidadeFinanceira: number;
  /** Cargas de enriquecimento semântico aplicadas com sucesso */
  guardaSemanticaAplicados: number;
}

const metricas: MetricasFinanceiras = {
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
  chave: keyof MetricasFinanceiras,
  incremento: number = 1,
): void {
  if (incremento < 0) return;
  metricas[chave] += incremento;
}

export function obterMetricasFinanceiras(): Readonly<MetricasFinanceiras> {
  return { ...metricas };
}

export function reiniciarMetricasFinanceiras(): void {
  for (const chave of Object.keys(metricas) as (keyof MetricasFinanceiras)[]) {
    metricas[chave] = 0;
  }
}

export function imprimirMetricasFinanceiras(): void {
  /* saída de console removida — mantida para integração futura */
}
