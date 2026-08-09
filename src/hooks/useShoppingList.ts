//BACKEND + INTEGRAÇÃO COM BANCO DE DADOS

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/useAuth";
import { useDisplayName } from "./core/useDisplayName";
import { useRoomOwnership } from "./core/useRoomOwnership";
import { useRoomManagement } from "./core/useRoomManagement";
import { useFirebaseSync, type SessionEndReason } from "./core/useFirebaseSync";
import { useItemOperations } from "./items/useItemOperations";
import { useCategoryManagement } from "./items/useCategoryManagement";
import { useHistoryManagement } from "./templates/useHistoryManagement";
import { useShoppingListStats } from "./computed/useShoppingListStats";
import { useFeedback } from "./ui/useFeedback";
import { DEFAULT_CATEGORIES } from "@/constants/categories";
import { startReplayScheduler, stopReplayScheduler } from "@/services/offline/replay";
import type { Category, HistoryRecord, Item } from "@/types";
import type { UserPreferences } from "@/services/categorization/types";

interface UseShoppingListOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onSessionEnd?: (reason: SessionEndReason) => void;
}

export function useShoppingList(options?: UseShoppingListOptions) {
  const { onError, onSuccess, onSessionEnd } = options || {};
  const { isOnline, isSyncing } = useFeedback();
  const { uid } = useAuth();
  const { displayName, setDisplayName } = useDisplayName();

  const roomMgmt = useRoomManagement(uid, displayName, { onError, onSuccess });
  const firebaseSync = useFirebaseSync(roomMgmt.sharedListId, onSessionEnd);

  const ownership = useRoomOwnership(
    roomMgmt.sharedListId,
    roomMgmt.currentUserId,
    firebaseSync.roomOwnerId,
  );

  const [localCustomCategories, setLocalCustomCategories] = useState<
    Record<string, string>
  >({});
  const [localPreferences, setLocalPreferences] =
    useState<UserPreferences | null>(null);
  const syncedFromFirestore = useRef(false);

  // Sync Firestore custom categories and preferences into local state on initial load
  useEffect(() => {
    if (firebaseSync.isReady && !syncedFromFirestore.current) {
      if (
        firebaseSync.customCategories &&
        Object.keys(firebaseSync.customCategories).length > 0
      ) {
        setLocalCustomCategories(firebaseSync.customCategories);
      }
      if (
        firebaseSync.categorizationPreferences &&
        Object.keys(firebaseSync.categorizationPreferences).length > 0
      ) {
        setLocalPreferences(firebaseSync.categorizationPreferences);
      }
      syncedFromFirestore.current = true;
    }
  }, [
    firebaseSync.isReady,
    firebaseSync.customCategories,
    firebaseSync.categorizationPreferences,
  ]);

  const categorizationPreferences =
    firebaseSync.categorizationPreferences ?? localPreferences ?? null;

  const categories: Category[] =
    firebaseSync.categories.length > 0
      ? firebaseSync.categories
      : (DEFAULT_CATEGORIES as Category[]);

  const ready = Boolean(roomMgmt.sharedListId) && firebaseSync.isReady;

  useEffect(() => {
    startReplayScheduler();
    return () => { stopReplayScheduler(); };
  }, []);

  const stableItems = useStableItems(firebaseSync.items);
  const stableCategories = useStableCategories(categories);
  const stableHistory = useStableHistory(firebaseSync.history);

  const itemOps = useItemOperations(
    stableItems,
    localCustomCategories,
    categorizationPreferences,
    roomMgmt.sharedListId,
    ready,
    { onError, onSuccess },
  );

  const categoryMgmt = useCategoryManagement(
    stableItems,
    stableCategories,
    localCustomCategories,
    categorizationPreferences,
    roomMgmt.sharedListId,
    ready,
    setLocalCustomCategories,
    setLocalPreferences,
    { onError, onSuccess },
  );

  const historyMgmt = useHistoryManagement(
    stableItems,
    stableCategories,
    stableHistory,
    roomMgmt.sharedListId,
    ready,
    { onError, onSuccess },
  );

  const stats = useShoppingListStats(itemOps.optimisticItems, stableCategories);

  const isLoading = firebaseSync.isLoading || roomMgmt.isInitializing;

  const generateInviteLink = useCallback((listId: string): string => {
    const baseUrl = window.location.origin;
    return `${baseUrl}/join/${listId}`;
  }, []);

  return useMemo(() => ({
    sharedListId: roomMgmt.sharedListId,
    isInitializing: roomMgmt.isInitializing,
    ownerId: roomMgmt.currentUserId,
    createRoom: roomMgmt.createRoom,
    joinRoom: roomMgmt.joinRoom,
    leaveRoom: roomMgmt.leaveRoom,
    generateInviteLink,

    displayName,
    setDisplayName,
    isOwner: ownership.isOwner,
    isDeleting: ownership.isDeleting,
    roomOwnerName: firebaseSync.roomOwnerName,
    deleteRoom: ownership.deleteRoom,

    items: itemOps.optimisticItems,
    categories: stableCategories,
    customCategories: localCustomCategories,
    categorizationPreferences,
    stats: stats.stats,
    itemsByCategory: stats.itemsByCategory,
    categoryReports: stats.categoryReports,
    history: stableHistory,
    getYearSummary: historyMgmt.getYearSummary,
    finalizeCurrentMonth: historyMgmt.finalizeCurrentMonth,
    isFinalizing: historyMgmt.isFinalizing,
    removeHistoryRecord: historyMgmt.removeHistoryRecord,
    clearHistory: historyMgmt.clearHistory,
    monthChanged: historyMgmt.monthChanged,
    highlightedId: itemOps.highlightedId,
    acknowledgeMonthChange: historyMgmt.acknowledgeMonthChange,

    addItem: itemOps.addItem,
    removeItem: itemOps.removeItem,
    updateQty: itemOps.updateQty,
    updatePrice: itemOps.updatePrice,
    updateItemName: itemOps.updateName,
    toggleBought: itemOps.toggleBought,
    toggleSkip: itemOps.toggleSkip,
    resetAll: itemOps.resetAll,
    clearAll: itemOps.clearAll,
    markAllBought: itemOps.markAllBought,

    resetCustomCategories: categoryMgmt.resetCustomCategories,
    resetPreferences: categoryMgmt.resetPreferences,
    addCategory: categoryMgmt.addCategory,
    removeCategory: categoryMgmt.removeCategory,
    setItemCategory: categoryMgmt.setItemCategory,

    isLoading,
    isOnline,
    isSyncing,
  }), [
    roomMgmt.sharedListId, roomMgmt.isInitializing, roomMgmt.currentUserId,
    roomMgmt.createRoom, roomMgmt.joinRoom, roomMgmt.leaveRoom,
    generateInviteLink, displayName, setDisplayName,
    ownership.isOwner, ownership.isDeleting, ownership.deleteRoom,
    firebaseSync.roomOwnerName,
    stableCategories, localCustomCategories, categorizationPreferences,
    itemOps.optimisticItems,
    stats.stats, stats.itemsByCategory, stats.categoryReports,
    stableHistory,
    historyMgmt.getYearSummary, historyMgmt.finalizeCurrentMonth, historyMgmt.isFinalizing,
    historyMgmt.removeHistoryRecord, historyMgmt.clearHistory,
    historyMgmt.monthChanged, historyMgmt.acknowledgeMonthChange,
    itemOps.highlightedId,
    itemOps.addItem, itemOps.removeItem, itemOps.updateQty, itemOps.updatePrice, itemOps.updateName,
    itemOps.toggleBought, itemOps.toggleSkip,
    itemOps.resetAll, itemOps.clearAll, itemOps.markAllBought,
    categoryMgmt.resetCustomCategories, categoryMgmt.resetPreferences,
    categoryMgmt.addCategory, categoryMgmt.removeCategory, categoryMgmt.setItemCategory,
    isLoading, isOnline, isSyncing,
  ]);
}

