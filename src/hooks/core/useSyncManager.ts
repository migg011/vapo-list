/**
 * useSyncManager.ts
 *
 * Responsabilidade: fornecer dados baseado no modo atual.
 * mode="local": usa useLocalSync (SEMPRE pronto)
 * mode="firebase": usa useFirebaseSync (requer enable=true)
 */

import { useMemo } from "react";
import { useLocalSync } from "./useLocalSync";
import { useFirebaseSync } from "./useFirebaseSync";
import type { Item, Category, BaseItem, HistoryRecord } from "../../types";

interface SyncManagerResult {
  mode: "firebase" | "local";
  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  baseList: BaseItem[];
  history: HistoryRecord[];
  isLoading: boolean;
  isReady: boolean;
  persistItems?: (items: Item[]) => void;
  persistCustomCategories?: (cats: Record<string, string>) => void;
  persistBaseList?: (list: BaseItem[]) => void;
  persistHistory?: (records: HistoryRecord[]) => void;
}

export function useSyncManager(
  sharedListId: string | null,
  mode: "firebase" | "local"
): SyncManagerResult {
  const localSync = useLocalSync();
  const firebaseSync = useFirebaseSync(sharedListId, mode === "firebase");

  return useMemo(() => {
    if (mode === "firebase") {
      return {
        mode: "firebase" as const,
        items: firebaseSync.items,
        categories: firebaseSync.categories,
        customCategories: firebaseSync.customCategories,
        baseList: firebaseSync.baseList,
        history: firebaseSync.history,
        isLoading: firebaseSync.isLoading,
        isReady: firebaseSync.isReady,
        persistItems: undefined,
        persistCustomCategories: undefined,
        persistBaseList: undefined,
        persistHistory: undefined,
      };
    }

    return {
      mode: "local" as const,
      items: localSync.items,
      categories: localSync.categories,
      customCategories: localSync.customCategories,
      baseList: localSync.baseList,
      history: localSync.history,
      isLoading: false,
      isReady: true,
      persistItems: localSync.persistItems,
      persistCustomCategories: localSync.persistCustomCategories,
      persistBaseList: localSync.persistBaseList,
      persistHistory: localSync.persistHistory,
    };
  }, [mode, localSync, firebaseSync]);
}