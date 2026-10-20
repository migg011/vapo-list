/**
 * useEstatisticasDaLista.ts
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

interface ResultadoDasEstatisticasDaLista {
  estatisticas: ShoppingStats;
  itensPorCategoria: GrupoDeItensPorCategoria[];
  relatoriosPorCategoria: ReturnType<typeof gerarRelatorioPorCategoria>;
}

export function useEstatisticasDaLista(
  items: Item[],
  categories: Category[],
): ResultadoDasEstatisticasDaLista {
  const estatisticas = useMemo<ShoppingStats>(
    () => calcularEstatisticasDaLista(items),
    [items],
  );

  const itensPorCategoria = useMemo<GrupoDeItensPorCategoria[]>(
    () => agruparItensPorCategoria(items, categories),
    [items, categories],
  );

  const relatoriosPorCategoria = useMemo(
    () => gerarRelatorioPorCategoria(items, categories),
    [items, categories],
  );

  return {
    estatisticas,
    itensPorCategoria,
    relatoriosPorCategoria,
  };
}
