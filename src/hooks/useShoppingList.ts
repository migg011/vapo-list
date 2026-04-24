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
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "../lib/firebase";
import { storage } from "../utils/storage";
import { guessCategory, categoryKey } from "../utils/guessCategory";
import { validateItemName } from "../utils/validateItemName";
import { getCurrentMonthKey, formatMonth, isFutureMonth } from "../utils/dateUtils";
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
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += alphabet[Math.floor(Math.random() * alphabet.length)];
    part2 += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${part1}-${part2}`;
};

// Caminhos no Firestore — coleção raiz "salas" com sub-coleções em PT-BR.
const salaDoc = (id: string) => doc(db, "salas", id);
const itemsCol = (id: string) => collection(db, "salas", id, "items");
const itemDoc = (id: string, itemId: string) => doc(db, "salas", id, "items", itemId);
const historicoCol = (id: string) => collection(db, "salas", id, "historico");
const historicoDoc = (id: string, hid: string) => doc(db, "salas", id, "historico", hid);
const baseCol = (id: string) => collection(db, "salas", id, "listaBase");
const baseDoc = (id: string, bid: string) => doc(db, "salas", id, "listaBase", bid);

/**
 * Migra dados do localStorage antigo para um novo documento no Firestore.
 */
async function migrateLocalDataToList(listId: string) {
  const items = storage.get<Item[]>('ITEMS', []);
  const baseList = storage.get<BaseItem[]>('BASE_LIST', []);
  const categories = storage.get<Category[]>('CATEGORIES', []);
  const customCategories = storage.get<Record<string, string>>('CUSTOM_CATEGORIES', {});
  const history = storage.get<HistoryRecord[]>('HISTORY', []);

  const batch = writeBatch(db);
  const listRef = doc(db, 'salas', listId);

  batch.set(listRef, {
    createdAt: serverTimestamp(),
    customCategories,
    categories: categories.length > 0 ? categories : undefined,
  });

  items.forEach((it) => {
    const ref = doc(collection(db, 'salas', listId, 'items'), it.id);
    batch.set(ref, {
      name: it.name,
      qty: it.qty,
      categoryId: it.categoryId,
      status: it.status,
      price: it.price ?? null,
      createdAt: it.createdAt ?? Date.now(),
    });
  });

  baseList.forEach((b, i) => {
    const ref = doc(collection(db, 'salas', listId, 'listaBase'), `${i}`);
    batch.set(ref, b);
  });

  history.forEach((h) => {
    const ref = doc(collection(db, 'salas', listId, 'historico'), h.id);
    batch.set(ref, h);
  });

  await batch.commit();

  // Limpar dados locais após migração bem-sucedida
  storage.remove('ITEMS');
  storage.remove('BASE_LIST');
  storage.remove('CATEGORIES');
  storage.remove('CUSTOM_CATEGORIES');
  storage.remove('HISTORY');
}

export function useShoppingList() {
  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES as Category[]);
  const [customCategories, setCustomCategories] = useState<Record<string, string>>({});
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

  const ready = Boolean(sharedListId) && isFirebaseConfigured;

  // Inicialização: buscar sharedListId do localStorage
  useEffect(() => {
    const initializeListId = () => {
      const listId = localStorage.getItem('sharedListId');
      setSharedListId(listId);
      
      // Se já existe listId, verificar se há dados locais para migrar
      if (listId) {
        const localItems = storage.get<Item[]>('ITEMS', []);
        const localBaseList = storage.get<BaseItem[]>('BASE_LIST', []);
        const hasLocalData = localItems.length > 0 || localBaseList.length > 0;
        
        if (hasLocalData) {
          setMigrationData({
            items: localItems,
            baseList: localBaseList,
            hasData: true,
          });
        }
      }
      
      setIsInitializing(false);
    };
    
    initializeListId();
  }, []);

  // Migrar dados locais para a nuvem
  const migrateLocalData = useCallback(async () => {
    if (!sharedListId || !isFirebaseConfigured || !migrationData) return;
    
    setIsMigrating(true);
    try {
      await migrateLocalDataToList(sharedListId);
      setMigrationData(null);
    } catch (error) {
      console.error('Erro na migração:', error);
      throw error;
    } finally {
      setIsMigrating(false);
    }
  }, [sharedListId, migrationData]);

  // Ignorar migração
  const skipMigration = useCallback(() => {
    setMigrationData(null);
  }, []);

  // Criar nova sala
  const createRoom = useCallback(async () => {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase não configurado');
    }

    const listId = generateListId();
    
    // Verificar se há dados locais para migrar
    const localItems = storage.get<Item[]>('ITEMS', []);
    const localBaseList = storage.get<BaseItem[]>('BASE_LIST', []);
    const hasLocalData = localItems.length > 0 || localBaseList.length > 0;

    if (hasLocalData) {
      setIsMigrating(true);
      try {
        await migrateLocalDataToList(listId);
        // Limpar dados locais após migração bem-sucedida
        storage.remove('ITEMS');
        storage.remove('BASE_LIST');
        storage.remove('CATEGORIES');
        storage.remove('CUSTOM_CATEGORIES');
        storage.remove('HISTORY');
      } catch (error) {
        console.error('Erro na migração:', error);
        throw error;
      } finally {
        setIsMigrating(false);
      }
    } else {
      // Criar sala vazia
      await setDoc(salaDoc(listId), {
        createdAt: serverTimestamp(),
        customCategories: {},
      });
    }

    localStorage.setItem('sharedListId', listId);
    setSharedListId(listId);
    setMigrationData(null);
    return listId;
  }, []);

  // Entrar em sala existente
  const joinRoom = useCallback(async (listId: string) => {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase não configurado');
    }

    const trimmed = listId.trim().toUpperCase();
    if (!trimmed) {
      throw new Error('Código inválido');
    }

    // Verificar se a sala existe
    const snap = await getDoc(salaDoc(trimmed));
    if (!snap.exists()) {
      throw new Error('Lista não encontrada');
    }

    localStorage.setItem('sharedListId', trimmed);
    setSharedListId(trimmed);
    setMigrationData(null); // Limpar dados de migração ao entrar em sala existente
    return trimmed;
  }, []);

  // Sair da sala
  const leaveRoom = useCallback(() => {
    localStorage.removeItem('sharedListId');
    setSharedListId(null);
    setMigrationData(null);
  }, []);

  // ── Sincronização em tempo real (Firestore) ──────────
  useEffect(() => {
    if (!ready) return;
    const unsub = onSnapshot(itemsCol(sharedListId!), (snap) => {
      const remote: Item[] = snap.docs.map((d) => {
        const data = d.data() as Partial<Item> & { price?: number | null };
        return {
          id: d.id,
          name: data.name ?? "",
          categoryId: data.categoryId ?? "outros",
          qty: data.qty ?? 1,
          status: (data.status as Item["status"]) ?? ITEM_STATUS.PENDING,
          createdAt: data.createdAt ?? Date.now(),
          price: data.price == null ? undefined : Number(data.price),
        };
      });
      remote.sort((a, b) => a.createdAt - b.createdAt);
      setItems(remote);
    });
    return () => unsub();
  }, [sharedListId, ready]);

  useEffect(() => {
    if (!ready) return;
    const unsub = onSnapshot(salaDoc(sharedListId!), (snap) => {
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
  }, [sharedListId, ready]);

  useEffect(() => {
    if (!ready) return;
    const unsub = onSnapshot(baseCol(sharedListId!), (snap) => {
      const remote: BaseItem[] = snap.docs.map((d) => d.data() as BaseItem);
      setBaseList(remote);
    });
    return () => unsub();
  }, [sharedListId, ready]);

  useEffect(() => {
    if (!ready) return;
    const unsub = onSnapshot(historicoCol(sharedListId!), (snap) => {
      const remote: HistoryRecord[] = snap.docs.map((d) => d.data() as HistoryRecord);
      setHistory(remote);
    });
    return () => unsub();
  }, [sharedListId, ready]);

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
        const batch = writeBatch(db);
        items.forEach((it) => {
          batch.update(itemDoc(sharedListId!, it.id), { status: ITEM_STATUS.PENDING });
        });
        batch.commit().catch(console.error);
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
        }).catch(console.error);
        setHighlightedId(existing.id);
        setTimeout(() => setHighlightedId(null), 1200);
        return { kind: "merged", item: updated, categoryId: existing.categoryId };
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
      };

      setDoc(itemDoc(sharedListId!, newItem.id), {
        name: newItem.name,
        categoryId: newItem.categoryId,
        qty: newItem.qty,
        status: newItem.status,
        createdAt: newItem.createdAt,
        price: null,
      }).catch(console.error);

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
        setDoc(salaDoc(sharedListId!), { customCategories: next }, { merge: true }).catch(console.error);
      }
      updateDoc(itemDoc(sharedListId!, id), { categoryId }).catch(console.error);
    },
    [items, customCategories, sharedListId, ready],
  );

  const removeItem = useCallback(
    (id: string) => {
      if (!ready) return;
      deleteDoc(itemDoc(sharedListId!, id)).catch(console.error);
    },
    [sharedListId, ready],
  );

  const updateQty = useCallback(
    (id: string, delta: number) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (!item) return;
      const newQty = Math.max(1, item.qty + delta);
      updateDoc(itemDoc(sharedListId!, id), { qty: newQty }).catch(console.error);
    },
    [items, sharedListId, ready],
  );

  const updatePrice = useCallback(
    (id: string, price: number | undefined) => {
      if (!ready) return;
      const safe =
        typeof price === "number" && Number.isFinite(price) && price >= 0 ? price : null;
      updateDoc(itemDoc(sharedListId!, id), { price: safe }).catch(console.error);
    },
    [sharedListId, ready],
  );

  const toggleBought = useCallback(
    (id: string) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (!item || item.status === ITEM_STATUS.SKIP) return;
      const newStatus =
        item.status === ITEM_STATUS.BOUGHT ? ITEM_STATUS.PENDING : ITEM_STATUS.BOUGHT;
      updateDoc(itemDoc(sharedListId!, id), { status: newStatus }).catch(console.error);
    },
    [items, sharedListId, ready],
  );

  const toggleSkip = useCallback(
    (id: string) => {
      if (!ready) return;
      const item = items.find((it) => it.id === id);
      if (!item) return;
      const newStatus =
        item.status === ITEM_STATUS.SKIP ? ITEM_STATUS.PENDING : ITEM_STATUS.SKIP;
      updateDoc(itemDoc(sharedListId!, id), { status: newStatus }).catch(console.error);
    },
    [items, sharedListId, ready],
  );

  const resetAll = useCallback(() => {
    if (!ready) return;
    const batch = writeBatch(db);
    items.forEach((it) => {
      batch.update(itemDoc(sharedListId!, it.id), { status: ITEM_STATUS.PENDING });
    });
    batch.commit().catch(console.error);
  }, [items, sharedListId, ready]);

  const clearAll = useCallback(() => {
    if (!ready) return;
    const batch = writeBatch(db);
    items.forEach((it) => {
      batch.delete(itemDoc(sharedListId!, it.id));
    });
    batch.commit().catch(console.error);
  }, [items, sharedListId, ready]);

  const resetCustomCategories = useCallback(() => {
    if (!ready) return;
    setCustomCategories({});
    setDoc(salaDoc(sharedListId!), { customCategories: {} }, { merge: true }).catch(console.error);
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
      setDoc(salaDoc(sharedListId!), { categories: next }, { merge: true }).catch(console.error);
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
      setDoc(salaDoc(sharedListId!), { categories: next }, { merge: true }).catch(console.error);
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
    const batch = writeBatch(db);
    baseList.forEach((_, i) => {
      batch.delete(baseDoc(sharedListId!, `${i}`));
    });
    snapshot.forEach((b, i) => {
      batch.set(baseDoc(sharedListId!, `${i}`), b);
    });
    batch.commit().catch(console.error);
    return snapshot.length;
  }, [items, baseList, sharedListId, ready]);

  const loadFromBase = useCallback(() => {
    if (!ready || baseList.length === 0) return 0;
    const now = Date.now();
    const batch = writeBatch(db);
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
        price: null,
      });
    });
    batch.commit().catch(console.error);
    return baseList.length;
  }, [baseList, items, sharedListId, ready]);

  const clearBase = useCallback(() => {
    if (!ready) return;
    const batch = writeBatch(db);
    baseList.forEach((_, i) => {
      batch.delete(baseDoc(sharedListId!, `${i}`));
    });
    batch.commit().catch(console.error);
  }, [baseList, sharedListId, ready]);

  // ── Derivados ───────────────────────────────────────
  const stats = useMemo(() => {
    const pending = items.filter((i) => i.status === ITEM_STATUS.PENDING).length;
    const bought = items.filter((i) => i.status === ITEM_STATUS.BOUGHT).length;
    const skip = items.filter((i) => i.status === ITEM_STATUS.SKIP).length;
    const total = pending + bought;

    let spent = 0;
    let projected = 0;
    items.forEach((it) => {
      if (it.status === ITEM_STATUS.SKIP) return;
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
          category: { id: it.categoryId, name: it.categoryId, color: "#8A867C" },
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

      setDoc(historicoDoc(sharedListId!, monthKey), snapshot).catch(console.error);

      return existing
        ? { kind: "overwritten", record: snapshot }
        : { kind: "saved", record: snapshot };
    },
    [history, buildMonthSnapshot, sharedListId, ready],
  );

  const removeHistoryRecord = useCallback(
    (id: string) => {
      if (!ready) return;
      deleteDoc(historicoDoc(sharedListId!, id)).catch(console.error);
    },
    [sharedListId, ready],
  );

  const clearHistory = useCallback(() => {
    if (!ready) return;
    const batch = writeBatch(db);
    history.forEach((h) => {
      batch.delete(historicoDoc(sharedListId!, h.id));
    });
    batch.commit().catch(console.error);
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
          const cur =
            catAgg.get(catId) ??
            { categoryId: catId, name: b.name, color: b.color, spent: 0 };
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