// Stabilization utilities: prevent cascading re-renders when Firestore snapshot
// produces a new array reference but content is identical.

/**
 * Compara dois valores individuais de forma inteligente:
 * - Primitivos: igualdade estrita (===)
 * - Objetos com .isEqual() (Firebase Timestamp, GeoPoint): usa o método nativo
 * - Objetos simples: comparação rasa das chaves
 */
function areValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== "object") return false;

  // Firebase Timestamp, GeoPoint, DocumentReference — método nativo de igualdade
  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  if (typeof aObj.isEqual === "function" && typeof bObj.isEqual === "function") {
    return (aObj.isEqual as (other: unknown) => boolean)(bObj);
  }

  // Arrays: comparação element-wise
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!areValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }

  // Objetos simples: comparação rasa recursiva
  const keysA = Object.keys(aObj);
  const keysB = Object.keys(bObj);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    if (!areValuesEqual(aObj[k], bObj[k])) return false;
  }
  return true;
}

/**
 * Comparação rasa dinâmica: itera sobre todas as chaves existentes no objeto
 * anterior. Se um novo campo for adicionado ao modelo de dados, será detectado
 * automaticamente. Seguro contra novos campos — sem manutenção manual.
 * Suporta Firebase Timestamp via .isEqual().
 */
function shallowEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    if (!areValuesEqual(a[k], b[k])) return false;
  }
  return true;
}

function useStableArray<T extends { id: string }>(input: T[]): T[] {
  const ref = useRef<{ items: T[]; map: Map<string, T> } | null>(null);
  const prev = ref.current;
  if (prev && input === prev.items) {
    return input;
  }
  if (!prev || input.length !== prev.map.size || input.some((it) => {
    const existing = prev.map.get(it.id);
    return !existing || !shallowEqual(existing as Record<string, unknown>, it as Record<string, unknown>);
  })) {
    ref.current = { items: input, map: new Map(input.map((i) => [i.id, i])) };
    return input;
  }
  return prev.items;
}

function useStableItems(items: Item[]): Item[] {
  return useStableArray(items);
}

function useStableCategories(cats: Category[]): Category[] {
  return useStableArray(cats);
}

function useStableHistory(hist: HistoryRecord[]): HistoryRecord[] {
  return useStableArray(hist);
}
