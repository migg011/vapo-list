import { useCallback, useState } from "react";
import {
  doc,
  updateDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
  increment,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { executeChunkedBatch } from "@/lib/batchUtils";
import { writeThrough } from "@/services/offline/writeThrough";
import { markIncrement, markTimestamp } from "@/services/offline/serializer";
import { categorize } from "@/services/categorization/categorizer";
import { categoryKey } from "@/utils/data/guessCategory";
import { validateItemName, sanitizePrice } from "@/utils/validation/validateItemName";
import { createItemPayload } from "@/utils/validation/firestorePayloadValidator";
import { ITEM_STATUS } from "@/constants/categories";
import { touchRoom } from "@/lib/firebaseUtils";
import type { Item, AddItemResult } from "@/types";
import type { UserPreferences } from "@/services/categorization/types";

interface UseItemOperationsOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

interface UseItemOperationsResult {
  highlightedId: string | null;
  addItem: (name: string, fallbackCategoryId: string) => Promise<AddItemResult>;
  removeItem: (id: string) => Promise<void>;
  updateQty: (id: string, delta: number) => void;
  updatePrice: (id: string, price: number | undefined) => void;
  toggleBought: (id: string) => void;
  toggleSkip: (id: string) => void;
  resetAll: () => Promise<void>;
  clearAll: () => Promise<void>;
}

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

import { normalizeForDedup } from "@/lib/textUtils";

const itemDoc = (listId: string, itemId: string) =>
  doc(db, "salas", listId, "items", itemId);

export function useItemOperations(
  items: Item[],
  customCategories: Record<string, string>,
  categorizationPreferences: UserPreferences | null,
  sharedListId: string | null,
  ready: boolean,
  options?: UseItemOperationsOptions,
): UseItemOperationsResult {
  const { onError, onSuccess } = options || {};
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const successToast = useCallback((message: string) => onSuccess?.(message), [onSuccess]);
  const errorToast = useCallback((msg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : String(err ?? msg);
    console.error(message, err);
    onError?.(message);
  }, [onError]);

  const isNotFound = (err: unknown) => err instanceof Error && err.message.includes("not found");

  const addItem = useCallback(
    async (name: string, fallbackCategoryId: string): Promise<AddItemResult> => {
      const validation = validateItemName(name);
      if (!validation.valid) return { kind: "error", error: validation.error };
      if (!ready) return { kind: "error", error: "Lista não disponível" };

      const cleanName = validation.value;
      const key = normalizeForDedup(cleanName);

      const existing = items.find((it) => normalizeForDedup(it.name) === key);
      if (existing) {
        const mergeResult = await writeThrough(
          `salas/${sharedListId}/items/${existing.id}`,
          'updateDoc',
          { qty: markIncrement(1), status: ITEM_STATUS.PENDING, updatedAt: markTimestamp() },
          () => updateDoc(itemDoc(sharedListId!, existing.id), {
            qty: increment(1),
            status: ITEM_STATUS.PENDING,
            updatedAt: serverTimestamp(),
          }),
          { priority: 'critical', deduplicationKey: `merge:${existing.id}`, shouldQueueOnError: (err) => !String(err).includes('not found') },
        );
        if (mergeResult.kind === 'error') {
          if (mergeResult.error.includes('not found')) return { kind: 'error', error: 'Falha ao persistir alteração' };
          errorToast(`Erro ao atualizar "${cleanName}"`, new Error(mergeResult.error));
          return { kind: 'error', error: 'Falha ao persistir alteração' };
        }
        touchRoom(sharedListId!);
        setHighlightedId(existing.id);
        setTimeout(() => setHighlightedId(null), 1200);
        successToast(`+1 ${cleanName}`);
        return { kind: "merged", item: { ...existing, qty: existing.qty + 1, status: ITEM_STATUS.PENDING }, categoryId: existing.categoryId };
      }

      const userPref = customCategories[categoryKey(cleanName)];
      const guessed = userPref ?? categorize(cleanName, categorizationPreferences).categoryId;
      const categoryId = guessed !== "outros" ? guessed : (fallbackCategoryId ?? "outros");
      const itemId = uid();

      const payload = createItemPayload(itemId, cleanName, categoryId, 1, ITEM_STATUS.PENDING, undefined);

      if (!payload) {
        errorToast("Falha ao normalizar item");
        return { kind: "error", error: "Falha ao normalizar dados" };
      }

      try {
        const addResult = await writeThrough(
          `salas/${sharedListId}/items/${itemId}`,
          'setDoc',
          payload as Record<string, unknown>,
          () => setDoc(itemDoc(sharedListId!, itemId), payload!),
          { priority: 'critical', deduplicationKey: `item:${itemId}` },
        );
        if (addResult.kind === 'error') {
          if (!String(addResult.error).includes('not found')) errorToast(`Erro ao adicionar "${cleanName}"`, new Error(addResult.error));
          return { kind: "error", error: "Falha ao persistir item" };
        }
        touchRoom(sharedListId!);
        setHighlightedId(itemId);
        setTimeout(() => setHighlightedId(null), 1200);
      successToast(`${cleanName} adicionado`);
      return {
        kind: "added",
        item: { id: itemId, name: cleanName, categoryId, qty: 1, status: ITEM_STATUS.PENDING, createdAt: Date.now(), price: undefined, totalPrice: undefined },
        categoryId,
        autoDetected: Boolean(guessed),
        fromUserPref: Boolean(userPref),
      };
      } catch (err) {
        if (!isNotFound(err)) errorToast(`Erro ao adicionar "${cleanName}"`, err);
        return { kind: "error", error: "Falha ao persistir item" };
      }
    },
    [items, customCategories, categorizationPreferences, sharedListId, ready, errorToast, successToast],
  );

  const removeItem = useCallback(async (id: string) => {
    if (!ready) return;
    const item = items.find((it) => it.id === id);
    if (!item) return;
    const result = await writeThrough(
      `salas/${sharedListId}/items/${id}`,
      'deleteDoc',
      null,
      () => deleteDoc(itemDoc(sharedListId!, id)),
      { priority: 'high', deduplicationKey: `delete:${id}`, shouldQueueOnError: (err) => !String(err).includes('not found') },
    );
    if (result.kind === 'error') {
      if (result.error.includes('not found')) return;
      errorToast("Erro ao remover item", new Error(result.error));
      return;
    }
    touchRoom(sharedListId!);
    successToast(`${item.name} removido`);
  }, [items, sharedListId, ready, errorToast, successToast]);

  const updateQty = useCallback((id: string, delta: number) => {
    if (!ready) return;
    writeThrough(
      `salas/${sharedListId}/items/${id}`,
      'updateDoc',
      { qty: markIncrement(delta), updatedAt: markTimestamp() },
      () => updateDoc(itemDoc(sharedListId!, id), { qty: increment(delta), updatedAt: serverTimestamp() }),
      { priority: 'high', deduplicationKey: `qty:${id}` },
    ).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        errorToast("Erro ao atualizar quantidade", new Error(result.error));
        return;
      }
      successToast("Quantidade atualizada"); touchRoom(sharedListId!);
    });
  }, [sharedListId, ready, errorToast, successToast]);

  const updatePrice = useCallback((id: string, price: number | undefined) => {
    if (!ready) return;
    const safe = sanitizePrice(price);
    const item = items.find((it) => it.id === id);
    const totalPrice = safe !== null && item ? safe * Math.max(item.qty, 1) : null;
    writeThrough(
      `salas/${sharedListId}/items/${id}`,
      'updateDoc',
      { price: safe, totalPrice, updatedAt: markTimestamp() },
      () => updateDoc(itemDoc(sharedListId!, id), { price: safe, totalPrice, updatedAt: serverTimestamp() }),
      { priority: 'high', deduplicationKey: `price:${id}` },
    ).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        errorToast("Erro ao atualizar preço", new Error(result.error));
        return;
      }
      if (safe !== null) { successToast("Preço atualizado"); touchRoom(sharedListId!); }
    });
  }, [items, sharedListId, ready, errorToast, successToast]);

  const toggleBought = useCallback((id: string) => {
    if (!ready) return;
    const item = items.find((it) => it.id === id);
    if (!item || item.status === ITEM_STATUS.SKIP) return;
    const newStatus = item.status === ITEM_STATUS.BOUGHT ? ITEM_STATUS.PENDING : ITEM_STATUS.BOUGHT;
    writeThrough(
      `salas/${sharedListId}/items/${id}`,
      'updateDoc',
      { status: newStatus, updatedAt: markTimestamp() },
      () => updateDoc(itemDoc(sharedListId!, id), { status: newStatus, updatedAt: serverTimestamp() }),
      { priority: 'medium', deduplicationKey: `bought:${id}`, shouldQueueOnError: (err) => !String(err).includes('not found') },
    ).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        errorToast("Erro ao marcar como comprado", new Error(result.error));
        return;
      }
      successToast("Item atualizado"); touchRoom(sharedListId!);
    });
  }, [items, sharedListId, ready, errorToast, successToast]);

  const toggleSkip = useCallback((id: string) => {
    if (!ready) return;
    const item = items.find((it) => it.id === id);
    if (!item) return;
    const newStatus = item.status === ITEM_STATUS.SKIP ? ITEM_STATUS.PENDING : ITEM_STATUS.SKIP;
    writeThrough(
      `salas/${sharedListId}/items/${id}`,
      'updateDoc',
      { status: newStatus, updatedAt: markTimestamp() },
      () => updateDoc(itemDoc(sharedListId!, id), { status: newStatus, updatedAt: serverTimestamp() }),
      { priority: 'medium', deduplicationKey: `skip:${id}`, shouldQueueOnError: (err) => !String(err).includes('not found') },
    ).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        errorToast("Erro ao pular item", new Error(result.error));
        return;
      }
      successToast("Item atualizado"); touchRoom(sharedListId!);
    });
  }, [items, sharedListId, ready, errorToast, successToast]);

const resetAll = useCallback(async () => {
    if (!ready) return;
    const ops = items.map((it) => ({ type: 'update' as const, ref: itemDoc(sharedListId!, it.id), data: { status: ITEM_STATUS.PENDING } }));
    executeChunkedBatch(db, ops)
      .then(() => { successToast("Lista resetada"); touchRoom(sharedListId!); })
      .catch((err) => { errorToast("Erro ao zerar lista", err); });
  }, [items, sharedListId, ready, errorToast, successToast]);

  const clearAll = useCallback(async () => {
    if (!ready) return;
    const ops = items.map((it) => ({ type: 'delete' as const, ref: itemDoc(sharedListId!, it.id) }));
    executeChunkedBatch(db, ops)
      .then(() => { successToast("Lista limpa"); touchRoom(sharedListId!); })
      .catch((err) => { errorToast("Erro ao limpar lista", err); });
  }, [items, sharedListId, ready, errorToast, successToast]);

  return { highlightedId, addItem, removeItem, updateQty, updatePrice, toggleBought, toggleSkip, resetAll, clearAll };
}