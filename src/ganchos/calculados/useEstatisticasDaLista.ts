/**
 * useEstatisticasDaLista.ts
 *
 * RESPONSABILIDADE ÚNICA: expor os cálculos derivados da lista, memoizados.
 *
 * A regra de negócio vive em `@/servicos/analises/calculos` (domínio puro);
 * este hook é só a casca que memoiza para não provocar re-renders desnecessários.
 *
 * Entrada: itens[], categorias[]
 * Saída: estatísticas memoizadas (não deve causar re-renders desnecessários)
 */

import { useMemo } from "react";
import type { Item, Categoria, EstatisticasDaLista } from "@/tipos";
import {
  calcularEstatisticasDaLista,
  agruparItensPorCategoria,
  gerarRelatorioPorCategoria,
} from "@/servicos/analises/calculos";
import type { GrupoDeItensPorCategoria } from "@/servicos/analises/tipos";

interface ResultadoDasEstatisticasDaLista {
  estatisticas: EstatisticasDaLista;
  itensPorCategoria: GrupoDeItensPorCategoria[];
  relatoriosPorCategoria: ReturnType<typeof gerarRelatorioPorCategoria>;
}

export function useEstatisticasDaLista(
  items: Item[],
  categories: Categoria[],
): ResultadoDasEstatisticasDaLista {
  const estatisticas = useMemo<EstatisticasDaLista>(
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
