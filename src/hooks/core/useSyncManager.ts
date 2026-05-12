/**
 * useSyncManager.ts
 *
 * RESPONSABILIDADE ÚNICA: Abstração entre local e Firebase.
 *
 * Verifica disponibilidade do Firebase e retorna a implementação
 * adequada (local ou Firebase), mantendo interface uniforme.
 */

import { useState, useEffect } from "react";
import { isFirebaseConfigured, waitForFirebaseReady } from "../../lib/firebase";
import { useFirebaseSync } from "./useFirebaseSync";
import { useLocalSync } from "./useLocalSync";
import type { Item, Category, BaseItem, HistoryRecord } from "../../types";

type SyncResult =
  | (ReturnType<typeof useFirebaseSync> & { mode: "firebase" })
  | (ReturnType<typeof useLocalSync> & { mode: "local" });

interface SyncManagerResult {
  mode: "firebase" | "local";
  ready: boolean;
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
  persistItems?: (items: Item[]) => void;
  persistCustomCategories?: (cats: Record<string, string>) => void;
  persistBaseList?: (list: BaseItem[]) => void;
  persistHistory?: (records: HistoryRecord[]) => void;
}

export function useSyncManager(sharedListId: string | null): SyncManagerResult {
  const [mode, setMode] = useState<"firebase" | "local">("local");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const detect = async () => {
      if (!isFirebaseConfigured) {
        if (isMounted) setMode("local");
        return;
      }

      const db = await waitForFirebaseReady(5000);
      if (!db || !isMounted) {
        if (isMounted) setMode("local");
        return;
      }

      if (isMounted) setMode("firebase");
    };

    detect().catch(() => {
      if (isMounted) setMode("local");
    });

    return () => { isMounted = false; };
  }, []);

  const localSync = useLocalSync();
  const firebaseSync = useFirebaseSync(sharedListId);

  useEffect(() => {
    if (mode === "firebase") {
      setReady(firebaseSync.firebaseReady && Boolean(sharedListId));
    } else {
      setReady(true);
    }
  }, [mode, firebaseSync.firebaseReady, sharedListId]);

  if (mode === "firebase") {
    return {
      mode: "firebase",
      ready,
      items: firebaseSync.items,
      categories: firebaseSync.categories,
      customCategories: firebaseSync.customCategories,
      baseList: firebaseSync.baseList,
      history: firebaseSync.history,
      itemsLoaded: firebaseSync.itemsLoaded,
      categoriesLoaded: firebaseSync.categoriesLoaded,
      baseListLoaded: firebaseSync.baseListLoaded,
      historyLoaded: firebaseSync.historyLoaded,
      isLoading: firebaseSync.isLoading,
    };
  }

  return {
    mode: "local",
    ready,
    items: localSync.items,
    categories: localSync.categories,
    customCategories: localSync.customCategories,
    baseList: localSync.baseList,
    history: localSync.history,
    itemsLoaded: localSync.itemsLoaded,
    categoriesLoaded: localSync.categoriesLoaded,
    baseListLoaded: localSync.baseListLoaded,
    historyLoaded: localSync.historyLoaded,
    isLoading: localSync.isLoading,
    persistItems: localSync.persistItems,
    persistCustomCategories: localSync.persistCustomCategories,
    persistBaseList: localSync.persistBaseList,
    persistHistory: localSync.persistHistory,
  };
}