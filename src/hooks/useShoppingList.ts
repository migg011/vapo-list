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

  const stats = useShoppingListStats(stableItems, stableCategories);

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

    items: stableItems,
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
    stableItems, stableCategories, localCustomCategories, categorizationPreferences,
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
function useStableItems(items: Item[]): Item[] {
  const ref = useRef<{ items: Item[]; map: Map<string, Item> } | null>(null);
  const prev = ref.current;
  if (!prev || items.length !== prev.map.size || items.some((it) => {
    const existing = prev.map.get(it.id);
    return !existing ||
      existing.name !== it.name ||
      existing.categoryId !== it.categoryId ||
      existing.qty !== it.qty ||
      existing.status !== it.status ||
      existing.price !== it.price ||
      existing.totalPrice !== it.totalPrice ||
      existing.authorityVersion !== it.authorityVersion ||
      existing.createdAt !== it.createdAt;
  })) {
    ref.current = { items, map: new Map(items.map((i) => [i.id, i])) };
    return items;
  }
  return prev.items;
}

function useStableCategories(cats: Category[]): Category[] {
  const ref = useRef<{ cats: Category[]; map: Map<string, Category> } | null>(null);
  const prev = ref.current;
  if (!prev || cats.length !== prev.map.size || cats.some((c) => {
    const existing = prev.map.get(c.id);
    return !existing || existing.name !== c.name || existing.color !== c.color;
  })) {
    ref.current = { cats, map: new Map(cats.map((c) => [c.id, c])) };
    return cats;
  }
  return prev.cats;
}

function useStableHistory(hist: HistoryRecord[]): HistoryRecord[] {
  const ref = useRef<{ hist: HistoryRecord[]; map: Map<string, HistoryRecord> } | null>(null);
  const prev = ref.current;
  if (!prev || hist.length !== prev.map.size || hist.some((h) => {
    const existing = prev.map.get(h.id);
    return !existing || existing.finalizedAt !== h.finalizedAt || existing.totalSpent !== h.totalSpent || existing.totalProjected !== h.totalProjected;
  })) {
    ref.current = { hist, map: new Map(hist.map((h) => [h.id, h])) };
    return hist;
  }
  return prev.hist;
}
