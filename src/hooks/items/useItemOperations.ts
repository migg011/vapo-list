import { useCallback, useRef, useState } from "react";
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
import { normalizeProductName } from "@/services/semantic/normalizer";
import { saveProductMapping } from "@/services/semantic/productMappings";
import { reconcile, snapshotFromItem, reconcileCausalPatch } from "@/services/financial/reconciliator";
import { createCausalPatch } from "@/services/financial/causalPatch";
import type { Item, AddItemResult, WritePayload } from "@/types";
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
  updateName: (id: string, newName: string) => void;
  toggleBought: (id: string) => void;
  toggleSkip: (id: string) => void;
  resetAll: () => Promise<void>;
  clearAll: () => Promise<void>;
  markAllBought: () => Promise<void>;
}

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

import { normalizeForDedup, normalizeForDedupSorted } from "@/lib/textUtils";

const itemDoc = (listId: string, itemId: string) => {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, "salas", listId, "items", itemId);
};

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
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const successToast = useCallback((message: string) => onSuccess?.(message), [onSuccess]);
  const errorToast = useCallback((msg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : String(err ?? msg);
    console.error(message, err);
    onError?.(message);
  }, [onError]);

  const isNotFound = (err: unknown) => err instanceof Error && err.message.includes("not found");

  const addItem = useCallback(
    async (name: string, fallbackCategoryId: string, suggestedQty?: number): Promise<AddItemResult> => {
      const validation = validateItemName(name);
      if (!validation.valid) return { kind: "error", error: validation.error ?? "Nome inválido" };
      if (!ready) return { kind: "error", error: "Lista não disponível" };

      const cleanName = validation.value ?? name;
      const titleCase = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
      const normalized = await normalizeProductName(cleanName);
      const displayName = normalized.canonicalName
        ? normalized.canonicalName.split(" ").map(titleCase).join(" ")
        : cleanName;

      const userPref = customCategories[categoryKey(displayName) ?? ''];
      const guessed = userPref ?? categorize(displayName, categorizationPreferences).categoryId;
      const rawCategoryId = guessed !== "outros" ? guessed : (fallbackCategoryId ?? "outros");
      const categoryId = rawCategoryId.toLowerCase();

      const canonicalName = normalized.canonicalName || displayName;
      const canonicalKey = normalizeForDedupSorted(canonicalName);

      // --- DEBUG DE DEDUPLICAÇÃO ---
      if (import.meta.env.DEV) {
        console.log("=== INICIANDO DEBUG DE DEDUPLICAÇÃO ===");
        console.log("Input bruto:", cleanName);
        console.log("CanonicalName calculado:", canonicalName);
        console.log("Categoria calculada:", categoryId);
        itemsRef.current.forEach((item) => {
          const itemCanonical = item.canonicalName || item.name;
          const normalizedNew = normalizeForDedup(canonicalName);
          const normalizedExisting = normalizeForDedup(itemCanonical);
          console.log(`Verificando item: ${item.name}`);
          console.log(`  -> Cat ID (Novo/Existente): ${categoryId} === ${item.categoryId}`);
          console.log(`  -> Norm ID (Novo/Existente): ${normalizedNew} === ${normalizedExisting}`);
          if (normalizedNew === normalizedExisting && categoryId === item.categoryId) {
            console.log("  -> [MATCH ENCONTRADO]");
          } else {
            console.log("  -> [SEM MATCH]");
          }
        });
      }

      const existing = itemsRef.current.find((it) => {
        const itCanonical = it.canonicalName || it.name;
        const itKey = normalizeForDedupSorted(itCanonical);
        return itKey === canonicalKey && it.categoryId.toLowerCase() === categoryId;
      });

      if (existing) {
        const targetQty = suggestedQty && suggestedQty > 0 ? suggestedQty : 1;
        const mergeQty = Math.max(1, targetQty - (existing.qty || 0));
        const causal = createCausalPatch(existing, 'merge_add', { qty: existing.qty + mergeQty });
        const reconciled = reconcileCausalPatch(existing, causal);
        if ('discarded' in reconciled) {
          return { kind: 'error', error: 'Mutação stale — estado avançou' };
        }
        const mergeResult = await writeThrough(
          `salas/${sharedListId}/items/${existing.id}`,
          'updateDoc',
          reconciled.writePayload,
          () => {
            const payload: WritePayload = {
              ...reconciled.writePayload,
              qty: increment(mergeQty) as unknown as number,
            };
            delete payload.authorityVersion;
            delete payload.originId;
            payload.authorityVersion = causal.authorityVersion;
            payload.originId = causal.originId;
            return updateDoc(itemDoc(sharedListId!, existing.id), payload as Record<string, import('firebase/firestore').FieldValue>);
          },
          { priority: 'critical', deduplicationKey: `merge:${existing.id}`, shouldQueueOnError: (err) => !String(err).includes('not found') },
        );
        if (mergeResult.kind === 'error') {
          if (mergeResult.error.includes('not found')) return { kind: 'error', error: 'Falha ao persistir alteração' };
          errorToast(`Erro ao atualizar "${displayName}"`, new Error(mergeResult.error));
          return { kind: 'error', error: 'Falha ao persistir alteração' };
        }
        touchRoom(sharedListId!);
        setHighlightedId(existing.id);
        setTimeout(() => setHighlightedId(null), 1200);
        successToast(`+1 ${displayName}`);
        return {
          kind: "merged",
          item: { ...existing, qty: reconciled.writePayload.qty ?? (existing.qty + mergeQty), price: reconciled.writePayload.price ?? existing.price, totalPrice: reconciled.writePayload.totalPrice ?? undefined, status: ITEM_STATUS.PENDING },
          categoryId: existing.categoryId,
        };
      }

      const itemId = uid();

      const finalQty = suggestedQty && suggestedQty > 0 ? suggestedQty : 1;
      const payload = createItemPayload(itemId, displayName, categoryId ?? "outros", finalQty, ITEM_STATUS.PENDING, undefined);

      if (!payload) {
        errorToast("Falha ao normalizar item");
        return { kind: "error", error: "Falha ao normalizar dados" };
      }

      try {
        const addResult = await writeThrough(
          `salas/${sharedListId}/items/${itemId}`,
          'setDoc',
          payload!,
          () => setDoc(itemDoc(sharedListId!, itemId), payload!),
          { priority: 'critical', deduplicationKey: `item:${itemId}` },
        );
        if (addResult.kind === 'error') {
          if (!String(addResult.error).includes('not found')) errorToast(`Erro ao adicionar "${displayName}"`, new Error(addResult.error));
          return { kind: "error", error: "Falha ao persistir item" };
        }
        touchRoom(sharedListId!);
        setHighlightedId(itemId);
        setTimeout(() => setHighlightedId(null), 1200);
      successToast(`${displayName} adicionado`);
      return {
        kind: "added",
        item: { id: itemId, name: displayName, categoryId: categoryId ?? "outros", qty: finalQty, status: ITEM_STATUS.PENDING, createdAt: Date.now(), price: undefined, totalPrice: undefined },
        categoryId: categoryId ?? "outros",
        autoDetected: Boolean(guessed),
        fromUserPref: Boolean(userPref),
      };
      } catch (err) {
        if (!isNotFound(err)) errorToast(`Erro ao adicionar "${displayName}"`, err);
        return { kind: "error", error: "Falha ao persistir item" };
      }
    },
    [customCategories, categorizationPreferences, sharedListId, ready, errorToast, successToast],
  );

  const removeItem = useCallback(async (id: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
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
  }, [sharedListId, ready, errorToast, successToast]);

  const updateQty = useCallback((id: string, delta: number) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item) return;
    const causal = createCausalPatch(item, 'qty_change', { qty: item.qty + delta });
    const reconciled = reconcileCausalPatch(item, causal);
    if ('discarded' in reconciled) return;
    writeThrough(
      `salas/${sharedListId}/items/${id}`,
      'updateDoc',
      reconciled.writePayload,
      () => updateDoc(itemDoc(sharedListId!, id), {
        qty: increment(delta),
        totalPrice: reconciled.writePayload.totalPrice as number | null,
        authorityVersion: causal.authorityVersion,
        originId: causal.originId,
        updatedAt: serverTimestamp(),
      }),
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

  const updateName = useCallback((id: string, newName: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item || !newName.trim() || newName.trim() === item.name) return;
    const oldName = item.name;
    writeThrough(
      `salas/${sharedListId}/items/${id}`,
      'updateDoc',
      { name: newName.trim(), updatedAt: markTimestamp() },
      () => updateDoc(itemDoc(sharedListId!, id), { name: newName.trim(), updatedAt: serverTimestamp() }),
      { priority: 'high', deduplicationKey: `rename:${id}` },
    ).then(async (result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        errorToast("Erro ao renomear item", new Error(result.error));
        return;
      }
      try {
        await saveProductMapping(oldName, newName.trim());
        successToast(`Sistema aprendeu o novo nome: ${newName.trim()}`);
      } catch {
        successToast("Nome atualizado");
      }
      touchRoom(sharedListId!);
    });
  }, [sharedListId, ready, errorToast, successToast]);

  const updatePrice = useCallback((id: string, price: number | undefined) => {
    if (!ready) return;
    const safe = sanitizePrice(price);
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item) return;
    const causal = createCausalPatch(item, 'price_change', { price: safe });
    const reconciled = reconcileCausalPatch(item, causal);
    if ('discarded' in reconciled) return;
    writeThrough(
      `salas/${sharedListId}/items/${id}`,
      'updateDoc',
      reconciled.writePayload,
      () => updateDoc(itemDoc(sharedListId!, id), {
        price: reconciled.writePayload.price as number | null,
        totalPrice: reconciled.writePayload.totalPrice as number | null,
        authorityVersion: causal.authorityVersion,
        originId: causal.originId,
        updatedAt: serverTimestamp(),
      }),
      { priority: 'high', deduplicationKey: `price:${id}` },
    ).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        errorToast("Erro ao atualizar preço", new Error(result.error));
        return;
      }
      if (reconciled.writePayload.price !== null) { successToast("Preço atualizado"); touchRoom(sharedListId!); }
    });
  }, [sharedListId, ready, errorToast, successToast]);

  const toggleBought = useCallback((id: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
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
  }, [sharedListId, ready, errorToast, successToast]);

  const toggleSkip = useCallback((id: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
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
        errorToast("Erro ao pausar item", new Error(result.error));
        return;
      }
      successToast("Item atualizado"); touchRoom(sharedListId!);
    });
  }, [sharedListId, ready, errorToast, successToast]);

