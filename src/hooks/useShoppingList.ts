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

  return {
    items,
    categories,
    customCategories,
    baseList,
    stats,
    itemsByCategory,
    categoryReports,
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
