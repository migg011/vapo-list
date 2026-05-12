/**
 * useFirebaseSync.ts
 *
 * Modo Firebase: sincronização realtime via Firestore.
 * ATIVA SOMENTE quando syncMode="firebase" e lista existe.
 * NÃO detecta Firebase automaticamente. Não inicia listeners sem comando.
 */

import { useEffect, useState } from "react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { getDb, isFirebaseConfigured, waitForFirebaseReady } from "../../lib/firebase";
import { ITEM_STATUS } from "../../constants/categories";
import type { Item, Category, BaseItem, HistoryRecord } from "../../types";

interface UseFirebaseSyncResult {
  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  baseList: BaseItem[];
  history: HistoryRecord[];
  isLoading: boolean;
  isReady: boolean;
}

export function useFirebaseSync(
  sharedListId: string | null,
  enabled: boolean
): UseFirebaseSyncResult {
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customCategories, setCustomCategories] = useState<Record<string, string>>({});
  const [baseList, setBaseList] = useState<BaseItem[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!enabled || !sharedListId) {
      setItems([]);
      setCategories([]);
      setCustomCategories({});
      setBaseList([]);
      setHistory([]);
      setIsReady(false);
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    let unsubs: Array<() => void> = [];

    const start = async () => {
      if (!isFirebaseConfigured) return;

      const db = await waitForFirebaseReady(8000);
      if (!db || !isMounted) return;

      setIsLoading(true);

      const salaDoc = doc(getDb(), "salas", sharedListId);
      const itemsCol = collection(getDb(), "salas", sharedListId, "items");
      const historicoCol = collection(getDb(), "salas", sharedListId, "historico");
      const baseCol = collection(getDb(), "salas", sharedListId, "listaBase");

      const unsubSala = onSnapshot(salaDoc, (snap) => {
        if (!isMounted) return;
        const data = snap.data();
        if (!data) return;
        if (Array.isArray(data.categories) && data.categories.length > 0) {
          setCategories(data.categories as Category[]);
        }
        if (data.customCategories && typeof data.customCategories === "object") {
          setCustomCategories(data.customCategories as Record<string, string>);
        }
      }, (err) => {
        console.warn("[FirebaseSync] Erro no listener de sala:", err);
      });

      const unsubItems = onSnapshot(itemsCol, (snap) => {
        if (!isMounted) return;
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
      }, (err) => {
        console.warn("[FirebaseSync] Erro no listener de items:", err);
      });

      const unsubHistorico = onSnapshot(historicoCol, (snap) => {
        if (!isMounted) return;
        const remote: HistoryRecord[] = snap.docs.map((d) => d.data() as HistoryRecord);
        setHistory(remote);
      }, (err) => {
        console.warn("[FirebaseSync] Erro no listener de histórico:", err);
      });

      const unsubBase = onSnapshot(baseCol, (snap) => {
        if (!isMounted) return;
        const remote: BaseItem[] = snap.docs.map((d) => d.data() as BaseItem);
        setBaseList(remote);
      }, (err) => {
        console.warn("[FirebaseSync] Erro no listener de base:", err);
      });

      unsubs = [unsubSala, unsubItems, unsubHistorico, unsubBase];
      if (isMounted) {
        setIsReady(true);
        setIsLoading(false);
      }
    };

    start().catch((err) => {
      console.warn("[FirebaseSync] Falha ao inicializar:", err);
      if (isMounted) {
        setIsReady(false);
        setIsLoading(false);
      }
    });

    return () => {
      isMounted = false;
      unsubs.forEach((unsub) => unsub());
    };
  }, [enabled, sharedListId]);

  return {
    items,
    categories,
    customCategories,
    baseList,
    history,
    isLoading,
    isReady,
  };
}