/**
 * useHistoryManagement.ts
 *
 * RESPONSABILIDADE ÚNICA: Gerenciamento de histórico e analytics
 *
 * Este hook:
 * - Compilar snapshot do mês
 * - Finalizar mês (salvar snapshot)
 * - Remover registro de histórico
 * - Limpar todo histórico
 * - Gerar resumo anual
 * - Detectar mudança de mês
 *
 * Entrada: items[], history[], categories[], sharedListId
 * Saída: funções para operar em histórico + detecção de virada de mês
 */

import { useCallback, useEffect, useState, useMemo } from "react";
import {
  doc,
  setDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";
import { getDb } from "../../lib/firebase";
import {
  getCurrentMonthKey,
  formatMonth,
  isFutureMonth,
} from "../../utils/formatting/dateUtils";
import { storage } from "../../utils/storage";
import { ITEM_STATUS } from "../../constants/categories";
import type { Item, Category, HistoryRecord, YearSummary } from "../../types";

interface UseHistoryManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  syncMode?: "firebase" | "local";
  persistHistory?: (records: HistoryRecord[]) => void;
  persistItems?: (items: Item[]) => void;
}

interface UseHistoryManagementResult {
  history: HistoryRecord[];
  monthChanged: boolean;
  acknowledgeMonthChange: (shouldClearBought: boolean) => void;
  finalizeCurrentMonth: (
    options?: { force?: boolean; monthKey?: string }
  ) => ReturnType<typeof finalizeMonth>;
  removeHistoryRecord: (id: string) => void;
  clearHistory: () => void;
  getYearSummary: (year?: number) => YearSummary;
}

const historicoDoc = (id: string, hid: string) =>
  doc(getDb(), "salas", id, "historico", hid);

const itemDoc = (listId: string, itemId: string) =>
  doc(getDb(), "salas", listId, "items", itemId);

/**
 * Helper para compilar snapshot do mês
 */
function buildMonthSnapshot(
  monthKey: string,
  items: Item[],
  categories: Category[],
): HistoryRecord {
  const categoryTotals: HistoryRecord["categoryTotals"] = {};
  let totalSpent = 0;
  let totalProjected = 0;

  items.forEach((it) => {
    if (it.status === ITEM_STATUS.SKIP) return;
    const price = typeof it.price === "number" ? it.price : 0;
    const sub = price * it.qty;
    totalProjected += sub;
    if (it.status === ITEM_STATUS.BOUGHT) totalSpent += sub;

    const cat = categories.find((c) => c.id === it.categoryId);
    const bucket =
      categoryTotals[it.categoryId] ??
      (categoryTotals[it.categoryId] = {
        name: cat?.name ?? it.categoryId,
        color: cat?.color ?? "#8A867C",
        spent: 0,
        projected: 0,
      });
    bucket.projected += sub;
    if (it.status === ITEM_STATUS.BOUGHT) bucket.spent += sub;
  });

  let topCategoryId: string | undefined;
  let topCategoryName: string | undefined;
  let topSpent = -1;
  Object.entries(categoryTotals).forEach(([id, b]) => {
    if (b.spent > topSpent) {
      topSpent = b.spent;
      topCategoryId = id;
      topCategoryName = b.name;
    }
  });

  return {
    id: monthKey,
    monthName: formatMonth(monthKey),
    finalizedAt: Date.now(),
    totalSpent,
    totalProjected,
    itemsCount: items.filter((i) => i.status !== ITEM_STATUS.SKIP).length,
    categoryTotals,
    topCategoryId: topSpent > 0 ? topCategoryId : undefined,
    topCategoryName: topSpent > 0 ? topCategoryName : undefined,
  };
}

/**
 * Helper para finalizar mês
 */
function finalizeMonth(
  monthKey: string,
  items: Item[],
  categories: Category[],
  history: HistoryRecord[],
  sharedListId: string,
  force?: boolean,
) {
  if (isFutureMonth(monthKey)) return { kind: "future" as const };

  const snapshot = buildMonthSnapshot(monthKey, items, categories);
  if (snapshot.itemsCount === 0) return { kind: "empty" as const };

  const existing = history.find((h) => h.id === monthKey);
  if (existing && !force) {
    return { kind: "exists" as const, record: existing };
  }

  setDoc(historicoDoc(sharedListId, monthKey), snapshot).catch((err) => {
    console.error("Erro ao finalizar mês:", err);
  });

  return existing
    ? ({ kind: "overwritten" as const, record: snapshot } as const)
    : ({ kind: "saved" as const, record: snapshot } as const);
}

