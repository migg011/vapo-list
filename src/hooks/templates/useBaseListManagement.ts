import { useCallback } from "react";
import { doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { executeChunkedBatch } from "@/lib/batchUtils";
import { createItemPayload } from "@/utils/validation/firestorePayloadValidator";
import { ITEM_STATUS } from "@/constants/categories";
import { touchRoom } from "@/lib/firebaseUtils";
import { writeThrough } from "@/services/offline/writeThrough";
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
    const batchOps: Array<{ type: 'delete' | 'set'; path: string; data?: Record<string, unknown> }> = [];
    baseList.forEach((_, i) => batchOps.push({ type: 'delete', path: `salas/${sharedListId}/listaBase/${i}` }));
    snapshot.forEach((b, i) => batchOps.push({ type: 'set', path: `salas/${sharedListId}/listaBase/${i}`, data: b as unknown as Record<string, unknown> }));
    writeThrough(
      `salas/${sharedListId}/listaBase`,
      'writeBatch',
      batchOps,
      () => {
        const dbOps: Array<{ type: 'delete' | 'set'; ref: ReturnType<typeof baseDoc>; data?: Record<string, unknown> }> = [];
        baseList.forEach((_, i) => dbOps.push({ type: 'delete', ref: baseDoc(sharedListId!, `${i}`) }));
        snapshot.forEach((b, i) => dbOps.push({ type: 'set', ref: baseDoc(sharedListId!, `${i}`), data: b as unknown as Record<string, unknown> }));
        return executeChunkedBatch(db, dbOps);
      },
      { priority: 'low' },
    ).catch(() => errorToast("Erro ao salvar como base"));
    touchRoom(sharedListId!);
    return snapshot.length;
  }, [items, baseList, sharedListId, ready, errorToast]);

  const loadFromBase = useCallback(() => {
    if (!ready || baseList.length === 0) return 0;
    const batchOps: Array<{ type: 'delete' | 'set'; path: string; data?: Record<string, unknown> }> = [];
    items.forEach((it) => batchOps.push({ type: 'delete', path: `salas/${sharedListId}/items/${it.id}` }));
    baseList.forEach((b) => {
      const id = uid();
      const payload = createItemPayload(id, b.name, b.categoryId, b.qty, ITEM_STATUS.PENDING, undefined);
      if (payload) batchOps.push({ type: 'set', path: `salas/${sharedListId}/items/${id}`, data: payload as unknown as Record<string, unknown> });
    });
    writeThrough(
      `salas/${sharedListId}/items`,
      'writeBatch',
      batchOps,
      () => {
        const dbOps: Array<{ type: 'delete' | 'set'; ref: ReturnType<typeof itemDoc>; data?: Record<string, unknown> }> = [];
        items.forEach((it) => dbOps.push({ type: 'delete', ref: itemDoc(sharedListId!, it.id) }));
        baseList.forEach((b) => {
          const id = uid();
          const payload = createItemPayload(id, b.name, b.categoryId, b.qty, ITEM_STATUS.PENDING, undefined);
          if (payload) dbOps.push({ type: 'set', ref: itemDoc(sharedListId!, id), data: payload as unknown as Record<string, unknown> });
        });
        return executeChunkedBatch(db, dbOps);
      },
      { priority: 'low' },
    ).catch(() => errorToast("Erro ao carregar da base"));
    touchRoom(sharedListId!);
    return baseList.length;
  }, [baseList, items, sharedListId, ready, errorToast]);

  const clearBase = useCallback(() => {
    if (!ready) return;
    const batchOps = baseList.map((_, i) => ({ type: 'delete' as const, path: `salas/${sharedListId}/listaBase/${i}` }));
    writeThrough(
      `salas/${sharedListId}/listaBase`,
      'writeBatch',
      batchOps,
      () => {
        const dbOps = baseList.map((_, i) => ({ type: 'delete' as const, ref: baseDoc(sharedListId!, `${i}`) }));
        return executeChunkedBatch(db, dbOps);
      },
      { priority: 'low' },
    ).catch(() => errorToast("Erro ao limpar base"));
    touchRoom(sharedListId!);
  }, [baseList, sharedListId, ready, errorToast]);

  return { saveAsBase, loadFromBase, clearBase };
}