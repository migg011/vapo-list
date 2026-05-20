import { useCallback, useEffect, useState } from "react";
import { doc, setDoc, deleteDoc, writeBatch } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { getCurrentMonthKey, formatMonth, isFutureMonth } from "../../utils/formatting/dateUtils";
import { storage } from "../../utils/storage";
import { ITEM_STATUS } from "../../constants/categories";
import { touchRoom } from "../../lib/firebaseUtils";
import type { Item, Category, HistoryRecord, HistoryItem, YearSummary } from "../../types";

interface UseHistoryManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

interface UseHistoryManagementResult {
  history: HistoryRecord[];
  monthChanged: boolean;
  acknowledgeMonthChange: (shouldClearBought: boolean) => void;
  finalizeCurrentMonth: (options?: { force?: boolean; monthKey?: string }) => ReturnType<typeof finalizeMonth>;
  removeHistoryRecord: (id: string) => void;
  clearHistory: () => void;
  getYearSummary: (year?: number) => YearSummary;
}

const historicoDoc = (id: string, hid: string) => doc(db, "salas", id, "historico", hid);
const itemDoc = (listId: string, itemId: string) => doc(db, "salas", listId, "items", itemId);

function buildMonthSnapshot(monthKey: string, items: Item[], categories: Category[]): HistoryRecord {
  const categoryTotals: HistoryRecord["categoryTotals"] = {};
  let totalSpent = 0, totalProjected = 0;
  const frozenItems: HistoryItem[] = [];

  items.forEach((it) => {
    const frozen: HistoryItem = { id: it.id, name: it.name, categoryId: it.categoryId, qty: it.qty, status: it.status, price: it.price };
    frozenItems.push(frozen);

    if (it.status === ITEM_STATUS.SKIP) return;
    const price = typeof it.price === "number" ? it.price : 0;
    const sub = price * it.qty;
    totalProjected += sub;
    if (it.status === ITEM_STATUS.BOUGHT) totalSpent += sub;

    const cat = categories.find((c) => c.id === it.categoryId);
    const bucket = categoryTotals[it.categoryId] ?? (categoryTotals[it.categoryId] = { name: cat?.name ?? it.categoryId, color: cat?.color ?? "#8A867C", spent: 0, projected: 0 });
    bucket.projected += sub;
    if (it.status === ITEM_STATUS.BOUGHT) bucket.spent += sub;
  });

  let topCategoryId: string | undefined, topCategoryName: string | undefined, topSpent = -1;
  Object.entries(categoryTotals).forEach(([id, b]) => {
    if (b.spent > topSpent) { topSpent = b.spent; topCategoryId = id; topCategoryName = b.name; }
  });

  return { id: monthKey, monthName: formatMonth(monthKey), finalizedAt: Date.now(), totalSpent, totalProjected, itemsCount: items.filter((i) => i.status !== ITEM_STATUS.SKIP).length, items: frozenItems, categoryTotals, topCategoryId: topSpent > 0 ? topCategoryId : undefined, topCategoryName: topSpent > 0 ? topCategoryName : undefined };
}

function finalizeMonth(monthKey: string, items: Item[], categories: Category[], history: HistoryRecord[], sharedListId: string, force?: boolean) {
  if (isFutureMonth(monthKey)) return { kind: "future" as const };
  const snapshot = buildMonthSnapshot(monthKey, items, categories);
  if (snapshot.itemsCount === 0) return { kind: "empty" as const };
  const existing = history.find((h) => h.id === monthKey);
  if (existing && !force) return { kind: "exists" as const, record: existing };
  setDoc(historicoDoc(sharedListId, monthKey), snapshot).catch((err) => console.error("Erro ao finalizar mês:", err));
  touchRoom(sharedListId);
  return existing ? ({ kind: "overwritten" as const, record: snapshot } as const) : ({ kind: "saved" as const, record: snapshot } as const);
}

export function useHistoryManagement(
  items: Item[],
  categories: Category[],
  history: HistoryRecord[],
  sharedListId: string | null,
  ready: boolean,
  options?: UseHistoryManagementOptions,
): UseHistoryManagementResult {
  const { onError, onSuccess } = options || {};
  const [monthChanged, setMonthChanged] = useState(false);

  useEffect(() => {
    const current = getCurrentMonthKey();
    const saved = storage.get<string | null>("MONTH", null);
    if (!saved) { storage.set("MONTH", current); return; }
    if (saved !== current) setMonthChanged(true);
  }, []);

  const errorToast = useCallback((msg: string) => onError?.(msg), [onError]);

  const acknowledgeMonthChange = useCallback((shouldClearBought: boolean) => {
    if (shouldClearBought && ready) {
      const batch = writeBatch(db);
      items.forEach((it) => batch.update(itemDoc(sharedListId!, it.id), { status: ITEM_STATUS.PENDING }));
      batch.commit().catch(() => errorToast("Erro ao resetar status do mês"));
      touchRoom(sharedListId!);
    }
    storage.set("MONTH", getCurrentMonthKey());
    setMonthChanged(false);
  }, [items, sharedListId, ready, errorToast]);

  const finalizeCurrentMonth = useCallback((options?: { force?: boolean; monthKey?: string }) => {
    if (!ready) return { kind: "empty" as const };
    const monthKey = options?.monthKey ?? getCurrentMonthKey();
    return finalizeMonth(monthKey, items, categories, history, sharedListId!, options?.force);
  }, [history, items, categories, sharedListId, ready]);

  const removeHistoryRecord = useCallback((id: string) => {
    if (!ready) return;
    deleteDoc(historicoDoc(sharedListId!, id)).catch(() => errorToast("Erro ao remover histórico"));
    touchRoom(sharedListId!);
  }, [sharedListId, ready, errorToast]);

  const clearHistory = useCallback(() => {
    if (!ready) return;
    const batch = writeBatch(db);
    history.forEach((h) => batch.delete(historicoDoc(sharedListId!, h.id)));
    batch.commit().catch(() => errorToast("Erro ao limpar histórico"));
    touchRoom(sharedListId!);
  }, [history, sharedListId, ready, errorToast]);

  const getYearSummary = useCallback((year: number = new Date().getFullYear()): YearSummary => {
    const yearPrefix = `${year}-`;
    const ofYear = history.filter((h) => h.id.startsWith(yearPrefix));
    let totalSpent = 0, totalProjected = 0;
    const catAgg = new Map<string, { categoryId: string; name: string; color: string; spent: number }>();
    let peak: YearSummary["peakMonth"];

    ofYear.forEach((h) => {
      totalSpent += h.totalSpent;
      totalProjected += h.totalProjected;
      if (!peak || h.totalSpent > peak.totalSpent) peak = { id: h.id, monthName: h.monthName, totalSpent: h.totalSpent };
      Object.entries(h.categoryTotals).forEach(([catId, b]) => {
        const cur = catAgg.get(catId) ?? { categoryId: catId, name: b.name, color: b.color, spent: 0 };
        cur.spent += b.spent;
        catAgg.set(catId, cur);
      });
    });

    return { year, totalSpent, totalProjected, monthCount: ofYear.length, topCategories: Array.from(catAgg.values()).sort((a, b) => b.spent - a.spent).slice(0, 3), peakMonth: peak };
  }, [history]);

  return { history: history, monthChanged, acknowledgeMonthChange, finalizeCurrentMonth, removeHistoryRecord, clearHistory, getYearSummary };
}