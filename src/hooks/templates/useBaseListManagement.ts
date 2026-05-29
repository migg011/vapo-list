import { useCallback } from "react";
import { doc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { executeChunkedBatch } from "@/lib/batchUtils";
import { createItemPayload } from "@/utils/validation/firestorePayloadValidator";
import { ITEM_STATUS } from "@/constants/categories";
import { touchRoom } from "@/lib/firebaseUtils";
import type { Item, BaseItem } from "@/types";

interface UseBaseListManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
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

const baseDoc = (listId: string, bid: string) => doc(db, "salas", listId, "listaBase", bid);
const itemDoc = (listId: string, itemId: string) => doc(db, "salas", listId, "items", itemId);

export function useBaseListManagement(
  items: Item[],
  baseList: BaseItem[],
  sharedListId: string | null,
  ready: boolean,
  options?: UseBaseListManagementOptions,
): UseBaseListManagementResult {
  const { onError, onSuccess } = options || {};

  const errorToast = useCallback((msg: string) => onError?.(msg), [onError]);

  const saveAsBase = useCallback(() => {
    if (!ready) return 0;
    const snapshot: BaseItem[] = items.map((it) => ({ name: it.name, categoryId: it.categoryId, qty: it.qty }));
    const ops: Array<{ type: 'delete' | 'set'; ref: ReturnType<typeof baseDoc>; data?: Record<string, unknown> }> = [];
    baseList.forEach((_, i) => ops.push({ type: 'delete', ref: baseDoc(sharedListId!, `${i}`) }));
    snapshot.forEach((b, i) => ops.push({ type: 'set', ref: baseDoc(sharedListId!, `${i}`), data: b as unknown as Record<string, unknown> }));
    executeChunkedBatch(db, ops).catch(() => errorToast("Erro ao salvar como base"));
    touchRoom(sharedListId!);
    return snapshot.length;
  }, [items, baseList, sharedListId, ready, errorToast]);

  const loadFromBase = useCallback(() => {
    if (!ready || baseList.length === 0) return 0;
    const ops: Array<{ type: 'delete' | 'set'; ref: ReturnType<typeof itemDoc>; data?: Record<string, unknown> }> = [];
    items.forEach((it) => ops.push({ type: 'delete', ref: itemDoc(sharedListId!, it.id) }));
    baseList.forEach((b) => {
      const id = uid();
      const payload = createItemPayload(id, b.name, b.categoryId, b.qty, ITEM_STATUS.PENDING, undefined);
      if (payload) ops.push({ type: 'set', ref: itemDoc(sharedListId!, id), data: payload as unknown as Record<string, unknown> });
    });
    executeChunkedBatch(db, ops).catch(() => errorToast("Erro ao carregar da base"));
    touchRoom(sharedListId!);
    return baseList.length;
  }, [baseList, items, sharedListId, ready, errorToast]);

  const clearBase = useCallback(() => {
    if (!ready) return;
    const ops = baseList.map((_, i) => ({ type: 'delete' as const, ref: baseDoc(sharedListId!, `${i}`) }));
    executeChunkedBatch(db, ops).catch(() => errorToast("Erro ao limpar base"));
    touchRoom(sharedListId!);
  }, [baseList, sharedListId, ready, errorToast]);

  return { saveAsBase, loadFromBase, clearBase };
}