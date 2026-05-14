import { useCallback } from "react";
import { doc, writeBatch, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { createItemPayload } from "../../utils/validation/firestorePayloadValidator";
import { ITEM_STATUS } from "../../constants/categories";
import { touchRoom } from "../../lib/firebaseUtils";
import type { Item, BaseItem } from "../../types";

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
    const batch = writeBatch(db);
    baseList.forEach((_, i) => batch.delete(baseDoc(sharedListId!, `${i}`)));
    snapshot.forEach((b, i) => batch.set(baseDoc(sharedListId!, `${i}`), b));
    batch.commit().catch(() => errorToast("Erro ao salvar como base"));
    touchRoom(sharedListId!);
    return snapshot.length;
  }, [items, baseList, sharedListId, ready, errorToast]);

  const loadFromBase = useCallback(() => {
    if (!ready || baseList.length === 0) return 0;
    const batch = writeBatch(db);
    items.forEach((it) => batch.delete(itemDoc(sharedListId!, it.id)));
    baseList.forEach((b) => {
      const id = uid();
      const payload = createItemPayload(id, b.name, b.categoryId, b.qty, ITEM_STATUS.PENDING, undefined);
      if (payload) batch.set(itemDoc(sharedListId!, id), payload);
    });
    batch.commit().catch(() => errorToast("Erro ao carregar da base"));
    touchRoom(sharedListId!);
    return baseList.length;
  }, [baseList, items, sharedListId, ready, errorToast]);

  const clearBase = useCallback(() => {
    if (!ready) return;
    const batch = writeBatch(db);
    baseList.forEach((_, i) => batch.delete(baseDoc(sharedListId!, `${i}`)));
    batch.commit().catch(() => errorToast("Erro ao limpar base"));
    touchRoom(sharedListId!);
  }, [baseList, sharedListId, ready, errorToast]);

  return { saveAsBase, loadFromBase, clearBase };
}