export function useHistoryManagement(
  items: Item[],
  categories: Category[],
  history: HistoryRecord[],
  sharedListId: string | null,
  ready: boolean,
  options?: UseHistoryManagementOptions,
): UseHistoryManagementResult {
  const {
    onError,
    onSuccess,
    syncMode = "firebase",
    persistHistory,
    persistItems,
  } = options || {};

  const [monthChanged, setMonthChanged] = useState(false);

  const handleError = (errorMsg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : errorMsg;
    console.error(message, err);
    onError?.(message);
  };

  const handleSuccess = (message: string) => {
    onSuccess?.(message);
  };

  // ── Detectar virada de mês ────
  useEffect(() => {
    const current = getCurrentMonthKey();
    const saved = storage.get<string | null>("MONTH", null);
    if (!saved) {
      storage.set("MONTH", current);
      return;
    }
    if (saved !== current) setMonthChanged(true);
  }, []);

  // ── Reconhecer mudança de mês ────
  const acknowledgeMonthChange = useCallback(
    (shouldClearBought: boolean) => {
      if (shouldClearBought && ready) {
        if (syncMode === "local") {
          persistItems?.(items.map((it) => ({ ...it, status: ITEM_STATUS.PENDING })));
        } else {
          const batch = writeBatch(getDb());
          items.forEach((it) => {
            batch.update(itemDoc(sharedListId!, it.id), { status: ITEM_STATUS.PENDING });
          });
          batch.commit().catch((err) => {
            handleError("Erro ao resetar status do mês", err);
          });
        }
      }
      storage.set("MONTH", getCurrentMonthKey());
      setMonthChanged(false);
    },
    [items, sharedListId, syncMode, persistItems, ready],
  );

  // ── Finalizar mês ────
  const finalizeCurrentMonth = useCallback(
    (options?: { force?: boolean; monthKey?: string }) => {
      if (!ready) return { kind: "empty" as const };
      const monthKey = options?.monthKey ?? getCurrentMonthKey();

      const snapshot = buildMonthSnapshot(monthKey, items, categories);
      if (snapshot.itemsCount === 0) return { kind: "empty" as const };

      const existing = history.find((h) => h.id === monthKey);
      if (existing && !options?.force) {
        return { kind: "exists" as const, record: existing };
      }

      if (syncMode === "local") {
        const next = existing
          ? history.map((h) => (h.id === monthKey ? snapshot : h))
          : [...history, snapshot];
        persistHistory?.(next);
        return existing
          ? ({ kind: "overwritten" as const, record: snapshot } as const)
          : ({ kind: "saved" as const, record: snapshot } as const);
      }

      setDoc(historicoDoc(sharedListId!, monthKey), snapshot).catch((err) => {
        console.error("Erro ao finalizar mês:", err);
      });

      return existing
        ? ({ kind: "overwritten" as const, record: snapshot } as const)
        : ({ kind: "saved" as const, record: snapshot } as const);
    },
    [history, items, categories, sharedListId, syncMode, persistHistory, ready],
  );

  // ── Remover registro de histórico ────
  const removeHistoryRecord = useCallback(
    (id: string) => {
      if (!ready) return;

      if (syncMode === "local") {
        persistHistory?.(history.filter((h) => h.id !== id));
        return;
      }

      deleteDoc(historicoDoc(sharedListId!, id)).catch((err) => {
        handleError("Erro ao remover histórico", err);
      });
    },
    [history, sharedListId, syncMode, persistHistory, ready],
  );

  // ── Limpar histórico ────
  const clearHistory = useCallback(() => {
    if (!ready) return;

    if (syncMode === "local") {
      persistHistory?.([]);
      handleSuccess("Histórico limpo");
      return;
    }

    const batch = writeBatch(getDb());
    history.forEach((h) => {
      batch.delete(historicoDoc(sharedListId!, h.id));
    });
    batch.commit().catch((err) => {
      handleError("Erro ao limpar histórico", err);
    });
  }, [history, sharedListId, syncMode, persistHistory, ready]);

  // ── Gerar resumo anual (memoizado) ────
  const getYearSummary = useCallback(
    (year: number = new Date().getFullYear()): YearSummary => {
      const yearPrefix = `${year}-`;
      const ofYear = history.filter((h) => h.id.startsWith(yearPrefix));

      let totalSpent = 0;
      let totalProjected = 0;
      const catAgg = new Map<
        string,
        { categoryId: string; name: string; color: string; spent: number }
      >();
      let peak: YearSummary["peakMonth"];

      ofYear.forEach((h) => {
        totalSpent += h.totalSpent;
        totalProjected += h.totalProjected;
        if (!peak || h.totalSpent > peak.totalSpent) {
          peak = { id: h.id, monthName: h.monthName, totalSpent: h.totalSpent };
        }
        Object.entries(h.categoryTotals).forEach(([catId, b]) => {
          const cur = catAgg.get(catId) ?? {
            categoryId: catId,
            name: b.name,
            color: b.color,
            spent: 0,
          };
          cur.spent += b.spent;
          catAgg.set(catId, cur);
        });
      });

      const topCategories = Array.from(catAgg.values())
        .sort((a, b) => b.spent - a.spent)
        .slice(0, 3);

      return {
        year,
        totalSpent,
        totalProjected,
        monthCount: ofYear.length,
        topCategories,
        peakMonth: peak,
      };
    },
    [history],
  );

  return {
    history,
    monthChanged,
    acknowledgeMonthChange,
    finalizeCurrentMonth,
    removeHistoryRecord,
    clearHistory,
    getYearSummary,
  };
}
