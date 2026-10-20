//BACKEND + INTEGRAÇÃO COM BANCO DE DADOS

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAutenticacao } from "@/biblioteca/useAutenticacao";
import { useDisplayName } from "./core/useDisplayName";
import { useRoomOwnership } from "./core/useRoomOwnership";
import { useRoomManagement } from "./core/useRoomManagement";
import { useFirebaseSync, type MotivoDeFimDeSessao } from "./core/useFirebaseSync";
import { useItemOperations } from "./items/useItemOperations";
import { useCategoryManagement } from "./items/useCategoryManagement";
import { useHistoryManagement } from "./templates/useHistoryManagement";
import { useShoppingListStats } from "./computed/useShoppingListStats";
import { useFeedback } from "./ui/useFeedback";
import { CATEGORIAS_PADRAO } from "@/constants/categories";
import { iniciarAgendadorDeReproducao, pararAgendadorDeReproducao } from "@/services/foraLinha/reproducao";
import {
  areCategoriesEqual,
  areHistoryRecordsEqual,
  areItemFieldsEqual,
} from "./core/snapshotItems";
import type { Category, HistoryRecord, Item } from "@/types";
import type { PreferenciasDoUsuario } from "@/services/categorizacao/tipos";

interface UseShoppingListOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onSessionEnd?: (reason: MotivoDeFimDeSessao) => void;
}

export function useShoppingList(options?: UseShoppingListOptions) {
  const { onError, onSuccess, onSessionEnd } = options || {};
  const { isOnline, isSyncing } = useFeedback();
  const { uid } = useAutenticacao();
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
    useState<PreferenciasDoUsuario | null>(null);
  const syncedFromFirestore = useRef(false);

  // Isolamento de sala: ao trocar de sala, o estado local (preferências de
  // categorização e categorias customizadas) é ZERADO e re-sincronizado a
  // partir da sala nova — nada vaza entre sessões dentro da mesma SPA.
  const previousRoomRef = useRef<string | null>(null);
  useEffect(() => {
    const roomId = roomMgmt.sharedListId;
    if (previousRoomRef.current !== roomId) {
      previousRoomRef.current = roomId;
      syncedFromFirestore.current = false;
      setLocalCustomCategories({});
      setLocalPreferences(null);
    }
  }, [roomMgmt.sharedListId]);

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
      : (CATEGORIAS_PADRAO as Category[]);

  const ready = Boolean(roomMgmt.sharedListId) && firebaseSync.isReady;

  useEffect(() => {
    iniciarAgendadorDeReproducao();
    return () => { pararAgendadorDeReproducao(); };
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
 * Camada única e canônica de estabilização: delega a comparação de igualdade
 * aos comparadores de campo de snapshotItems.ts (fonte única da verdade).
 * A cadeia anterior de 4 comparadores manuais paralelos foi consolidada aqui —
 * qualquer campo novo é decidido UMA vez, na ingestão.
 */
function useStableArray<T extends { id: string }>(
  input: T[],
  areEqual: (a: T, b: T) => boolean,
): T[] {
  const ref = useRef<{ items: T[]; map: Map<string, T> } | null>(null);
  const prev = ref.current;
  if (prev && input === prev.items) {
    return input;
  }
  if (!prev || input.length !== prev.map.size || input.some((it) => {
    const existing = prev.map.get(it.id);
    return !existing || !areEqual(existing, it);
  })) {
    ref.current = { items: input, map: new Map(input.map((i) => [i.id, i])) };
    return input;
  }
  return prev.items;
}

function useStableItems(items: Item[]): Item[] {
  return useStableArray(items, areItemFieldsEqual);
}

function useStableCategories(cats: Category[]): Category[] {
  return useStableArray(cats, areCategoriesEqual);
}

function useStableHistory(hist: HistoryRecord[]): HistoryRecord[] {
  return useStableArray(hist, areHistoryRecordsEqual);
}
