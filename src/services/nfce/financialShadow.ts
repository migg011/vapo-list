/**
 * Financial Shadow — Princípio da Sombra Monetária
 *
 * Absorve o valor monetário bruto de itens voláteis sob a categoria
 * genérica "ajustes_nao_classificados" para manter os gráficos de
 * gastos corretos, sem distorcer o motor estatístico de predição
 * de consumo (que ignora itens sem identidade semântica).
 *
 * Regras:
 * - Itens voláteis são contabilizados no total de gastos
 * - Categoria "ajustes_nao_classificados" não alimenta predição
 * - Itens não-voláteis passam pelo pipeline normal
 * - O shadow report pode ser mergeado nos dados financeiros
 */

import type {
  BatchItemWithPrice,
  FinancialShadowItem,
  FinancialShadowReport,
} from "./forensicTypes";

export interface ShadowInputItem {
  name: string;
  totalPrice: number;
  isVolatile: boolean;
  deterministicId: string;
  rawName?: string;
  accessKey: string;
}

/**
 * Processa um lote de itens e gera o relatório de sombra financeira.
 *
 * Itens voláteis são absorvidos sob "ajustes_nao_classificados".
 * O relatório pode ser mergeado nos dados financeiros para
 * manter a acurácia dos gráficos de gastos.
 *
 * @param items - Itens do lote com preço e flag de volatilidade
 * @param accessKey - Chave de acesso da NFC-e
 * @returns Relatório de sombra financeira
 */
export function computeFinancialShadow(
  items: ShadowInputItem[],
  accessKey: string,
): FinancialShadowReport {
  const volatileItems = items.filter((i) => i.isVolatile);
  const nonVolatileItems = items.filter((i) => !i.isVolatile);

  const totalNonVolatileValue = nonVolatileItems.reduce(
    (sum, i) => sum + i.totalPrice,
    0,
  );
  const totalVolatileValue = volatileItems.reduce(
    (sum, i) => sum + i.totalPrice,
    0,
  );
  const totalValue = totalNonVolatileValue + totalVolatileValue;

  const shadowItems: FinancialShadowItem[] = volatileItems.map((item) => ({
    rawName: item.rawName ?? item.name,
    totalPrice: item.totalPrice,
    categoria: "ajustes_nao_classificados" as const,
    accessKey,
    deterministicId: item.deterministicId,
    isQuarantined: true,
  }));

  return {
    totalShadowValue: totalVolatileValue,
    volatileCount: volatileItems.length,
    totalCount: items.length,
    shadowPercentage: totalValue > 0
      ? Math.round((totalVolatileValue / totalValue) * 10000) / 100
      : 0,
    items: shadowItems,
    accessKey,
  };
}

/**
 * Mescla um shadow report nos dados financeiros existentes.
 * Útil para o motor de saúde financeira absorver voláteis.
 *
 * @param existingData - Dados financeiros existentes (categoria → valor)
 * @param report - Shadow report a ser mesclado
 * @returns Dados financeiros atualizados com shadow incorporado
 */
export function mergeShadowIntoFinancialData(
  existingData: Record<string, number>,
  report: FinancialShadowReport,
): Record<string, number> {
  const merged = { ...existingData };

  // Adiciona o shadow total à categoria de ajustes
  const currentAjustes = merged["ajustes_nao_classificados"] ?? 0;
  merged["ajustes_nao_classificados"] = currentAjustes + report.totalShadowValue;

  return merged;
}

/**
 * Extrai o total de gastos classificáveis (não-sombra) do shadow report.
 * Útil para saber quanto do gasto total tem identidade semântica.
 */
export function extractClassifiedTotal(
  items: ShadowInputItem[],
): number {
  return items
    .filter((i) => !i.isVolatile)
    .reduce((sum, i) => sum + i.totalPrice, 0);
}

/**
 * Extrai o total de gastos não-classificáveis (sombra) do shadow report.
 */
export function extractShadowTotal(
  items: ShadowInputItem[],
): number {
  return items
    .filter((i) => i.isVolatile)
    .reduce((sum, i) => sum + i.totalPrice, 0);
}
