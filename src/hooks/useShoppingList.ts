/**
 * useShoppingList.ts
 *
 * Arquitetura: Local-first puro.
 *
 * - Modo local: SEMPRE ativo por padrão
 * - Modo Firebase: ATIVADO SOMENTE após usuário clicar em "Ativar sincronização"
 * - Nenhum listener Firestore ativo em modo local
 * - Nenhum estado visual de erro em modo local
 */

import { useCallback, useState } from "react";
import { useRoomManagement } from "./core/useRoomManagement";
import { useSyncManager } from "./core/useSyncManager";
import { useItemOperations } from "./items/useItemOperations";
import { useCategoryManagement } from "./items/useCategoryManagement";
import { useBaseListManagement } from "./templates/useBaseListManagement";
import { useHistoryManagement } from "./templates/useHistoryManagement";
import { useShoppingListStats } from "./computed/useShoppingListStats";
import { useFeedback, MESSAGES } from "./useFeedback";
import { DEFAULT_CATEGORIES } from "../constants/categories";
import type { Category } from "../types";

interface UseShoppingListOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

export function useShoppingList(options?: UseShoppingListOptions) {
  const { onError, onSuccess } = options || {};

  const {
    showSuccess,
    showError,
    showWarning,
    showInfo,
    showLoading,
    isOnline,
    isSyncing,
  } = useFeedback();

  const roomMgmt = useRoomManagement({
    onError,
    onSuccess,
    onSyncEnabled: () => showSuccess("Lista sincronizada!"),
  });

  const syncManager = useSyncManager(roomMgmt.sharedListId, roomMgmt.isLocalMode ? "local" : "firebase");

  const [localCustomCategories, setLocalCustomCategories] = useState<Record<string, string>>({});

  const categories: Category[] = syncManager.categories.length > 0
    ? syncManager.categories
    : (DEFAULT_CATEGORIES as Category[]);

  const itemOps = useItemOperations(
    syncManager.items,
    localCustomCategories,
    roomMgmt.sharedListId,
    roomMgmt.sharedListId !== null,
    {
      onError,
      onSuccess,
      syncMode: roomMgmt.isLocalMode ? "local" : "firebase",
      persistItems: syncManager.persistItems,
    },
  );

  const categoryMgmt = useCategoryManagement(
    syncManager.items,
    categories,
    localCustomCategories,
    roomMgmt.sharedListId,
    roomMgmt.sharedListId !== null,
    setLocalCustomCategories,
    {
      onError,
      onSuccess,
      syncMode: roomMgmt.isLocalMode ? "local" : "firebase",
      persistCustomCategories: syncManager.persistCustomCategories,
    },
  );

  const baseListMgmt = useBaseListManagement(
    syncManager.items,
    syncManager.baseList,
    roomMgmt.sharedListId,
    roomMgmt.sharedListId !== null,
    {
      onError,
      onSuccess,
      syncMode: roomMgmt.isLocalMode ? "local" : "firebase",
      persistBaseList: syncManager.persistBaseList,
      persistItems: syncManager.persistItems,
    },
  );

  const historyMgmt = useHistoryManagement(
    syncManager.items,
    categories,
    syncManager.history,
    roomMgmt.sharedListId,
    roomMgmt.sharedListId !== null,
    {
      onError,
      onSuccess,
      syncMode: roomMgmt.isLocalMode ? "local" : "firebase",
      persistHistory: syncManager.persistHistory,
      persistItems: syncManager.persistItems,
    },
  );

  const stats = useShoppingListStats(syncManager.items, categories);

  const sortedHistory = [...syncManager.history].sort((a, b) =>
    a.id < b.id ? 1 : -1
  );

  const isLoading = syncManager.isLoading || roomMgmt.isInitializing;

  const generateInviteLink = useCallback((listId: string): string => {
    const baseUrl = window.location.origin;
    return `${baseUrl}/join/${listId}`;
  }, []);

  return {
    sharedListId: roomMgmt.sharedListId,
    isLocalMode: roomMgmt.isLocalMode,
    isInitializing: roomMgmt.isInitializing,
    isMigrating: roomMgmt.isMigrating,
    createRoom: roomMgmt.createRoom,
    joinRoom: roomMgmt.joinRoom,
    leaveRoom: roomMgmt.leaveRoom,
    enableSync: roomMgmt.enableSync,
    generateInviteLink,

    items: syncManager.items,
    categories,
    customCategories: localCustomCategories,
    baseList: syncManager.baseList,
    stats: stats.stats,
    itemsByCategory: stats.itemsByCategory,
    categoryReports: stats.categoryReports,
    history: sortedHistory,
    getYearSummary: historyMgmt.getYearSummary,
    finalizeCurrentMonth: historyMgmt.finalizeCurrentMonth,
    removeHistoryRecord: historyMgmt.removeHistoryRecord,
    clearHistory: historyMgmt.clearHistory,
    monthChanged: historyMgmt.monthChanged,
    highlightedId: itemOps.highlightedId,
    acknowledgeMonthChange: historyMgmt.acknowledgeMonthChange,

    addItem: itemOps.addItem,
    removeItem: itemOps.removeItem,
    updateQty: itemOps.updateQty,
    updatePrice: itemOps.updatePrice,
    toggleBought: itemOps.toggleBought,
    toggleSkip: itemOps.toggleSkip,
    resetAll: itemOps.resetAll,
    clearAll: itemOps.clearAll,

    resetCustomCategories: categoryMgmt.resetCustomCategories,
    addCategory: categoryMgmt.addCategory,
    removeCategory: categoryMgmt.removeCategory,
    setItemCategory: categoryMgmt.setItemCategory,

    saveAsBase: baseListMgmt.saveAsBase,
    loadFromBase: baseListMgmt.loadFromBase,
    clearBase: baseListMgmt.clearBase,

    isLoading,
    isOnline,
    isSyncing,
  } as const;
}