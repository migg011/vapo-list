import { useCallback, useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  getDoc,
  serverTimestamp,
  runTransaction,
  increment,
} from "firebase/firestore";
import {
  getDb,
  isFirebaseConfigured,
  waitForFirebaseReady,
  isFirebaseReady,
} from "../lib/firebase";
import { storage } from "../utils/storage";
import { guessCategory, categoryKey } from "../utils/guessCategory";
import { validateItemName, validateQuantity, sanitizePrice } from "../utils/validateItemName";
import {
  getCurrentMonthKey,
  formatMonth,
  isFutureMonth,
} from "../utils/dateUtils";
import { DEFAULT_CATEGORIES, ITEM_STATUS } from "../constants/categories";
import type {
  Item,
  Category,
  BaseItem,
  AddItemResult,
  CategoryReport,
  HistoryRecord,
  YearSummary,
} from "../types";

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

const generateListId = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let part1 = "";
  let part2 = "";
  for (let i = 0; i < 4; i++) {
    part1 += alphabet[Math.floor(Math.random() * alphabet.length)];
    part2 += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${part1}-${part2}`;
};

/**
 * Factory functions para caminhos do Firestore.
 * IMPORTANTE: Estas funções devem ser chamadas APENAS dentro de useEffect/callbacks
 * que já verificaram firebaseReady ou após initializeFirebaseApp().
 */
const salaDoc = (id: string) => doc(getDb(), "salas", id);
const itemsCol = (id: string) => collection(getDb(), "salas", id, "items");
const itemDoc = (id: string, itemId: string) =>
  doc(getDb(), "salas", id, "items", itemId);
const historicoCol = (id: string) =>
  collection(getDb(), "salas", id, "historico");
const historicoDoc = (id: string, hid: string) =>
  doc(getDb(), "salas", id, "historico", hid);
const baseCol = (id: string) => collection(getDb(), "salas", id, "listaBase");
const baseDoc = (id: string, bid: string) =>
  doc(getDb(), "salas", id, "listaBase", bid);

/**
 * CORREÇÃO P1: Migração com atomicidade garantida.
 * Flag de sucesso é criado APÓS writeBatch.commit().
 * Cleanup só ocorre se batch foi bem-sucedido.
 */
async function migrateLocalDataToList(listId: string) {
  const items = storage.get<Item[]>("ITEMS", []);
  const baseList = storage.get<BaseItem[]>("BASE_LIST", []);
  const categories = storage.get<Category[]>("CATEGORIES", []);
  const customCategories = storage.get<Record<string, string>>(
    "CUSTOM_CATEGORIES",
    {},
  );
  const history = storage.get<HistoryRecord[]>("HISTORY", []);

  const batch = writeBatch(getDb());
  const listRef = doc(getDb(), "salas", listId);

  // Stage 1: Prepare batch operations
  batch.set(listRef, {
    createdAt: serverTimestamp(),
    customCategories,
    categories: categories.length > 0 ? categories : undefined,
  });

  items.forEach((it) => {
    const ref = doc(collection(getDb(), "salas", listId, "items"), it.id);
    batch.set(ref, {
      name: it.name,
      qty: it.qty,
      categoryId: it.categoryId,
      status: it.status,
      price: it.price ?? null, // T1: Standardize to null
      createdAt: it.createdAt ?? Date.now(),
    });
  });

  baseList.forEach((b, i) => {
    const ref = doc(collection(getDb(), "salas", listId, "listaBase"), `${i}`);
    batch.set(ref, b);
  });

  history.forEach((h) => {
    const ref = doc(collection(getDb(), "salas", listId, "historico"), h.id);
    batch.set(ref, h);
  });

  // Stage 2: Commit atomically
  await batch.commit();

  // Stage 3: Mark migration as complete (atomic flag)
  storage.set(`MIGRATION_COMPLETE_${listId}`, true);

  // Stage 4: Only cleanup if flag was set successfully
  storage.remove("ITEMS");
  storage.remove("BASE_LIST");
  storage.remove("CATEGORIES");
  storage.remove("CUSTOM_CATEGORIES");
  storage.remove("HISTORY");
}

interface UseShoppingListOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

export function useShoppingList(options?: UseShoppingListOptions) {
  const { onError, onSuccess } = options || {};

  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>(
    DEFAULT_CATEGORIES as Category[],
  );
  const [customCategories, setCustomCategories] = useState<
    Record<string, string>
  >({});
  const [baseList, setBaseList] = useState<BaseItem[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [monthChanged, setMonthChanged] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationData, setMigrationData] = useState<{
    items: Item[];
    baseList: BaseItem[];
    hasData: boolean;
  } | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [baseListLoaded, setBaseListLoaded] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  // Helper para tratamento de erros
  const handleError = (errorMsg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : errorMsg;
    console.error(message, err);
    onError?.(message);
  };

  const handleSuccess = (message: string) => {
    onSuccess?.(message);
  };

  // CORREÇÃO E1: Computed flag sem 'ready' na dependency (evita re-subscribe)
  const ready = Boolean(sharedListId) && firebaseReady;

  // Inicialização: aguardar Firebase pronto + buscar sharedListId
  useEffect(() => {
    let isMounted = true;

    const initializeListId = async () => {
      // Step 1: Verificar se Firebase está configurado
      if (!isFirebaseConfigured) {
        console.warn("⚠️ Firebase não está configurado");
        if (isMounted) {
          setFirebaseReady(false);
          setIsInitializing(false);
        }
        return;
      }

      // Step 2: Aguardar Firebase estar realmente pronto (dbInstance inicializado)
      // Timeout de 10 segundos para evitar hang
      const db = await waitForFirebaseReady(10000);
      if (!db) {
        console.error("❌ Firestore não conseguiu inicializar após timeout");
        if (isMounted) {
          setFirebaseReady(false);
          setIsInitializing(false);
        }
        return;
      }

      // Step 3: Firebase está pronto, agora buscar sharedListId do localStorage
      if (!isMounted) return;

      setFirebaseReady(true);
      const listId = localStorage.getItem("sharedListId");
      setSharedListId(listId);

      // Step 4: Se já existe listId, verificar se há dados locais para migrar
      if (listId) {
        const localItems = storage.get<Item[]>("ITEMS", []);
        const localBaseList = storage.get<BaseItem[]>("BASE_LIST", []);
        const migrationCompleted = storage.get<boolean>(
          `MIGRATION_COMPLETE_${listId}`,
          false,
        );

        // Only show migration prompt if not already completed
        const hasLocalData =
          (localItems.length > 0 || localBaseList.length > 0) &&
          !migrationCompleted;

        if (hasLocalData && isMounted) {
          setMigrationData({
            items: localItems,
            baseList: localBaseList,
            hasData: true,
          });
        }
      }

      if (isMounted) {
        setIsInitializing(false);
      }
    };

    initializeListId().catch((err) => {
      console.error("Erro na inicialização:", err);
      if (isMounted) {
        setFirebaseReady(false);
        setIsInitializing(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  // Migrar dados locais para a nuvem
  const migrateLocalData = useCallback(async () => {
    if (!sharedListId || !firebaseReady || !migrationData) return;

    setIsMigrating(true);
    try {
      await migrateLocalDataToList(sharedListId);
      setMigrationData(null);
    } catch (error) {
      console.error("Erro na migração:", error);
      throw error;
    } finally {
      setIsMigrating(false);
    }
  }, [sharedListId, firebaseReady, migrationData]);

  const skipMigration = useCallback(() => {
    if (!sharedListId) return;
    // Mark as completed to prevent re-prompting
    storage.set(`MIGRATION_COMPLETE_${sharedListId}`, true);
    setMigrationData(null);
  }, [sharedListId]);

  /**
   * CORREÇÃO E2: Race condition fixed.
   * createRoom espera writeBatch completar ANTES de ativar listeners.
   */
  const createRoom = useCallback(async (): Promise<string> => {
    if (!firebaseReady) {
      throw new Error("Firebase não configurado");
    }

    const listId = generateListId();

    // Verificar se há dados locais para migrar
    const localItems = storage.get<Item[]>("ITEMS", []);
    const localBaseList = storage.get<BaseItem[]>("BASE_LIST", []);
    const hasLocalData = localItems.length > 0 || localBaseList.length > 0;

    if (hasLocalData) {
      setIsMigrating(true);
      try {
        // CORREÇÃO E2: Aguarda conclusão ANTES de ativar listeners
        await migrateLocalDataToList(listId);
      } catch (error) {
        console.error("Erro na migração:", error);
        setIsMigrating(false);
        throw error;
      } finally {
        setIsMigrating(false);
      }
    } else {
      // Create empty room
      await setDoc(salaDoc(listId), {
        createdAt: serverTimestamp(),
        customCategories: {},
      });
    }

    // CORREÇÃO E2: Only set sharedListId AFTER migration/room creation succeeds
    localStorage.setItem("sharedListId", listId);
    setSharedListId(listId);
    setMigrationData(null);
    return listId;
  }, [firebaseReady]);

  /**
   * Entrar em sala existente.
   * CORREÇÃO E2: Verifica existência ANTES de ativar listeners.
   */
  const joinRoom = useCallback(
    async (listId: string): Promise<string> => {
      if (!firebaseReady) {
        throw new Error("Firebase não configurado");
      }

      const trimmed = listId.trim().toUpperCase();
      if (!trimmed) {
        throw new Error("Código inválido");
      }

      // Verificar se a sala existe ANTES de mudar estado
      const snap = await getDoc(salaDoc(trimmed));
      if (!snap.exists()) {
        throw new Error("Lista não encontrada");
      }

      // Only update state AFTER verification succeeds
      localStorage.setItem("sharedListId", trimmed);
      setSharedListId(trimmed);
      setMigrationData(null);
      return trimmed;
    },
    [firebaseReady],
  );

  const leaveRoom = useCallback(() => {
    localStorage.removeItem("sharedListId");
    setSharedListId(null);
    setMigrationData(null);
  }, []);

  /**
   * CORREÇÃO E1: Listener cleanup optimizations.
   * Remove 'ready' from dependencies — só depende de sharedListId.
   * Unsub é garantido quando sharedListId muda ou component desmonta.
   */
  useEffect(() => {
    if (!sharedListId || !firebaseReady) return;

    const unsub = onSnapshot(itemsCol(sharedListId), (snap) => {
      const remote: Item[] = snap.docs.map((d) => {
        const data = d.data() as Partial<Item> & { price?: number | null };
        return {
          id: d.id,
          name: data.name ?? "",
          categoryId: data.categoryId ?? "outros",
          qty: data.qty ?? 1,
          status: (data.status as Item["status"]) ?? ITEM_STATUS.PENDING,
          createdAt: data.createdAt ?? Date.now(),
          price: data.price === null ? undefined : data.price, // T1: Normalize
        };
      });
      remote.sort((a, b) => a.createdAt - b.createdAt);
      setItems(remote);
      setItemsLoaded(true);
    });

    return () => unsub();
  }, [sharedListId, firebaseReady]); // Only listen for listId changes

  useEffect(() => {
    if (!sharedListId || !firebaseReady) return;

    const unsub = onSnapshot(salaDoc(sharedListId), (snap) => {
      const data = snap.data();
      if (!data) return;
      if (Array.isArray(data.categories) && data.categories.length > 0) {
        setCategories(data.categories as Category[]);
      }
      if (data.customCategories && typeof data.customCategories === "object") {
        setCustomCategories(data.customCategories as Record<string, string>);
      }
    });

    return () => unsub();
  }, [sharedListId, firebaseReady]); // Only listen for listId changes

  useEffect(() => {
    if (!sharedListId || !firebaseReady) return;

    const unsub = onSnapshot(baseCol(sharedListId), (snap) => {
      const remote: BaseItem[] = snap.docs.map((d) => d.data() as BaseItem);
      setBaseList(remote);
      setBaseListLoaded(true);
    });

    return () => unsub();
  }, [sharedListId, firebaseReady]); // Only listen for listId changes

  useEffect(() => {
    if (!sharedListId || !firebaseReady) return;

    const unsub = onSnapshot(historicoCol(sharedListId), (snap) => {
      const remote: HistoryRecord[] = snap.docs.map(
        (d) => d.data() as HistoryRecord,
      );
      setHistory(remote);
      setHistoryLoaded(true);
    });

    return () => unsub();
  }, [sharedListId, firebaseReady]); // Only listen for listId changes

  // Determine when all data is loaded to stop loading spinner
  useEffect(() => {
    if (
      ready &&
      itemsLoaded &&
      categoriesLoaded &&
      baseListLoaded &&
      historyLoaded
    ) {
      setIsLoading(false);
    }
  }, [ready, itemsLoaded, categoriesLoaded, baseListLoaded, historyLoaded]);

  // Reset loading state when sharedListId changes
  useEffect(() => {
    setIsLoading(true);
    setItemsLoaded(false);
    setCategoriesLoaded(false);
    setBaseListLoaded(false);
    setHistoryLoaded(false);
  }, [sharedListId]);

  // Virada de mês — controle local (por dispositivo)
  useEffect(() => {
    const current = getCurrentMonthKey();
    const saved = storage.get<string | null>("MONTH", null);
    if (!saved) {
      storage.set("MONTH", current);
      return;
    }
    if (saved !== current) setMonthChanged(true);
  }, []);

  const acknowledgeMonthChange = useCallback(
    (shouldClearBought: boolean) => {
      if (shouldClearBought && ready) {
        const batch = writeBatch(getDb());
        items.forEach((it) => {
          batch.update(itemDoc(sharedListId!, it.id), {
            status: ITEM_STATUS.PENDING,
          });
        });
        batch.commit().catch((err) => {
          handleError("Erro ao resetar status do mês", err);
        });
      }
      storage.set("MONTH", getCurrentMonthKey());
      setMonthChanged(false);
    },
    [items, sharedListId, ready],
  );

  // ── CRUD ────────────────────────────────────────────
  const addItem = useCallback(
    (name: string, fallbackCategoryId: string): AddItemResult => {
      const validation = validateItemName(name);
      if (!validation.valid) return { kind: "error", error: validation.error };
      if (!ready) return { kind: "error", error: "Lista não conectada" };

      const cleanName = validation.value;
      const key = normalizeName(cleanName);

      const existing = items.find((it) => normalizeName(it.name) === key);
      if (existing) {
        const updated: Item = {
          ...existing,
          qty: existing.qty + 1,
          status: ITEM_STATUS.PENDING,
        };
        updateDoc(itemDoc(sharedListId!, existing.id), {
          qty: updated.qty,
          status: updated.status,
        }).then(() => {
          handleSuccess(`+1 ${cleanName}`);
        }).catch((err) => {
          handleError(`Erro ao atualizar "${cleanName}"`, err);
        });
        setHighlightedId(existing.id);
        setTimeout(() => setHighlightedId(null), 1200);
        return {
          kind: "merged",
          item: updated,
          categoryId: existing.categoryId,
        };
      }

      const userPref = customCategories[categoryKey(cleanName)];
      const guessed = userPref ?? guessCategory(cleanName);
      const categoryId = guessed ?? fallbackCategoryId ?? "outros";

      const newItem: Item = {
        id: uid(),
        name: cleanName,
        categoryId,
        qty: 1,
        status: ITEM_STATUS.PENDING,
        createdAt: Date.now(),
        price: undefined,
      };

      setDoc(itemDoc(sharedListId!, newItem.id), {
        name: newItem.name,
        categoryId: newItem.categoryId,
        qty: newItem.qty,
        status: newItem.status,
        createdAt: newItem.createdAt,
        price: null,
      }).then(() => {
        handleSuccess(`${cleanName} adicionado`);
      }).catch((err) => {
        handleError(`Erro ao adicionar "${cleanName}"`, err);
      });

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
    [items, customCategories, sharedListId, ready],
  );

  const setItemCategory = useCallback(
    (id: string, categoryId: string) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (item) {
        const k = categoryKey(item.name);
        const next = { ...customCategories, [k]: categoryId };
        setCustomCategories(next);
        setDoc(
          salaDoc(sharedListId!),
          { customCategories: next },
          { merge: true },
        ).catch((err) => {
          handleError("Erro ao atualizar categoria customizada", err);
        });
      }
      runTransaction(getDb(), async (transaction) => {
        const itemRef = itemDoc(sharedListId!, id);
        const itemSnap = await transaction.get(itemRef);
        if (!itemSnap.exists()) return;
        transaction.update(itemRef, { categoryId, updatedAt: serverTimestamp() });
      }).then(() => {
        handleSuccess("Categoria atualizada");
      }).catch((err) => {
        if (err instanceof Error && err.message.includes("not found")) {
          return;
        }
        handleError("Erro ao atualizar categoria", err);
      });
    },
    [items, customCategories, sharedListId, ready],
  );

  const removeItem = useCallback(
    async (id: string) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (!item) return;
      const itemName = item.name;
      try {
        await runTransaction(getDb(), async (transaction) => {
          const itemRef = itemDoc(sharedListId!, id);
          const itemSnap = await transaction.get(itemRef);
          if (!itemSnap.exists()) return;
          transaction.delete(itemRef);
        });
        handleSuccess(`${itemName} removido`);
      } catch (err) {
        if (err instanceof Error && err.message.includes("not found")) {
          handleSuccess(`${itemName} removido`);
          return;
        }
        handleError("Erro ao remover item", err);
      }
    },
    [items, sharedListId, ready],
  );

  const updateQty = useCallback(
    (id: string, delta: number) => {
      if (!ready) return;
      runTransaction(getDb(), async (transaction) => {
        const itemRef = itemDoc(sharedListId!, id);
        const itemSnap = await transaction.get(itemRef);
        if (!itemSnap.exists()) return;
        const currentData = itemSnap.data() as { qty: number } | undefined;
        if (!currentData) return;
        const newQty = Math.max(1, currentData.qty + delta);
        transaction.update(itemRef, { qty: newQty, updatedAt: serverTimestamp() });
      }).then(() => {
        handleSuccess("Quantidade atualizada");
      }).catch((err) => {
        if (err instanceof Error && err.message.includes("not found")) {
          return;
        }
        handleError("Erro ao atualizar quantidade", err);
      });
    },
    [sharedListId, ready],
  );

  // T1: Unify price to number | null (no undefined in Firestore)
  const updatePrice = useCallback(
    (id: string, price: number | undefined) => {
      if (!ready) return;
      const safe = sanitizePrice(price);
      runTransaction(getDb(), async (transaction) => {
        const itemRef = itemDoc(sharedListId!, id);
        const itemSnap = await transaction.get(itemRef);
        if (!itemSnap.exists()) return;
        transaction.update(itemRef, { price: safe, updatedAt: serverTimestamp() });
      }).then(() => {
        if (safe !== null) {
          handleSuccess("Preço atualizado");
        }
      }).catch((err) => {
        if (err instanceof Error && err.message.includes("not found")) {
          return;
        }
        handleError("Erro ao atualizar preço", err);
      });
    },
    [sharedListId, ready],
  );

  const toggleBought = useCallback(
    (id: string) => {
      if (!ready) return;
      runTransaction(getDb(), async (transaction) => {
        const itemRef = itemDoc(sharedListId!, id);
        const itemSnap = await transaction.get(itemRef);
        if (!itemSnap.exists()) return;
        const currentData = itemSnap.data() as { status: string } | undefined;
        if (!currentData || currentData.status === ITEM_STATUS.SKIP) return;
        const newStatus =
          currentData.status === ITEM_STATUS.BOUGHT
            ? ITEM_STATUS.PENDING
            : ITEM_STATUS.BOUGHT;
        transaction.update(itemRef, { status: newStatus, updatedAt: serverTimestamp() });
      }).then(() => {
        handleSuccess("Item atualizado");
      }).catch((err) => {
        if (err instanceof Error && err.message.includes("not found")) {
          return;
        }
        handleError("Erro ao marcar como comprado", err);
      });
    },
    [sharedListId, ready],
  );

  const toggleSkip = useCallback(
    (id: string) => {
      if (!ready) return;
      runTransaction(getDb(), async (transaction) => {
        const itemRef = itemDoc(sharedListId!, id);
        const itemSnap = await transaction.get(itemRef);
        if (!itemSnap.exists()) return;
        const currentData = itemSnap.data() as { status: string } | undefined;
        if (!currentData) return;
        const newStatus =
          currentData.status === ITEM_STATUS.SKIP
            ? ITEM_STATUS.PENDING
            : ITEM_STATUS.SKIP;
        transaction.update(itemRef, { status: newStatus, updatedAt: serverTimestamp() });
      }).then(() => {
        handleSuccess("Item atualizado");
      }).catch((err) => {
        if (err instanceof Error && err.message.includes("not found")) {
          return;
        }
        handleError("Erro ao pular item", err);
      });
    },
    [sharedListId, ready],
  );

  const resetAll = useCallback(async () => {
    if (!ready) return;
    try {
      const batch = writeBatch(getDb());
      items.forEach((it) => {
        batch.update(itemDoc(sharedListId!, it.id), {
          status: ITEM_STATUS.PENDING,
        });
      });
      await batch.commit();
      handleSuccess("Lista resetada");
    } catch (err) {
      handleError("Erro ao zerar lista", err);
    }
  }, [items, sharedListId, ready]);

  const clearAll = useCallback(async () => {
    if (!ready) return;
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
  }, [items, sharedListId, ready]);

  const resetCustomCategories = useCallback(() => {
    if (!ready) return;
    setCustomCategories({});
    setDoc(
      salaDoc(sharedListId!),
      { customCategories: {} },
      { merge: true },
    ).catch((err) => {
      handleError("Erro ao resetar categorias", err);
    });
  }, [sharedListId, ready]);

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
      setCategories(next);
      setDoc(
        salaDoc(sharedListId!),
        { categories: next },
        { merge: true },
      ).catch((err) => {
        handleError("Erro ao criar categoria", err);
      });
      return id;
    },
    [categories, sharedListId, ready],
  );

  const removeCategory = useCallback(
    (categoryId: string) => {
      if (!ready) return;
      const isDefault = DEFAULT_CATEGORIES.some((c) => c.id === categoryId);
      if (isDefault) return;
      const next = categories.filter((c) => c.id !== categoryId);
      setCategories(next);
      setDoc(
        salaDoc(sharedListId!),
        { categories: next },
        { merge: true },
      ).catch((err) => {
        handleError("Erro ao remover categoria", err);
      });
    },
    [categories, sharedListId, ready],
  );

  // ── Lista Base ──────────────────────────────────────
  const saveAsBase = useCallback(() => {
    if (!ready) return 0;
    const snapshot: BaseItem[] = items.map((it) => ({
      name: it.name,
      categoryId: it.categoryId,
      qty: it.qty,
    }));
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
  }, [items, baseList, sharedListId, ready]);

  const loadFromBase = useCallback(() => {
    if (!ready || baseList.length === 0) return 0;
    const now = Date.now();
    const batch = writeBatch(getDb());
    items.forEach((it) => {
      batch.delete(itemDoc(sharedListId!, it.id));
    });
    baseList.forEach((b, i) => {
      const id = uid();
      batch.set(itemDoc(sharedListId!, id), {
        name: b.name,
        categoryId: b.categoryId,
        qty: b.qty,
        status: ITEM_STATUS.PENDING,
        createdAt: now + i,
        price: null, // T1: Always null initially
      });
    });
    batch.commit().catch((err) => {
      handleError("Erro ao carregar da base", err);
    });
    return baseList.length;
  }, [baseList, items, sharedListId, ready]);

  const clearBase = useCallback(() => {
    if (!ready) return;
    const batch = writeBatch(getDb());
    baseList.forEach((_, i) => {
      batch.delete(baseDoc(sharedListId!, `${i}`));
    });
    batch.commit().catch((err) => {
      handleError("Erro ao limpar base", err);
    });
  }, [baseList, sharedListId, ready]);

  // ── Derivados ───────────────────────────────────────
  const stats = useMemo(() => {
    const pending = items.filter(
      (i) => i.status === ITEM_STATUS.PENDING,
    ).length;
    const bought = items.filter((i) => i.status === ITEM_STATUS.BOUGHT).length;
    const skip = items.filter((i) => i.status === ITEM_STATUS.SKIP).length;
    const total = pending + bought;

    let spent = 0;
    let projected = 0;
    items.forEach((it) => {
      if (it.status === ITEM_STATUS.SKIP) return;
      // T1: price is now number | undefined
      const price = typeof it.price === "number" ? it.price : 0;
      const subtotal = price * it.qty;
      projected += subtotal;
      if (it.status === ITEM_STATUS.BOUGHT) spent += subtotal;
    });

    return {
      pending,
      bought,
      skip,
      total,
      progress: total ? bought / total : 0,
      spent,
      projected,
    };
  }, [items]);

  const itemsByCategory = useMemo(() => {
    const map = new Map<string, { category: Category; items: Item[] }>(
      categories.map((c) => [c.id, { category: c, items: [] as Item[] }]),
    );
    items.forEach((it) => {
      if (!map.has(it.categoryId)) {
        map.set(it.categoryId, {
          category: {
            id: it.categoryId,
            name: it.categoryId,
            color: "#8A867C",
          },
          items: [],
        });
      }
      map.get(it.categoryId)!.items.push(it);
    });
    return Array.from(map.values()).filter((g) => g.items.length > 0);
  }, [items, categories]);

  const categoryReports = useMemo<CategoryReport[]>(() => {
    const map = new Map<string, CategoryReport>();
    const ensure = (catId: string): CategoryReport => {
      let r = map.get(catId);
      if (!r) {
        const cat = categories.find((c) => c.id === catId);
        r = {
          categoryId: catId,
          categoryName: cat?.name ?? catId,
          color: cat?.color ?? "#8A867C",
          itemCount: 0,
          spent: 0,
          projected: 0,
        };
        map.set(catId, r);
      }
      return r;
    };

    items.forEach((it) => {
      if (it.status === ITEM_STATUS.SKIP) return;
      const r = ensure(it.categoryId);
      r.itemCount += 1;
      const price = typeof it.price === "number" ? it.price : 0;
      const sub = price * it.qty;
      r.projected += sub;
      if (it.status === ITEM_STATUS.BOUGHT) r.spent += sub;
    });

    return Array.from(map.values()).sort((a, b) => b.projected - a.projected);
  }, [items, categories]);

  // ── Histórico ───────────────────────────────────────
  const buildMonthSnapshot = useCallback(
    (monthKey: string): HistoryRecord => {
      const categoryTotals: HistoryRecord["categoryTotals"] = {};
      let totalSpent = 0;
      let totalProjected = 0;

      items.forEach((it) => {
        if (it.status === ITEM_STATUS.SKIP) return;
        const price = typeof it.price === "number" ? it.price : 0;
        const sub = price * it.qty;
        totalProjected += sub;
        if (it.status === ITEM_STATUS.BOUGHT) totalSpent += sub;

        const cat = categories.find((c) => c.id === it.categoryId);
        const bucket =
          categoryTotals[it.categoryId] ??
          (categoryTotals[it.categoryId] = {
            name: cat?.name ?? it.categoryId,
            color: cat?.color ?? "#8A867C",
            spent: 0,
            projected: 0,
          });
        bucket.projected += sub;
        if (it.status === ITEM_STATUS.BOUGHT) bucket.spent += sub;
      });

      let topCategoryId: string | undefined;
      let topCategoryName: string | undefined;
      let topSpent = -1;
      Object.entries(categoryTotals).forEach(([id, b]) => {
        if (b.spent > topSpent) {
          topSpent = b.spent;
          topCategoryId = id;
          topCategoryName = b.name;
        }
      });

      return {
        id: monthKey,
        monthName: formatMonth(monthKey),
        finalizedAt: Date.now(),
        totalSpent,
        totalProjected,
        itemsCount: items.filter((i) => i.status !== ITEM_STATUS.SKIP).length,
        categoryTotals,
        topCategoryId: topSpent > 0 ? topCategoryId : undefined,
        topCategoryName: topSpent > 0 ? topCategoryName : undefined,
      };
    },
    [items, categories],
  );

  const finalizeCurrentMonth = useCallback(
    (
      options: { force?: boolean; monthKey?: string } = {},
    ):
      | { kind: "future" }
      | { kind: "empty" }
      | { kind: "exists"; record: HistoryRecord }
      | { kind: "saved"; record: HistoryRecord }
      | { kind: "overwritten"; record: HistoryRecord } => {
      if (!ready) return { kind: "empty" };
      const monthKey = options.monthKey ?? getCurrentMonthKey();
      if (isFutureMonth(monthKey)) return { kind: "future" };

      const snapshot = buildMonthSnapshot(monthKey);
      if (snapshot.itemsCount === 0) return { kind: "empty" };

      const existing = history.find((h) => h.id === monthKey);
      if (existing && !options.force) {
        return { kind: "exists", record: existing };
      }

      setDoc(historicoDoc(sharedListId!, monthKey), snapshot).catch((err) => {
        handleError("Erro ao finalizar mês", err);
      });

      return existing
        ? { kind: "overwritten", record: snapshot }
        : { kind: "saved", record: snapshot };
    },
    [history, buildMonthSnapshot, sharedListId, ready],
  );

  const removeHistoryRecord = useCallback(
    (id: string) => {
      if (!ready) return;
      deleteDoc(historicoDoc(sharedListId!, id)).catch((err) => {
        handleError("Erro ao remover histórico", err);
      });
    },
    [sharedListId, ready],
  );

  const clearHistory = useCallback(() => {
    if (!ready) return;
    const batch = writeBatch(getDb());
    history.forEach((h) => {
      batch.delete(historicoDoc(sharedListId!, h.id));
    });
    batch.commit().catch((err) => {
      handleError("Erro ao limpar histórico", err);
    });
  }, [history, sharedListId, ready]);

  const sortedHistory = useMemo(
    () => [...history].sort((a, b) => (a.id < b.id ? 1 : -1)),
    [history],
  );

  const getYearSummary = useCallback(
    (year: number = new Date().getFullYear()): YearSummary => {
      const yearPrefix = `${year}-`;
      const ofYear = history.filter((h) => h.id.startsWith(yearPrefix));

      let totalSpent = 0;
      let totalProjected = 0;
      const catAgg = new Map<
        string,
        { categoryId: string; name: string; color: string; spent: number }
      >();
      let peak: YearSummary["peakMonth"];

      ofYear.forEach((h) => {
        totalSpent += h.totalSpent;
        totalProjected += h.totalProjected;
        if (!peak || h.totalSpent > peak.totalSpent) {
          peak = { id: h.id, monthName: h.monthName, totalSpent: h.totalSpent };
        }
        Object.entries(h.categoryTotals).forEach(([catId, b]) => {
          const cur = catAgg.get(catId) ?? {
            categoryId: catId,
            name: b.name,
            color: b.color,
            spent: 0,
          };
          cur.spent += b.spent;
          catAgg.set(catId, cur);
        });
      });

      const topCategories = Array.from(catAgg.values())
        .sort((a, b) => b.spent - a.spent)
        .slice(0, 3);

      return {
        year,
        totalSpent,
        totalProjected,
        monthCount: ofYear.length,
        topCategories,
        peakMonth: peak,
      };
    },
    [history],
  );

  /**
   * Função para gerar link de convite (para uso em JoinRoom).
   * Pode ser usada para compartilhamento em WhatsApp, email, etc.
   */
  const generateInviteLink = useCallback((listId: string): string => {
    const baseUrl = window.location.origin;
    return `${baseUrl}/join/${listId}`;
  }, []);

  return {
    // Estado da sala
    sharedListId,
    isInitializing,
    isMigrating,
    migrationData,
    hasMigrationData: migrationData?.hasData === true,
    migrateLocalData,
    skipMigration,
    createRoom,
    joinRoom,
    leaveRoom,
    generateInviteLink,

    // Dados
    items,
    categories,
    customCategories,
    baseList,
    stats,
    itemsByCategory,
    categoryReports,
    history: sortedHistory,
    getYearSummary,
    finalizeCurrentMonth,
    removeHistoryRecord,
    clearHistory,
    monthChanged,
    highlightedId,
    acknowledgeMonthChange,
    addItem,
    removeItem,
    updateQty,
    updatePrice,
    toggleBought,
    toggleSkip,
    resetAll,
    clearAll,
    resetCustomCategories,
    addCategory,
    removeCategory,
    setItemCategory,
    saveAsBase,
    loadFromBase,
    clearBase,
  } as const;
}
