/**
 * useItemOperations.ts
 *
 * RESPONSABILIDADE ÚNICA: Operações CRUD em items
 *
 * Este hook:
 * - Adicionar item (com deduplicação e auto-detecção de categoria)
 * - Remover item
 * - Atualizar quantidade
 * - Atualizar preço
 * - Marcar como comprado
 * - Marcar como pulado
 * - Resetar todos (voltar ao PENDING)
 * - Limpar todos
 *
 * Suporta dois modos: "firebase" (Firestore) e "local" (localStorage).
 *
 * Entrada: items[], customCategories, sharedListId, callbacks
 * Saída: funções para operar em items
 */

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
import { getDb } from "../../lib/firebase";
import { guessCategory, categoryKey } from "../../utils/data/guessCategory";
import { validateItemName, sanitizePrice } from "../../utils/validation/validateItemName";
import { createItemPayload, updateItemPayload } from "../../utils/validation/firestorePayloadValidator";
import { ITEM_STATUS } from "../../constants/categories";
import type { Item, AddItemResult } from "../../types";

interface UseItemOperationsOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onItemAdded?: (name: string) => void;
  onItemUpdated?: () => void;
  onItemRemoved?: (name: string) => void;
  onItemMerged?: (name: string) => void;
  syncMode?: "firebase" | "local";
  persistItems?: (items: Item[]) => void;
}

interface UseItemOperationsResult {
  highlightedId: string | null;
  addItem: (name: string, fallbackCategoryId: string) => AddItemResult;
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
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const itemDoc = (listId: string, itemId: string) =>
  doc(getDb(), "salas", listId, "items", itemId);

export function useItemOperations(
  items: Item[],
  customCategories: Record<string, string>,
  sharedListId: string | null,
  ready: boolean,
  options?: UseItemOperationsOptions,
): UseItemOperationsResult {
  const { onError, onSuccess, syncMode = "firebase", persistItems } = options || {};

  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const handleError = (errorMsg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : errorMsg;
    console.error(message, err);
    onError?.(message);
  };

  const handleSuccess = (message: string) => {
    onSuccess?.(message);
  };

  const applyLocalItems = (updated: Item[]) => {
    persistItems?.(updated);
  };

  // ── Adicionar item ────
  const addItem = useCallback(
    (name: string, fallbackCategoryId: string): AddItemResult => {
      const validation = validateItemName(name);
      if (!validation.valid) return { kind: "error", error: validation.error };
      if (!ready) return { kind: "error", error: "Lista não conectada" };

      const cleanName = validation.value;
      const key = normalizeName(cleanName);

      const existing = items.find((it) => normalizeName(it.name) === key);
      if (existing) {
        if (syncMode === "local") {
          const updated: Item = {
            ...existing,
            qty: existing.qty + 1,
            status: ITEM_STATUS.PENDING,
          };
          applyLocalItems(items.map((it) => (it.id === existing.id ? updated : it)));
          setHighlightedId(existing.id);
          setTimeout(() => setHighlightedId(null), 1200);
          return { kind: "merged", item: updated, categoryId: existing.categoryId };
        }
        const updated: Item = {
          ...existing,
          qty: existing.qty + 1,
          status: ITEM_STATUS.PENDING,
        };
        const updatePayload = updateItemPayload({ qty: updated.qty, status: updated.status });
        if (!updatePayload) {
          handleError("Falha ao normalizar atualização de item");
          return { kind: "error", error: "Falha ao normalizar dados" };
        }
        updateDoc(itemDoc(sharedListId!, existing.id), updatePayload)
          .then(() => handleSuccess(`+1 ${cleanName}`))
          .catch((err) => handleError(`Erro ao atualizar "${cleanName}"`, err));
        setHighlightedId(existing.id);
        setTimeout(() => setHighlightedId(null), 1200);
        return { kind: "merged", item: updated, categoryId: existing.categoryId };
      }

      const userPref = customCategories[categoryKey(cleanName)];
      const guessed = userPref ?? guessCategory(cleanName);
      const categoryId = guessed ?? fallbackCategoryId ?? "outros";

      const itemId = uid();
      const newItem: Item = {
        id: itemId,
        name: cleanName,
        categoryId,
        qty: 1,
        status: ITEM_STATUS.PENDING,
        createdAt: Date.now(),
        price: undefined,
      };

      if (syncMode === "local") {
        applyLocalItems([...items, newItem]);
        setHighlightedId(newItem.id);
        setTimeout(() => setHighlightedId(null), 1200);
        return {
          kind: "added",
          item: newItem,
          categoryId,
          autoDetected: Boolean(guessed),
          fromUserPref: Boolean(userPref),
        };
      }

      const payload = createItemPayload(itemId, cleanName, categoryId, 1, ITEM_STATUS.PENDING, undefined);
      if (!payload) {
        handleError("Falha ao normalizar item");
        return { kind: "error", error: "Falha ao normalizar dados" };
      }

      setDoc(itemDoc(sharedListId!, itemId), payload)
        .then(() => handleSuccess(`${cleanName} adicionado`))
        .catch((err) => handleError(`Erro ao adicionar "${cleanName}"`, err));

      setHighlightedId(newItem.id);
      setTimeout(() => setHighlightedId(null), 1200);

      return {
        kind: "added",
        item: newItem,
        categoryId,
        autoDetected: Boolean(guessed),
        fromUserPref: Boolean(userPref),
      };
    },
    [items, customCategories, syncMode, persistItems, ready],
  );

  // ── Remover item ────
  const removeItem = useCallback(
    async (id: string) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (!item) return;
      const itemName = item.name;

      if (syncMode === "local") {
        applyLocalItems(items.filter((it) => it.id !== id));
        handleSuccess(`${itemName} removido`);
        return;
      }

      try {
        await deleteDoc(itemDoc(sharedListId!, id));
        handleSuccess(`${itemName} removido`);
      } catch (err) {
        if (err instanceof Error && err.message.includes("not found")) {
          handleSuccess(`${itemName} removido`);
          return;
        }
        handleError("Erro ao remover item", err);
      }
    },
    [items, sharedListId, syncMode, persistItems, ready],
  );

