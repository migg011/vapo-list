import { useCallback, useEffect, useMemo, useState } from "react";
import { storage } from "../utils/storage";
import { guessCategory, categoryKey } from "../utils/guessCategory";
import { validateItemName } from "../utils/validateItemName";
import { getCurrentMonthKey, formatMonth, isFutureMonth } from "../utils/dateUtils";
import { DEFAULT_CATEGORIES, ITEM_STATUS } from "../constants/categories";
import type {
  Item,
  Category,
  BaseItem,
  AddItemResult,
  CategoryReport,
  HistoryRecord,
  YearSummary,
} from "../types";

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const normalizeName = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export function useShoppingList() {
  const [items, setItems] = useState<Item[]>(() =>
    storage.get("ITEMS", [] as Item[]),
  );
  const [categories, setCategories] = useState<Category[]>(() =>
    storage.get("CATEGORIES", DEFAULT_CATEGORIES as Category[]),
  );
  const [customCategories, setCustomCategories] = useState<
    Record<string, string>
  >(() => storage.get("CUSTOM_CATEGORIES", {} as Record<string, string>));
  const [baseList, setBaseList] = useState<BaseItem[]>(() =>
    storage.get("BASE_LIST", [] as BaseItem[]),
  );
  const [history, setHistory] = useState<HistoryRecord[]>(() =>
    storage.get("HISTORY", [] as HistoryRecord[]),
  );
  const [monthChanged, setMonthChanged] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  // Persistência
  useEffect(() => storage.set("ITEMS", items), [items]);
  useEffect(() => storage.set("CATEGORIES", categories), [categories]);
  useEffect(
    () => storage.set("CUSTOM_CATEGORIES", customCategories),
    [customCategories],
  );
  useEffect(() => storage.set("BASE_LIST", baseList), [baseList]);
  useEffect(() => storage.set("HISTORY", history), [history]);

  // Virada de mês
  useEffect(() => {
    const current = getCurrentMonthKey();
    const saved = storage.get<string | null>("MONTH", null);
    if (!saved) {
      storage.set("MONTH", current);
      return;
    }
    if (saved !== current) setMonthChanged(true);
  }, []);

  const acknowledgeMonthChange = useCallback((shouldClearBought: boolean) => {
    if (shouldClearBought) {
      setItems((prev) =>
        prev.map((it) => ({ ...it, status: ITEM_STATUS.PENDING })),
      );
    }
    storage.set("MONTH", getCurrentMonthKey());
    setMonthChanged(false);
  }, []);

  // ── CRUD ────────────────────────────────────────────
  const addItem = useCallback(
    (name: string, fallbackCategoryId: string): AddItemResult => {
      const validation = validateItemName(name);
      if (!validation.valid) return { kind: 'error', error: validation.error };

      const cleanName = validation.value;
      const key = normalizeName(cleanName);

      let result: AddItemResult = { kind: 'error', error: 'Erro desconhecido' };

      setItems((prev) => {
        const existingIdx = prev.findIndex(
          (it) => normalizeName(it.name) === key,
        );
        if (existingIdx !== -1) {
          const existing = prev[existingIdx];
          const updated: Item = {
            ...existing,
            qty: existing.qty + 1,
            status: ITEM_STATUS.PENDING,
          };
          result = {
            kind: 'merged',
            item: updated,
            categoryId: existing.categoryId,
          };
          const next = [...prev];
          next[existingIdx] = updated;
          return next;
        }

        const userPref = customCategories[categoryKey(cleanName)];
        const guessed = userPref ?? guessCategory(cleanName);
        const categoryId = guessed ?? fallbackCategoryId ?? "outros";

        const newItem: Item = {
          id: uid(),
          name: cleanName,
          categoryId,
          qty: 1,
          status: ITEM_STATUS.PENDING,
          createdAt: Date.now(),
        };
        result = {
          kind: 'added',
          item: newItem,
          categoryId,
          autoDetected: Boolean(guessed),
          fromUserPref: Boolean(userPref),
        };
        return [...prev, newItem];
      });

      const finalResult = result as AddItemResult;
      if (finalResult.kind !== 'error') {
        setHighlightedId(finalResult.item.id);
        setTimeout(() => setHighlightedId(null), 1200);
      }

      return finalResult;
    },
    [customCategories],
  );

  const setItemCategory = useCallback((id: string, categoryId: string) => {
    setItems((prev) => {
      const item = prev.find((it) => it.id === id);
      if (item) {
        const k = categoryKey(item.name);
        setCustomCategories((curr) => ({ ...curr, [k]: categoryId }));
      }
      return prev.map((it) => (it.id === id ? { ...it, categoryId } : it));
    });
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const updateQty = useCallback((id: string, delta: number) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, qty: Math.max(1, it.qty + delta) } : it,
      ),
    );
  }, []);

  const updatePrice = useCallback((id: string, price: number | undefined) => {
    const safe =
      typeof price === "number" && Number.isFinite(price) && price >= 0
        ? price
        : undefined;
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, price: safe } : it)),
    );
  }, []);

  const toggleBought = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        if (it.status === ITEM_STATUS.SKIP) return it;
        return {
          ...it,
          status:
            it.status === ITEM_STATUS.BOUGHT
              ? ITEM_STATUS.PENDING
              : ITEM_STATUS.BOUGHT,
        };
      }),
    );
  }, []);

  const toggleSkip = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        return {
          ...it,
          status:
            it.status === ITEM_STATUS.SKIP
              ? ITEM_STATUS.PENDING
              : ITEM_STATUS.SKIP,
        };
      }),
    );
  }, []);

  const resetAll = useCallback(() => {
    setItems((prev) =>
      prev.map((it) => ({ ...it, status: ITEM_STATUS.PENDING })),
    );
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
  }, []);

  const resetCustomCategories = useCallback(() => {
    setCustomCategories({});
  }, []);

  const addCategory = useCallback(
    (name: string) => {
      const trimmed = (name ?? "").trim();
      if (!trimmed) return null;
      const id = trimmed
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "-");
      if (categories.some((c) => c.id === id)) return id;
      setCategories((prev) => [
        ...prev,
        { id, name: trimmed, color: "#8A867C" },
      ]);
      return id;
    },
    [categories],
  );

  // ── Lista Base (template permanente) ──────────────
  /** Salva lista atual como template permanente (sem preço/status). */
  const saveAsBase = useCallback(() => {
    const snapshot: BaseItem[] = items.map((it) => ({
      name: it.name,
      categoryId: it.categoryId,
      qty: it.qty,
    }));
    setBaseList(snapshot);
    return snapshot.length;
  }, [items]);

  /** Carrega itens da base, substituindo a lista atual. */
  const loadFromBase = useCallback(() => {
    if (baseList.length === 0) return 0;
    const now = Date.now();
    const fresh: Item[] = baseList.map((b, i) => ({
      id: uid(),
      name: b.name,
      categoryId: b.categoryId,
      qty: b.qty,
      status: ITEM_STATUS.PENDING,
      createdAt: now + i,
    }));
    setItems(fresh);
    return fresh.length;
  }, [baseList]);

  const clearBase = useCallback(() => {
    setBaseList([]);
  }, []);

  // ── Derivados ───────────────────────────────────────
  const stats = useMemo(() => {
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
      const price = typeof it.price === "number" ? it.price : 0;
      const subtotal = price * it.qty;
      projected += subtotal;
      if (it.status === ITEM_STATUS.BOUGHT) spent += subtotal;
    });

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
    return Array.from(map.values()).filter((g) => g.items.length > 0);
  }, [items, categories]);

  /** Resumo financeiro agregado por categoria — usado no Relatório. */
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
      const price = typeof it.price === "number" ? it.price : 0;
      const sub = price * it.qty;
      r.projected += sub;
      if (it.status === ITEM_STATUS.BOUGHT) r.spent += sub;
    });

    return Array.from(map.values()).sort((a, b) => b.projected - a.projected);
  }, [items, categories]);

  // ── Histórico Mensal ────────────────────────────────
  const buildMonthSnapshot = useCallback(
    (monthKey: string): HistoryRecord => {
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
    },
    [items, categories],
  );

  /**
   * Finaliza o mês atual salvando snapshot no histórico.
   * - 'future': bloqueado (mês futuro)
   * - 'empty': sem itens
   * - 'exists': já há registro (precisa confirmar overwrite via { force: true })
   * - 'saved' / 'overwritten': sucesso
   */
  const finalizeCurrentMonth = useCallback(
    (
      options: { force?: boolean; monthKey?: string } = {},
    ):
      | { kind: "future" }
      | { kind: "empty" }
      | { kind: "exists"; record: HistoryRecord }
      | { kind: "saved"; record: HistoryRecord }
      | { kind: "overwritten"; record: HistoryRecord } => {
      const monthKey = options.monthKey ?? getCurrentMonthKey();
      if (isFutureMonth(monthKey)) return { kind: "future" };

      const snapshot = buildMonthSnapshot(monthKey);
      if (snapshot.itemsCount === 0) return { kind: "empty" };

      const existingIdx = history.findIndex((h) => h.id === monthKey);
      if (existingIdx !== -1 && !options.force) {
        return { kind: "exists", record: history[existingIdx] };
      }

      if (existingIdx !== -1) {
        const next = [...history];
        next[existingIdx] = snapshot;
        setHistory(next);
        return { kind: "overwritten", record: snapshot };
      }

      setHistory((prev) => [...prev, snapshot]);
      return { kind: "saved", record: snapshot };
    },
    [history, buildMonthSnapshot],
  );

  const removeHistoryRecord = useCallback((id: string) => {
    setHistory((prev) => prev.filter((h) => h.id !== id));
  }, []);

  const clearHistory = useCallback(() => setHistory([]), []);

  /** Histórico ordenado do mais recente para o mais antigo. */
  const sortedHistory = useMemo(
    () => [...history].sort((a, b) => (a.id < b.id ? 1 : -1)),
    [history],
  );

  /** Resumo anual computado sob demanda. */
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
          peak = {
            id: h.id,
            monthName: h.monthName,
            totalSpent: h.totalSpent,
          };
        }
        Object.entries(h.categoryTotals).forEach(([catId, b]) => {
          const cur =
            catAgg.get(catId) ??
            { categoryId: catId, name: b.name, color: b.color, spent: 0 };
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
    items,
    categories,
    customCategories,
    baseList,
    stats,
    itemsByCategory,
    categoryReports,
    history: sortedHistory,
    getYearSummary,
    finalizeCurrentMonth,
    removeHistoryRecord,
    clearHistory,
    monthChanged,
    highlightedId,
    acknowledgeMonthChange,
    addItem,
    removeItem,
    updateQty,
    updatePrice,
    toggleBought,
    toggleSkip,
    resetAll,
    clearAll,
    resetCustomCategories,
    addCategory,
    setItemCategory,
    saveAsBase,
    loadFromBase,
    clearBase,
  } as const;
}
