/**
 * useShoppingListStats.ts
 *
 * RESPONSABILIDADE ÚNICA: expor os cálculos derivados da lista, memoizados.
 *
 * A regra de negócio vive em `@/services/analises/calculos` (domínio puro);
 * este hook é só a casca que memoiza para não provocar re-renders desnecessários.
 *
 * Entrada: items[], categories[]
 * Saída: stats memoizados (não deve causar re-renders desnecessários)
 */

import { useMemo } from "react";
import type { Item, Category, ShoppingStats } from "@/types";
import {
  calcularEstatisticasDaLista,
  agruparItensPorCategoria,
  gerarRelatorioPorCategoria,
} from "@/services/analises/calculos";
import type { GrupoDeItensPorCategoria } from "@/services/analises/tipos";

interface UseShoppingListStatsResult {
  stats: ShoppingStats;
  itemsByCategory: GrupoDeItensPorCategoria[];
  categoryReports: ReturnType<typeof gerarRelatorioPorCategoria>;
}

export function useShoppingListStats(
  items: Item[],
  categories: Category[],
): UseShoppingListStatsResult {
  const stats = useMemo<ShoppingStats>(
    () => calcularEstatisticasDaLista(items),
    [items],
  );

  const itemsByCategory = useMemo<GrupoDeItensPorCategoria[]>(
    () => agruparItensPorCategoria(items, categories),
    [items, categories],
  );

  const categoryReports = useMemo(
    () => gerarRelatorioPorCategoria(items, categories),
    [items, categories],
  );

  return {
    stats,
    itemsByCategory,
    categoryReports,
  };
}
