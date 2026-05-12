/**
 * useLocalSync.ts
 *
 * RESPONSABILIDADE ÚNICA: Persistência local via localStorage.
 *
 * Funciona como fallback quando Firebase não está configurado.
 * Mantém a mesma interface de dados que useFirebaseSync para
 * que a troca entre modos seja transparente.
 */

import { useCallback, useEffect, useState } from "react";
import type { Item, Category, BaseItem, HistoryRecord } from "../../types";
import { ITEM_STATUS } from "../../constants/categories";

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
    console.error(`[useLocalSync] Erro ao salvar ${key}:`, e);
  }
}

interface UseLocalSyncResult {
  isLocalMode: true;
  firebaseReady: false;
  isInitializing: false;
  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  baseList: BaseItem[];
  history: HistoryRecord[];
  itemsLoaded: boolean;
  categoriesLoaded: boolean;
  baseListLoaded: boolean;
  historyLoaded: boolean;
  isLoading: boolean;
  persistItems: (items: Item[]) => void;
  persistCustomCategories: (cats: Record<string, string>) => void;
  persistBaseList: (list: BaseItem[]) => void;
  persistHistory: (records: HistoryRecord[]) => void;
}

export function useLocalSync(): UseLocalSyncResult {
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

  const [itemsLoaded, setItemsLoaded] = useState(true);
  const [categoriesLoaded, setCategoriesLoaded] = useState(true);
  const [baseListLoaded, setBaseListLoaded] = useState(true);
  const [historyLoaded, setHistoryLoaded] = useState(true);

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

  useEffect(() => {
    safeJsonStringify(KEYS.items, items);
  }, [items]);

  useEffect(() => {
    safeJsonStringify(KEYS.customCategories, customCategories);
  }, [customCategories]);

  useEffect(() => {
    safeJsonStringify(KEYS.baseList, baseList);
  }, [baseList]);

  useEffect(() => {
    safeJsonStringify(KEYS.history, history);
  }, [history]);

  return {
    isLocalMode: true as const,
    firebaseReady: false as const,
    isInitializing: false as const,
    items,
    categories: [],
    customCategories,
    baseList,
    history,
    itemsLoaded,
    categoriesLoaded,
    baseListLoaded,
    historyLoaded,
    isLoading: false,
    persistItems,
    persistCustomCategories,
    persistBaseList,
    persistHistory,
  };
}