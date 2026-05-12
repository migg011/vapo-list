/**
 * useBaseListManagement.ts
 *
 * RESPONSABILIDADE ÚNICA: Operações em lista base (templates)
 *
 * Este hook:
 * - Salvar lista atual como template
 * - Carregar template (substituir lista atual)
 * - Limpar template
 *
 * Suporta dois modos: "firebase" (Firestore) e "local" (localStorage).
 *
 * Entrada: items[], baseList[], sharedListId
 * Saída: funções para operar em templates
 */

import { useCallback } from "react";
import {
  doc,
  writeBatch,
  deleteDoc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";
import { getDb } from "../../lib/firebase";
import { createItemPayload } from "../../utils/validation/firestorePayloadValidator";
import { ITEM_STATUS } from "../../constants/categories";
import type { Item, BaseItem } from "../../types";

interface UseBaseListManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  syncMode?: "firebase" | "local";
  persistBaseList?: (list: BaseItem[]) => void;
  persistItems?: (items: Item[]) => void;
}

interface UseBaseListManagementResult {
  saveAsBase: () => number;
  loadFromBase: () => number;
  clearBase: () => void;
}

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const baseDoc = (listId: string, bid: string) =>
  doc(getDb(), "salas", listId, "listaBase", bid);

const itemDoc = (listId: string, itemId: string) =>
  doc(getDb(), "salas", listId, "items", itemId);

export function useBaseListManagement(
  items: Item[],
  baseList: BaseItem[],
  sharedListId: string | null,
  ready: boolean,
  options?: UseBaseListManagementOptions,
): UseBaseListManagementResult {
  const {
    onError,
    onSuccess,
    syncMode = "firebase",
    persistBaseList,
    persistItems,
  } = options || {};

  const handleError = (errorMsg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : errorMsg;
    console.error(message, err);
    onError?.(message);
  };

  const handleSuccess = (message: string) => {
    onSuccess?.(message);
  };

  // ── Salvar lista atual como template ────
  const saveAsBase = useCallback(() => {
    if (!ready) return 0;
    const snapshot: BaseItem[] = items.map((it) => ({
      name: it.name,
      categoryId: it.categoryId,
      qty: it.qty,
    }));

    if (syncMode === "local") {
      persistBaseList?.(snapshot);
      handleSuccess(`${snapshot.length} itens salvos na base`);
      return snapshot.length;
    }

    const batch = writeBatch(getDb());
    baseList.forEach((_, i) => {
      batch.delete(baseDoc(sharedListId!, `${i}`));
    });
    snapshot.forEach((b, i) => {
      batch.set(baseDoc(sharedListId!, `${i}`), b);
    });
    batch.commit().catch((err) => {
      handleError("Erro ao salvar como base", err);
    });
    return snapshot.length;
  }, [items, baseList, sharedListId, syncMode, persistBaseList, ready]);

  // ── Carregar template (substituir lista atual) ────
  const loadFromBase = useCallback(() => {
    if (!ready || baseList.length === 0) return 0;

    if (syncMode === "local") {
      const newItems: Item[] = baseList.map((b) => ({
        id: uid(),
        name: b.name,
        categoryId: b.categoryId,
        qty: b.qty,
        status: ITEM_STATUS.PENDING,
        createdAt: Date.now(),
        price: undefined,
      }));
      persistItems?.(newItems);
      handleSuccess(`${newItems.length} itens carregados da base`);
      return newItems.length;
    }

    const batch = writeBatch(getDb());
    items.forEach((it) => {
      batch.delete(itemDoc(sharedListId!, it.id));
    });
    baseList.forEach((b) => {
      const id = uid();
      const payload = createItemPayload(id, b.name, b.categoryId, b.qty, ITEM_STATUS.PENDING, undefined);
      if (payload) {
        batch.set(itemDoc(sharedListId!, id), payload);
      }
    });
    batch.commit().catch((err) => {
      handleError("Erro ao carregar da base", err);
    });
    return baseList.length;
  }, [baseList, items, sharedListId, syncMode, persistItems, ready]);

  // ── Limpar template ────
  const clearBase = useCallback(() => {
    if (!ready) return;

    if (syncMode === "local") {
      persistBaseList?.([]);
      handleSuccess("Template limpo");
      return;
    }

    const batch = writeBatch(getDb());
    baseList.forEach((_, i) => {
      batch.delete(baseDoc(sharedListId!, `${i}`));
    });
    batch.commit().catch((err) => {
      handleError("Erro ao limpar base", err);
    });
  }, [baseList, sharedListId, syncMode, persistBaseList, ready]);

  return {
    saveAsBase,
    loadFromBase,
    clearBase,
  };
}
