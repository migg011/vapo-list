/**
 * useCategoryManagement.ts
 *
 * RESPONSABILIDADE ÚNICA: Operações em categorias
 *
 * Este hook:
 * - Adicionar categoria customizada
 * - Remover categoria customizada
 * - Setar categoria preferida de um item (salvar preferência)
 * - Resetar todas as preferências customizadas
 *
 * Suporta dois modos: "firebase" (Firestore) e "local" (localStorage).
 *
 * Entrada: categories, customCategories, sharedListId
 * Saída: funções para operar em categorias
 */

import { useCallback } from "react";
import {
  doc,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";
import { getDb } from "../../lib/firebase";
import { categoryKey } from "../../utils/data/guessCategory";
import { DEFAULT_CATEGORIES } from "../../constants/categories";
import type { Category, Item } from "../../types";

interface UseCategoryManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  syncMode?: "firebase" | "local";
  persistCustomCategories?: (cats: Record<string, string>) => void;
  persistCategories?: (cats: Category[]) => void;
}

interface UseCategoryManagementResult {
  setItemCategory: (id: string, categoryId: string) => void;
  addCategory: (name: string) => string | null;
  removeCategory: (categoryId: string) => void;
  resetCustomCategories: () => void;
}

const salaDoc = (id: string) => doc(getDb(), "salas", id);
const itemDoc = (listId: string, itemId: string) =>
  doc(getDb(), "salas", listId, "items", itemId);

export function useCategoryManagement(
  items: Item[],
  categories: Category[],
  customCategories: Record<string, string>,
  sharedListId: string | null,
  ready: boolean,
  onSetCustomCategories?: (newCustom: Record<string, string>) => void,
  options?: UseCategoryManagementOptions,
): UseCategoryManagementResult {
  const {
    onError,
    onSuccess,
    syncMode = "firebase",
    persistCustomCategories,
    persistCategories,
  } = options || {};

  const handleError = (errorMsg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : errorMsg;
    console.error(message, err);
    onError?.(message);
  };

  const handleSuccess = (message: string) => {
    onSuccess?.(message);
  };

  // ── Setar categoria de um item (com preferência customizada) ────
  const setItemCategory = useCallback(
    (id: string, categoryId: string) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (!item) return;

      const k = categoryKey(item.name);
      const next = { ...customCategories, [k]: categoryId };
      onSetCustomCategories?.(next);

      if (syncMode === "local") {
        persistCustomCategories?.(next);
        return;
      }

      setDoc(salaDoc(sharedListId!), { customCategories: next }, { merge: true })
        .catch((err) => handleError("Erro ao atualizar categoria customizada", err));

      updateDoc(itemDoc(sharedListId!, id), { categoryId, updatedAt: serverTimestamp() })
        .then(() => handleSuccess("Categoria atualizada"))
        .catch((err) => {
          if (err instanceof Error && err.message.includes("not found")) return;
          handleError("Erro ao atualizar categoria", err);
        });
    },
    [items, customCategories, sharedListId, syncMode, persistCustomCategories, ready],
  );

  // ── Adicionar categoria customizada ────
  const addCategory = useCallback(
    (name: string) => {
      const trimmed = (name ?? "").trim();
      if (!trimmed || !ready) return null;
      const id = trimmed
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "-");
      if (categories.some((c) => c.id === id)) return id;
      const next = [...categories, { id, name: trimmed, color: "#8A867C" }];

      if (syncMode === "local") {
        persistCategories?.(next);
        return id;
      }

      setDoc(salaDoc(sharedListId!), { categories: next }, { merge: true })
        .catch((err) => handleError("Erro ao criar categoria", err));
      return id;
    },
    [categories, sharedListId, syncMode, persistCategories, ready],
  );

  // ── Remover categoria customizada ────
  const removeCategory = useCallback(
    (categoryId: string) => {
      if (!ready) return;
      const isDefault = DEFAULT_CATEGORIES.some((c) => c.id === categoryId);
      if (isDefault) return;
      const next = categories.filter((c) => c.id !== categoryId);

      if (syncMode === "local") {
        persistCategories?.(next);
        return;
      }

      setDoc(salaDoc(sharedListId!), { categories: next }, { merge: true })
        .catch((err) => handleError("Erro ao remover categoria", err));
    },
    [categories, sharedListId, syncMode, persistCategories, ready],
  );

  // ── Resetar preferências customizadas ────
  const resetCustomCategories = useCallback(() => {
    if (!ready) return;
    onSetCustomCategories?.({});

    if (syncMode === "local") {
      persistCustomCategories?.({});
      return;
    }

    setDoc(salaDoc(sharedListId!), { customCategories: {} }, { merge: true })
      .catch((err) => handleError("Erro ao resetar categorias", err));
  }, [sharedListId, syncMode, persistCustomCategories, ready]);

  return {
    setItemCategory,
    addCategory,
    removeCategory,
    resetCustomCategories,
  };
}
