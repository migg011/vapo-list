/**
 * useLocalSync.ts
 *
 * ÚNICO modo: Persistência local via localStorage.
 * SEMPRE ativo inicialmente. NUNCA roda Firebase.
 */

import { useCallback, useState } from "react";
import type { Item, Category, BaseItem, HistoryRecord } from "../../types";

const KEYS = {
  items: "vapolist_items",
  customCategories: "vapolist_custom_categories",
  baseList: "vapolist_base_list",
  history: "vapolist_history",
} as const;

function safeJsonParse<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeJsonStringify(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`[LocalSync] Falha ao salvar ${key}`, e);
  }
}

export function useLocalSync() {
  const [items, setItems] = useState<Item[]>(() =>
    safeJsonParse<Item[]>(KEYS.items, [])
  );
  const [customCategories, setCustomCategories] = useState<Record<string, string>>(() =>
    safeJsonParse<Record<string, string>>(KEYS.customCategories, {})
  );
  const [baseList, setBaseList] = useState<BaseItem[]>(() =>
    safeJsonParse<BaseItem[]>(KEYS.baseList, [])
  );
  const [history, setHistory] = useState<HistoryRecord[]>(() =>
    safeJsonParse<HistoryRecord[]>(KEYS.history, [])
  );

  const persistItems = useCallback((newItems: Item[]) => {
    setItems(newItems);
    safeJsonStringify(KEYS.items, newItems);
  }, []);

  const persistCustomCategories = useCallback((cats: Record<string, string>) => {
    setCustomCategories(cats);
    safeJsonStringify(KEYS.customCategories, cats);
  }, []);

  const persistBaseList = useCallback((list: BaseItem[]) => {
    setBaseList(list);
    safeJsonStringify(KEYS.baseList, list);
  }, []);

  const persistHistory = useCallback((records: HistoryRecord[]) => {
    setHistory(records);
    safeJsonStringify(KEYS.history, records);
  }, []);

  return {
    items,
    categories: [] as Category[],
    customCategories,
    baseList,
    history,
    isLoading: false,
    persistItems,
    persistCustomCategories,
    persistBaseList,
    persistHistory,
  };
}