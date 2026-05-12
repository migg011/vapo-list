/**
 * useShoppingList.ts - REFATORADO
 *
 * ARQUITETURA: Orquestração de responsabilidades separadas
 *
 * Este hook agora apenas COMPÕE hooks especializados, mantendo a mesma
 * interface pública para não quebrar componentes existentes.
 *
 * Composição:
 * - useRoomManagement: criar/entrar em salas + migração
 * - useSyncManager: abstração entre local e Firebase
 * - useItemOperations: CRUD de items
 * - useCategoryManagement: CRUD de categorias
 * - useBaseListManagement: CRUD de template
 * - useHistoryManagement: histórico + analytics
 * - useShoppingListStats: stats memoizados
 * - useFeedback: sistema de toasts e feedback visual
 */

import { useCallback, useEffect, useState } from "react";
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

  // ── Feedback System (Toasts) ────
  const {
    showSuccess,
    showError,
    showWarning,
    showInfo,
    showLoading,
    isOnline,
    isSyncing,
  } = useFeedback();

  // ── 1. Room Management ────
  const roomMgmt = useRoomManagement({
    onError,
    onSuccess,
    onRoomCreated: () => showSuccess(MESSAGES.room.created),
    onRoomJoined: () => showSuccess(MESSAGES.room.joined),
    onRoomLeft: () => showInfo(MESSAGES.room.left),
    onMigrationStarted: () => showLoading(MESSAGES.migration.started),
    onMigrationComplete: () => showSuccess(MESSAGES.migration.completed),
    onMigrationSkipped: () => showInfo(MESSAGES.migration.skipped),
    onMigrationError: (error) => showError(MESSAGES.migration.error),
  });

  // ── 2. Sync Manager (local ou Firebase) ────
  const syncManager = useSyncManager(roomMgmt.sharedListId);

  // ── Computed flag: está pronto? ────
  const ready = Boolean(roomMgmt.sharedListId) && syncManager.ready;

  // ── 3. Categories: state local para customCategories ────
  const [localCustomCategories, setLocalCustomCategories] = useState<Record<string, string>>({});

  // Sincronizar customCategories do storage
  useEffect(() => {
    setLocalCustomCategories(syncManager.customCategories);
  }, [syncManager.customCategories]);

  // Usar categories do storage ou defaults
  const categories: Category[] = syncManager.categories.length > 0
    ? syncManager.categories
    : (DEFAULT_CATEGORIES as Category[]);

  // ── 4. Item Operations ────
  const itemOps = useItemOperations(
    syncManager.items,
    localCustomCategories,
    roomMgmt.sharedListId,
    ready,
    {
      onError,
      onSuccess,
      syncMode: syncManager.mode,
      persistItems: syncManager.persistItems,
    },
  );

  // ── 5. Category Management ────
  const categoryMgmt = useCategoryManagement(
    syncManager.items,
    categories,
    localCustomCategories,
    roomMgmt.sharedListId,
    ready,
    setLocalCustomCategories,
    {
      onError,
      onSuccess,
      syncMode: syncManager.mode,
      persistCustomCategories: syncManager.persistCustomCategories,
      persistCategories: undefined,
    },
  );

  // ── 6. Base List Management ────
  const baseListMgmt = useBaseListManagement(
    syncManager.items,
    syncManager.baseList,
    roomMgmt.sharedListId,
    ready,
    {
      onError,
      onSuccess,
      syncMode: syncManager.mode,
      persistBaseList: syncManager.persistBaseList,
      persistItems: syncManager.persistItems,
    },
  );

  // ── 7. History Management ────
  const historyMgmt = useHistoryManagement(
    syncManager.items,
    categories,
    syncManager.history,
    roomMgmt.sharedListId,
    ready,
    {
      onError,
      onSuccess,
      syncMode: syncManager.mode,
      persistHistory: syncManager.persistHistory,
      persistItems: syncManager.persistItems,
    },
  );

  // ── 8. Stats (computed memoized) ────
  const stats = useShoppingListStats(syncManager.items, categories);

  // ── Sorted history (memoized no componente original, agora aqui) ────
  const sortedHistory = [...syncManager.history].sort((a, b) =>
    a.id < b.id ? 1 : -1
  );

  // ── Flag composita: isLoading ────
  const isLoading =
    syncManager.isLoading || roomMgmt.isInitializing;

  // ── Gerar link de convite ────
  const generateInviteLink = useCallback((listId: string): string => {
    const baseUrl = window.location.origin;
    return `${baseUrl}/join/${listId}`;
  }, []);

  // ── API Pública (mesma interface do original) ────
  return {
    // ── Estado da sala
    sharedListId: roomMgmt.sharedListId,
    isInitializing: roomMgmt.isInitializing,
    isMigrating: roomMgmt.isMigrating,
    migrationData: roomMgmt.migrationData,
    hasMigrationData: roomMgmt.hasMigrationData,
    migrateLocalData: roomMgmt.migrateLocalData,
    skipMigration: roomMgmt.skipMigration,
    createRoom: roomMgmt.createRoom,
    joinRoom: roomMgmt.joinRoom,
    leaveRoom: roomMgmt.leaveRoom,
    generateInviteLink,

    // ── Dados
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

    // ── Operações em items
    addItem: itemOps.addItem,
    removeItem: itemOps.removeItem,
    updateQty: itemOps.updateQty,
    updatePrice: itemOps.updatePrice,
    toggleBought: itemOps.toggleBought,
    toggleSkip: itemOps.toggleSkip,
    resetAll: itemOps.resetAll,
    clearAll: itemOps.clearAll,

    // ── Operações em categorias
    resetCustomCategories: categoryMgmt.resetCustomCategories,
    addCategory: categoryMgmt.addCategory,
    removeCategory: categoryMgmt.removeCategory,
    setItemCategory: categoryMgmt.setItemCategory,

    // ── Operações em lista base
    saveAsBase: baseListMgmt.saveAsBase,
    loadFromBase: baseListMgmt.loadFromBase,
    clearBase: baseListMgmt.clearBase,

    // ── Estado de loading
    isLoading,

    // ── Estado de conexão (novo)
    isOnline,
    isSyncing,
  } as const;
}