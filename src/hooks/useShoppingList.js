import { useCallback, useEffect, useMemo, useState } from 'react';
import { storage } from '../utils/storage';
import { guessCategory } from '../utils/guessCategory';
import { getCurrentMonthKey } from '../utils/dateUtils';
import { DEFAULT_CATEGORIES, ITEM_STATUS } from '../constants/categories';

const uid = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

export function useShoppingList() {
  const [items, setItems] = useState(() => storage.get('ITEMS', []));
  const [categories, setCategories] = useState(() =>
    storage.get('CATEGORIES', DEFAULT_CATEGORIES),
  );
  const [monthChanged, setMonthChanged] = useState(false);

  // Persistência
  useEffect(() => storage.set('ITEMS', items), [items]);
  useEffect(() => storage.set('CATEGORIES', categories), [categories]);

  // Virada de mês — checa 1x na inicialização
  useEffect(() => {
    const current = getCurrentMonthKey();
    const saved = storage.get('MONTH', null);
    if (!saved) {
      storage.set('MONTH', current);
      return;
    }
    if (saved !== current) setMonthChanged(true);
  }, []);

  const acknowledgeMonthChange = useCallback((shouldClearBought) => {
    if (shouldClearBought) {
      setItems((prev) => prev.filter((it) => it.status !== ITEM_STATUS.BOUGHT));
    }
    storage.set('MONTH', getCurrentMonthKey());
    setMonthChanged(false);
  }, []);

  // ── CRUD ────────────────────────────────────────────
  const addItem = useCallback((name, fallbackCategoryId) => {
    const trimmed = (name ?? '').trim();
    if (!trimmed) return null;
    const guessed = guessCategory(trimmed);
    const categoryId = guessed ?? fallbackCategoryId ?? 'outros';

    setItems((prev) => [
      ...prev,
      {
        id: uid(),
        name: trimmed,
        categoryId,
        qty: 1,
        status: ITEM_STATUS.PENDING,
        createdAt: Date.now(),
      },
    ]);
    return { categoryId, autoDetected: Boolean(guessed) };
  }, []);

  const removeItem = useCallback((id) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const updateQty = useCallback((id, delta) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, qty: Math.max(1, it.qty + delta) } : it,
      ),
    );
  }, []);

  const toggleBought = useCallback((id) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        if (it.status === ITEM_STATUS.SKIP) return it;
        return {
          ...it,
          status:
            it.status === ITEM_STATUS.BOUGHT ? ITEM_STATUS.PENDING : ITEM_STATUS.BOUGHT,
        };
      }),
    );
  }, []);

  const toggleSkip = useCallback((id) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        return {
          ...it,
          status:
            it.status === ITEM_STATUS.SKIP ? ITEM_STATUS.PENDING : ITEM_STATUS.SKIP,
        };
      }),
    );
  }, []);

  /**
   * Zerar lista manualmente:
   * TODOS os itens (inclusive "skip") voltam para PENDING.
   * Nenhum item é excluído.
   */
  const resetAll = useCallback(() => {
    setItems((prev) => prev.map((it) => ({ ...it, status: ITEM_STATUS.PENDING })));
  }, []);

  const addCategory = useCallback(
    (name) => {
      const trimmed = (name ?? '').trim();
      if (!trimmed) return null;
      const id = trimmed
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, '-');
      if (categories.some((c) => c.id === id)) return id;
      setCategories((prev) => [...prev, { id, name: trimmed, color: '#8A867C' }]);
      return id;
    },
    [categories],
  );

  // ── Derivados ───────────────────────────────────────
  const stats = useMemo(() => {
    const pending = items.filter((i) => i.status === ITEM_STATUS.PENDING).length;
    const bought = items.filter((i) => i.status === ITEM_STATUS.BOUGHT).length;
    const skip = items.filter((i) => i.status === ITEM_STATUS.SKIP).length;
    const total = pending + bought;
    return { pending, bought, skip, total, progress: total ? bought / total : 0 };
  }, [items]);

  const itemsByCategory = useMemo(() => {
    const map = new Map(categories.map((c) => [c.id, { category: c, items: [] }]));
    items.forEach((it) => {
      if (!map.has(it.categoryId)) {
        map.set(it.categoryId, {
          category: { id: it.categoryId, name: it.categoryId, color: '#8A867C' },
          items: [],
        });
      }
      map.get(it.categoryId).items.push(it);
    });
    return Array.from(map.values()).filter((g) => g.items.length > 0);
  }, [items, categories]);

  return {
    items,
    categories,
    stats,
    itemsByCategory,
    monthChanged,
    acknowledgeMonthChange,
    addItem,
    removeItem,
    updateQty,
    toggleBought,
    toggleSkip,
    resetAll,
    addCategory,
  };
}
