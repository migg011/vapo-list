/**
 * useFirebaseSync.ts
 *
 * RESPONSABILIDADE ÚNICA: Sincronização realtime com Firebase
 *
 * Este hook:
 * - Ativa listeners onSnapshot para 4 coleções
 * - Gerencia loading states granulares (items, categories, baseList, history)
 * - Normaliza dados recebidos do Firebase
 * - NÃO faz mutações (não chama setDoc, updateDoc, etc.)
 *
 * Entrada: sharedListId (ID da sala no Firebase)
 * Saída: dados sincronizados + loading flags
 */

import { useEffect, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
} from "firebase/firestore";
import { getDb, isFirebaseConfigured, waitForFirebaseReady } from "../../lib/firebase";
import { ITEM_STATUS } from "../../constants/categories";
import type {
  Item,
  Category,
  BaseItem,
  HistoryRecord,
} from "../../types";

interface UseFirebaseSyncResult {
  // Estado de inicialização
  firebaseReady: boolean;
  isInitializing: boolean;

  // Dados sincronizados em realtime
  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  baseList: BaseItem[];
  history: HistoryRecord[];

  // Loading flags granulares
  itemsLoaded: boolean;
  categoriesLoaded: boolean;
  baseListLoaded: boolean;
  historyLoaded: boolean;

  // Flag composita (todos os dados carregados?)
  isLoading: boolean;
}

/**
 * Factory functions para caminhos do Firestore.
 * IMPORTANTE: Estas funções devem ser chamadas APENAS dentro de useEffect/callbacks
 * que já verificaram firebaseReady ou após initializeFirebaseApp().
 */
const salaDoc = (id: string) => doc(getDb(), "salas", id);
const itemsCol = (id: string) => collection(getDb(), "salas", id, "items");
const historicoCol = (id: string) =>
  collection(getDb(), "salas", id, "historico");
const baseCol = (id: string) => collection(getDb(), "salas", id, "listaBase");

export function useFirebaseSync(sharedListId: string | null): UseFirebaseSyncResult {
  // ── Estado de inicialização ────
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);

  // ── Dados sincronizados ────
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customCategories, setCustomCategories] = useState<Record<string, string>>({});
  const [baseList, setBaseList] = useState<BaseItem[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);

  // ── Loading flags ────
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [baseListLoaded, setBaseListLoaded] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  // ── Inicialização: Aguardar Firebase pronto ────
  useEffect(() => {
    let isMounted = true;

    const initializeFirebase = async () => {
      // Step 1: Verificar se Firebase está configurado
      if (!isFirebaseConfigured) {
        console.warn("⚠️ Firebase não está configurado");
        if (isMounted) {
          setFirebaseReady(false);
          setIsInitializing(false);
        }
        return;
      }

      // Step 2: Aguardar Firebase estar realmente pronto
      const db = await waitForFirebaseReady(10000);
      if (!db) {
        console.error("❌ Firestore não conseguiu inicializar após timeout");
        if (isMounted) {
          setFirebaseReady(false);
          setIsInitializing(false);
        }
        return;
      }

      // Step 3: Firebase pronto
      if (isMounted) {
        setFirebaseReady(true);
        setIsInitializing(false);
      }
    };

    initializeFirebase().catch((err) => {
      console.error("Erro na inicialização do Firebase:", err);
      if (isMounted) {
        setFirebaseReady(false);
        setIsInitializing(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  // ── Listeners para Items ────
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
          price: data.price === null ? undefined : data.price,
        };
      });
      remote.sort((a, b) => a.createdAt - b.createdAt);
      setItems(remote);
      setItemsLoaded(true);
    });

    return () => unsub();
  }, [sharedListId, firebaseReady]);

  // ── Listener para Categories (na sala) ────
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
      setCategoriesLoaded(true);
    });

    return () => unsub();
  }, [sharedListId, firebaseReady]);

  // ── Listener para Base List ────
  useEffect(() => {
    if (!sharedListId || !firebaseReady) return;

    const unsub = onSnapshot(baseCol(sharedListId), (snap) => {
      const remote: BaseItem[] = snap.docs.map((d) => d.data() as BaseItem);
      setBaseList(remote);
      setBaseListLoaded(true);
    });

    return () => unsub();
  }, [sharedListId, firebaseReady]);

  // ── Listener para History ────
  useEffect(() => {
    if (!sharedListId || !firebaseReady) return;

    const unsub = onSnapshot(historicoCol(sharedListId), (snap) => {
      const remote: HistoryRecord[] = snap.docs.map((d) => d.data() as HistoryRecord);
      setHistory(remote);
      setHistoryLoaded(true);
    });

    return () => unsub();
  }, [sharedListId, firebaseReady]);

  // ── Reset loading state quando sharedListId muda ────
  useEffect(() => {
    setItemsLoaded(false);
    setCategoriesLoaded(false);
    setBaseListLoaded(false);
    setHistoryLoaded(false);
  }, [sharedListId]);

  // ── Flag composita: tudo carregado? ────
  const isLoading =
    firebaseReady &&
    sharedListId &&
    !(itemsLoaded && categoriesLoaded && baseListLoaded && historyLoaded);

  return {
    firebaseReady,
    isInitializing,
    items,
    categories,
    customCategories,
    baseList,
    history,
    itemsLoaded,
    categoriesLoaded,
    baseListLoaded,
    historyLoaded,
    isLoading,
  };
}