  // ── Atualizar quantidade ────
  const updateQty = useCallback(
    (id: string, delta: number) => {
      if (!ready) return;

      if (syncMode === "local") {
        applyLocalItems(
          items.map((it) =>
            it.id === id ? { ...it, qty: Math.max(1, it.qty + delta) } : it
          )
        );
        handleSuccess("Quantidade atualizada");
        return;
      }

      updateDoc(itemDoc(sharedListId!, id), {
        qty: increment(delta),
        updatedAt: serverTimestamp(),
      })
        .then(() => handleSuccess("Quantidade atualizada"))
        .catch((err) => {
          if (err instanceof Error && err.message.includes("not found")) return;
          handleError("Erro ao atualizar quantidade", err);
        });
    },
    [items, sharedListId, syncMode, persistItems, ready],
  );

  // ── Atualizar preço ────
  const updatePrice = useCallback(
    (id: string, price: number | undefined) => {
      if (!ready) return;
      const safe = sanitizePrice(price);

      if (syncMode === "local") {
        applyLocalItems(items.map((it) => (it.id === id ? { ...it, price } : it)));
        if (safe !== null) handleSuccess("Preço atualizado");
        return;
      }

      updateDoc(itemDoc(sharedListId!, id), { price: safe, updatedAt: serverTimestamp() })
        .then(() => { if (safe !== null) handleSuccess("Preço atualizado"); })
        .catch((err) => {
          if (err instanceof Error && err.message.includes("not found")) return;
          handleError("Erro ao atualizar preço", err);
        });
    },
    [items, sharedListId, syncMode, persistItems, ready],
  );

  // ── Marcar como comprado ────
  const toggleBought = useCallback(
    (id: string) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (!item || item.status === ITEM_STATUS.SKIP) return;
      const newStatus = item.status === ITEM_STATUS.BOUGHT ? ITEM_STATUS.PENDING : ITEM_STATUS.BOUGHT;

      if (syncMode === "local") {
        applyLocalItems(items.map((it) => (it.id === id ? { ...it, status: newStatus } : it)));
        handleSuccess("Item atualizado");
        return;
      }

      updateDoc(itemDoc(sharedListId!, id), { status: newStatus, updatedAt: serverTimestamp() })
        .then(() => handleSuccess("Item atualizado"))
        .catch((err) => {
          if (err instanceof Error && err.message.includes("not found")) return;
          handleError("Erro ao marcar como comprado", err);
        });
    },
    [items, sharedListId, syncMode, persistItems, ready],
  );

  // ── Marcar como pulado ────
  const toggleSkip = useCallback(
    (id: string) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (!item) return;
      const newStatus = item.status === ITEM_STATUS.SKIP ? ITEM_STATUS.PENDING : ITEM_STATUS.SKIP;

      if (syncMode === "local") {
        applyLocalItems(items.map((it) => (it.id === id ? { ...it, status: newStatus } : it)));
        handleSuccess("Item atualizado");
        return;
      }

      updateDoc(itemDoc(sharedListId!, id), { status: newStatus, updatedAt: serverTimestamp() })
        .then(() => handleSuccess("Item atualizado"))
        .catch((err) => {
          if (err instanceof Error && err.message.includes("not found")) return;
          handleError("Erro ao pular item", err);
        });
    },
    [items, sharedListId, syncMode, persistItems, ready],
  );

  // ── Resetar todos (voltar ao PENDING) ────
  const resetAll = useCallback(async () => {
    if (!ready) return;

    if (syncMode === "local") {
      applyLocalItems(items.map((it) => ({ ...it, status: ITEM_STATUS.PENDING })));
      handleSuccess("Lista resetada");
      return;
    }

    try {
      const batch = writeBatch(getDb());
      items.forEach((it) => {
        batch.update(itemDoc(sharedListId!, it.id), { status: ITEM_STATUS.PENDING });
      });
      await batch.commit();
      handleSuccess("Lista resetada");
    } catch (err) {
      handleError("Erro ao zerar lista", err);
    }
  }, [items, sharedListId, syncMode, persistItems, ready]);

  // ── Limpar todos (deletar) ────
  const clearAll = useCallback(async () => {
    if (!ready) return;

    if (syncMode === "local") {
      applyLocalItems([]);
      handleSuccess("Lista limpa");
      return;
    }

    try {
      const batch = writeBatch(getDb());
      items.forEach((it) => {
        batch.delete(itemDoc(sharedListId!, it.id));
      });
      await batch.commit();
      handleSuccess("Lista limpa");
    } catch (err) {
      handleError("Erro ao limpar lista", err);
    }
  }, [items, sharedListId, syncMode, persistItems, ready]);

  return {
    highlightedId,
    addItem,
    removeItem,
    updateQty,
    updatePrice,
    toggleBought,
    toggleSkip,
    resetAll,
    clearAll,
  };
}
