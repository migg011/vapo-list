import { useCallback, useState } from "react";
import {
  doc,
  updateDoc,
  setDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
  increment,
} from "firebase/firestore";
import { db } from "../../lib/firebase";
import { categorize } from "../../services/categorization/categorizer";
import { categoryKey } from "../../utils/data/guessCategory";
import { validateItemName, sanitizePrice } from "../../utils/validation/validateItemName";
import { createItemPayload } from "../../utils/validation/firestorePayloadValidator";
import { ITEM_STATUS } from "../../constants/categories";
import { touchRoom } from "../../lib/firebaseUtils";
import type { Item, AddItemResult } from "../../types";
import type { UserPreferences } from "../../services/categorization/types";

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

const normalizeName = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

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
      const key = normalizeName(cleanName);

      const existing = items.find((it) => normalizeName(it.name) === key);
      if (existing) {
        try {
          await updateDoc(itemDoc(sharedListId!, existing.id), {
            qty: increment(1),
            status: ITEM_STATUS.PENDING,
            updatedAt: serverTimestamp(),
          });
          touchRoom(sharedListId!);
          setHighlightedId(existing.id);
          setTimeout(() => setHighlightedId(null), 1200);
          successToast(`+1 ${cleanName}`);
          return { kind: "merged", item: { ...existing, qty: existing.qty + 1, status: ITEM_STATUS.PENDING }, categoryId: existing.categoryId };
        } catch (err) {
          if (!isNotFound(err)) errorToast(`Erro ao atualizar "${cleanName}"`, err);
          return { kind: "error", error: "Falha ao persistir alteração" };
        }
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
        await setDoc(itemDoc(sharedListId!, itemId), payload);
        touchRoom(sharedListId!);
        setHighlightedId(itemId);
        setTimeout(() => setHighlightedId(null), 1200);
        successToast(`${cleanName} adicionado`);
        return {
          kind: "added",
          item: { id: itemId, name: cleanName, categoryId, qty: 1, status: ITEM_STATUS.PENDING, createdAt: Date.now(), price: undefined },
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
    try {
      await deleteDoc(itemDoc(sharedListId!, id));
      touchRoom(sharedListId!);
      successToast(`${item.name} removido`);
    } catch (err) {
      if (isNotFound(err)) return;
      errorToast("Erro ao remover item", err);
    }
  }, [items, sharedListId, ready, errorToast, successToast]);

  const updateQty = useCallback((id: string, delta: number) => {
    if (!ready) return;
    updateDoc(itemDoc(sharedListId!, id), { qty: increment(delta), updatedAt: serverTimestamp() })
      .then(() => { successToast("Quantidade atualizada"); touchRoom(sharedListId!); })
      .catch((err) => { if (!isNotFound(err)) errorToast("Erro ao atualizar quantidade", err); });
  }, [sharedListId, ready, errorToast, successToast]);

  const updatePrice = useCallback((id: string, price: number | undefined) => {
    if (!ready) return;
    const safe = sanitizePrice(price);
    updateDoc(itemDoc(sharedListId!, id), { price: safe, updatedAt: serverTimestamp() })
      .then(() => { if (safe !== null) { successToast("Preço atualizado"); touchRoom(sharedListId!); } })
      .catch((err) => { if (!isNotFound(err)) errorToast("Erro ao atualizar preço", err); });
  }, [sharedListId, ready, errorToast, successToast]);

  const toggleBought = useCallback((id: string) => {
    if (!ready) return;
    const item = items.find((it) => it.id === id);
    if (!item || item.status === ITEM_STATUS.SKIP) return;
    const newStatus = item.status === ITEM_STATUS.BOUGHT ? ITEM_STATUS.PENDING : ITEM_STATUS.BOUGHT;
    updateDoc(itemDoc(sharedListId!, id), { status: newStatus, updatedAt: serverTimestamp() })
      .then(() => { successToast("Item atualizado"); touchRoom(sharedListId!); })
      .catch((err) => { if (!isNotFound(err)) errorToast("Erro ao marcar como comprado", err); });
  }, [items, sharedListId, ready, errorToast, successToast]);

  const toggleSkip = useCallback((id: string) => {
    if (!ready) return;
    const item = items.find((it) => it.id === id);
    if (!item) return;
    const newStatus = item.status === ITEM_STATUS.SKIP ? ITEM_STATUS.PENDING : ITEM_STATUS.SKIP;
    updateDoc(itemDoc(sharedListId!, id), { status: newStatus, updatedAt: serverTimestamp() })
      .then(() => { successToast("Item atualizado"); touchRoom(sharedListId!); })
      .catch((err) => { if (!isNotFound(err)) errorToast("Erro ao pular item", err); });
  }, [items, sharedListId, ready, errorToast, successToast]);

const resetAll = useCallback(async () => {
    if (!ready) return;
    const batch = writeBatch(db);
    items.forEach((it) => batch.update(itemDoc(sharedListId!, it.id), { status: ITEM_STATUS.PENDING }));
    batch.commit()
      .then(() => { successToast("Lista resetada"); touchRoom(sharedListId!); })
      .catch((err) => { errorToast("Erro ao zerar lista", err); });
  }, [items, sharedListId, ready, errorToast, successToast]);

  const clearAll = useCallback(async () => {
    if (!ready) return;
    const batch = writeBatch(db);
    items.forEach((it) => batch.delete(itemDoc(sharedListId!, it.id)));
    batch.commit()
      .then(() => { successToast("Lista limpa"); touchRoom(sharedListId!); })
      .catch((err) => { errorToast("Erro ao limpar lista", err); });
  }, [items, sharedListId, ready, errorToast, successToast]);

  return { highlightedId, addItem, removeItem, updateQty, updatePrice, toggleBought, toggleSkip, resetAll, clearAll };
}