import { useCallback, useEffect, useMemo, useState } from "react";
import { storage } from "../utils/storage";
import { guessCategory, categoryKey } from "../utils/guessCategory";
import { validateItemName } from "../utils/validateItemName";
import { getCurrentMonthKey } from "../utils/dateUtils";
import { DEFAULT_CATEGORIES, ITEM_STATUS } from "../constants/categories";
import { Item, Category } from "../types";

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
  // Mapa de preferências aprendidas: { "arroz": "mercearia", "garrafa de agua": "bebidas" }
  const [customCategories, setCustomCategories] = useState<
    Record<string, string>
  >(() => storage.get("CUSTOM_CATEGORIES", {} as Record<string, string>));
  const [monthChanged, setMonthChanged] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  // Persistência
  useEffect(() => storage.set("ITEMS", items), [items]);
  useEffect(() => storage.set("CATEGORIES", categories), [categories]);
  useEffect(
    () => storage.set("CUSTOM_CATEGORIES", customCategories),
    [customCategories],
  );

  // Virada de mês — checa 1x na inicialização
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
      // Reset ALL items to PENDING status, keep quantities intact
      setItems((prev) =>
        prev.map((it) => ({ ...it, status: ITEM_STATUS.PENDING })),
      );
    }
    storage.set("MONTH", getCurrentMonthKey());
    setMonthChanged(false);
  }, []);

  // ── CRUD ────────────────────────────────────────────
  /**
   * Adiciona item com:
   *  - validação estrita (retorna { error } se inválido)
   *  - smart merge (soma qty se já existe, case-insensitive)
   *  - auto-categorização
   * Retorna:
   *   { error: string }                                   → inválido
   *   { merged: true, item, categoryId }                  → somou em existente
   *   { added: true, item, categoryId, autoDetected }     → adicionado novo
   */
  const addItem = useCallback(
    (name: string, fallbackCategoryId: string) => {
      const validation = validateItemName(name);
      if (!validation.valid) return { error: validation.error };

      const cleanName = validation.value;
      const key = normalizeName(cleanName);

      let result:
        | { error: string }
        | { merged: true; item: Item; categoryId: string }
        | {
            added: true;
            item: Item;
            categoryId: string;
            autoDetected: boolean;
            fromUserPref: boolean;
          };
      setItems((prev) => {
        const existingIdx = prev.findIndex(
          (it) => normalizeName(it.name) === key,
        );
        if (existingIdx !== -1) {
          const existing = prev[existingIdx];
          const updated: Item = {
            ...existing,
            qty: existing.qty + 1,
            // se estava marcado como comprado/skip, volta pra pending
            status: ITEM_STATUS.PENDING,
          };
          result = {
            merged: true,
            item: updated,
            categoryId: existing.categoryId,
          };
          const next = [...prev];
          next[existingIdx] = updated;
          return next;
        }

        // Prioridade: 1) preferência aprendida do usuário 2) auto-detect 3) fallback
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
          added: true,
          item: newItem,
          categoryId,
          autoDetected: Boolean(guessed),
          fromUserPref: Boolean(userPref),
        };
        return [...prev, newItem];
      });

      // dispara highlight (para a animação de "piscar")
      if ("item" in result && result.item?.id) {
        setHighlightedId(result.item.id);
        setTimeout(() => setHighlightedId(null), 1200);
      }

      return result;
    },
    [customCategories],
  );

  /**
   * Move um item para outra categoria E aprende a preferência do usuário.
   * Da próxima vez que o usuário adicionar um item com nome similar, vai pra essa categoria.
   */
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

  /**
   * Atualiza quantidade. Mantém piso em 1.
   * Use removeItem para excluir; este método nunca remove.
   */
  const updateQty = useCallback((id: string, delta: number) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, qty: Math.max(1, it.qty + delta) } : it,
      ),
    );
  }, []);

  /**
   * Define o preço unitário do item.
   * Passe undefined ou 0 para limpar.
   */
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

  /**
   * Limpa todas as preferências aprendidas de categoria.
   * Útil quando o usuário "treinou" o app errado em testes.
   */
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

  // ── Derivados ───────────────────────────────────────
  const stats = useMemo(() => {
    const pending = items.filter(
      (i) => i.status === ITEM_STATUS.PENDING,
    ).length;
    const bought = items.filter((i) => i.status === ITEM_STATUS.BOUGHT).length;
    const skip = items.filter((i) => i.status === ITEM_STATUS.SKIP).length;
    const total = pending + bought;

    // Cálculos financeiros — ignora itens sem preço definido e itens em SKIP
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

  return {
    items,
    categories,
    customCategories,
    stats,
    itemsByCategory,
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
    resetCustomCategories,
    addCategory,
    setItemCategory,
  } as const;
}
