/**
 * useShoppingListStats.ts
 *
 * RESPONSABILIDADE ÚNICA: Cálculos e derivados memoizados
 *
 * Este hook:
 * - Compilar stats (pending, bought, skip, total, progress, spent, projected)
 * - Agrupar items por categoria
 * - Gerar relatório por categoria
 *
 * Entrada: items[], categories[]
 * Saída: stats memoizados (não deve causar re-renders desnecessários)
 */

import { useMemo } from "react";
import { ITEM_STATUS } from "@/constants/categories";
import type { Item, Category, CategoryReport } from "@/types";

const STATUS_PRIORITY: Record<string, number> = {
  [ITEM_STATUS.PENDING]: 0,
  [ITEM_STATUS.BOUGHT]: 1,
  [ITEM_STATUS.SKIP]: 2,
};

function sortItems(a: Item, b: Item): number {
  const pa = STATUS_PRIORITY[a.status] ?? 0;
  const pb = STATUS_PRIORITY[b.status] ?? 0;
  if (pa !== pb) return pa - pb;
  return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
}

export interface Stats {
  pending: number;
  bought: number;
  skip: number;
  total: number;
  progress: number;
  spent: number;
  projected: number;
}

interface UseShoppingListStatsResult {
  stats: Stats;
  itemsByCategory: Array<{ category: Category; items: Item[] }>;
  categoryReports: CategoryReport[];
}

export function useShoppingListStats(
  items: Item[],
  categories: Category[],
): UseShoppingListStatsResult {
  // ── Stats: contadores e totais ────
  const stats = useMemo<Stats>(() => {
    const pending = items.filter(
      (i) => i.status === ITEM_STATUS.PENDING,
    ).length;
    const bought = items.filter((i) => i.status === ITEM_STATUS.BOUGHT).length;
    const skip = items.filter((i) => i.status === ITEM_STATUS.SKIP).length;
    const total = pending + bought;

    let spent = 0;
    let projected = 0;
    items.forEach((it) => {
      if (it.status === ITEM_STATUS.SKIP) return;
      const subtotal =
        typeof it.totalPrice === "number" &&
        Number.isFinite(it.totalPrice) &&
        it.totalPrice >= 0
          ? it.totalPrice
          : (() => {
              const price =
                typeof it.price === "number" &&
                Number.isFinite(it.price) &&
                it.price >= 0
                  ? it.price
                  : 0;
              const qty =
                typeof it.qty === "number" &&
                Number.isFinite(it.qty) &&
                it.qty > 0
                  ? it.qty
                  : 1;
              return price * qty;
            })();
      if (!Number.isFinite(subtotal)) return;
      if (
        import.meta.env.DEV &&
        typeof it.totalPrice === "number" &&
        typeof it.price === "number" &&
        Number.isFinite(it.price) &&
        it.price >= 0 &&
        typeof it.qty === "number" &&
        it.qty > 0
      ) {
        const recomputed = it.price * it.qty;
        if (Math.abs(recomputed - it.totalPrice) > 0.02) {
          console.warn(
            `[FinancialAssertion] Stats subtotal mismatch: totalPrice=${it.totalPrice} vs price*qty=${recomputed}`,
            it,
          );
        }
      }
      projected += subtotal;
      if (it.status === ITEM_STATUS.BOUGHT) spent += subtotal;
    });

    // Clamp to prevent overflow
    if (!Number.isFinite(spent)) spent = 0;
    if (!Number.isFinite(projected)) projected = 0;

    return {
      pending,
      bought,
      skip,
      total,
      progress: total ? bought / total : 0,
      spent,
      projected,
    };
  }, [items]);

  // ── Items agrupados por categoria ────
  const itemsByCategory = useMemo(() => {
    const map = new Map<string, { category: Category; items: Item[] }>(
      categories.map((c) => [c.id, { category: c, items: [] as Item[] }]),
    );
    items.forEach((it) => {
      if (!map.has(it.categoryId)) {
        map.set(it.categoryId, {
          category: {
            id: it.categoryId,
            name: it.categoryId,
            color: "#8A867C",
          },
          items: [],
        });
      }
      map.get(it.categoryId)!.items.push(it);
    });
    for (const group of map.values()) {
      group.items.sort(sortItems);
    }
    return Array.from(map.values()).filter((g) => g.items.length > 0);
  }, [items, categories]);

  // ── Relatório por categoria ────
  const categoryReports = useMemo<CategoryReport[]>(() => {
    const map = new Map<string, CategoryReport>();
    const ensure = (catId: string): CategoryReport => {
      let r = map.get(catId);
      if (!r) {
        const cat = categories.find((c) => c.id === catId);
        r = {
          categoryId: catId,
          categoryName: cat?.name ?? catId,
          color: cat?.color ?? "#8A867C",
          itemCount: 0,
          spent: 0,
          projected: 0,
        };
        map.set(catId, r);
      }
      return r;
    };

    items.forEach((it) => {
      if (it.status === ITEM_STATUS.SKIP) return;
      const r = ensure(it.categoryId);
      r.itemCount += 1;
      const sub =
        typeof it.totalPrice === "number" &&
        Number.isFinite(it.totalPrice) &&
        it.totalPrice >= 0
          ? it.totalPrice
          : (() => {
              const price =
                typeof it.price === "number" &&
                Number.isFinite(it.price) &&
                it.price >= 0
                  ? it.price
                  : 0;
              const qty =
                typeof it.qty === "number" &&
                Number.isFinite(it.qty) &&
                it.qty > 0
                  ? it.qty
                  : 1;
              return price * qty;
            })();
      if (!Number.isFinite(sub)) return;
      r.projected += sub;
      if (it.status === ITEM_STATUS.BOUGHT) r.spent += sub;
    });

    return Array.from(map.values()).sort((a, b) => b.projected - a.projected);
  }, [items, categories]);

  return {
    stats,
    itemsByCategory,
    categoryReports,
  };
}