const resetAll = useCallback(async () => {
    if (!ready) return;
    const batchOps = itemsRef.current.map((it) => ({
      type: 'update' as const,
      path: `salas/${sharedListId}/items/${it.id}`,
      data: { status: ITEM_STATUS.PENDING },
    }));
    const result = await writeThrough(
      `salas/${sharedListId}/items`,
      'writeBatch',
      batchOps,
      () => {
        const dbOps = items.map((it) => ({ type: 'update' as const, ref: itemDoc(sharedListId!, it.id), data: { status: ITEM_STATUS.PENDING } }));
        if (!db) throw new Error('Firestore not initialized');
        return executeChunkedBatch(db, dbOps);
      },
      { priority: 'medium' },
    );
    if (result.kind === 'error') {
      errorToast("Erro ao zerar lista", new Error(result.error));
      return;
    }
    successToast("Lista resetada");
    touchRoom(sharedListId!);
  }, [sharedListId, ready, errorToast, successToast, items]);

  const clearAll = useCallback(async () => {
    if (!ready) return;
    const batchOps = itemsRef.current.map((it) => ({
      type: 'delete' as const,
      path: `salas/${sharedListId}/items/${it.id}`,
    }));
    const result = await writeThrough(
      `salas/${sharedListId}/items`,
      'writeBatch',
      batchOps,
      () => {
        const dbOps = items.map((it) => ({ type: 'delete' as const, ref: itemDoc(sharedListId!, it.id) }));
        if (!db) throw new Error('Firestore not initialized');
        return executeChunkedBatch(db, dbOps);
      },
      { priority: 'medium' },
    );
    if (result.kind === 'error') {
      errorToast("Erro ao limpar lista", new Error(result.error));
      return;
    }
    successToast("Lista limpa");
    touchRoom(sharedListId!);
  }, [sharedListId, ready, errorToast, successToast, items]);

  const markAllBought = useCallback(async () => {
    if (!ready) return;
    const pendingItems = itemsRef.current.filter((it) => it.status === ITEM_STATUS.PENDING);
    if (pendingItems.length === 0) return;
    const batchOps = pendingItems.map((it) => ({
      type: 'update' as const,
      path: `salas/${sharedListId}/items/${it.id}`,
      data: { status: ITEM_STATUS.BOUGHT, updatedAt: markTimestamp() },
    }));
    const result = await writeThrough(
      `salas/${sharedListId}/items`,
      'writeBatch',
      batchOps,
      () => {
        const dbOps = pendingItems.map((it) => ({ type: 'update' as const, ref: itemDoc(sharedListId!, it.id), data: { status: ITEM_STATUS.BOUGHT, updatedAt: serverTimestamp() } }));
        if (!db) throw new Error('Firestore not initialized');
        return executeChunkedBatch(db, dbOps);
      },
      { priority: 'medium' },
    );
    if (result.kind === 'error') {
      errorToast("Erro ao marcar todos como comprados", new Error(result.error));
      return;
    }
    successToast(`${pendingItems.length} ${pendingItems.length === 1 ? 'item marcado' : 'itens marcados'} como comprados`);
    touchRoom(sharedListId!);
  }, [sharedListId, ready, errorToast, successToast]);

  return { highlightedId, addItem, removeItem, updateQty, updatePrice, updateName, toggleBought, toggleSkip, resetAll, clearAll, markAllBought };
}