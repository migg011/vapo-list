import { useEffect, useState } from "react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db, isFirebaseConfigured } from "../../lib/firebase";
import { ITEM_STATUS } from "../../constants/categories";
import type { Item, Category, BaseItem, HistoryRecord } from "../../types";

export function useFirebaseSync(sharedListId: string | null): {
  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  baseList: BaseItem[];
  history: HistoryRecord[];
  isLoading: boolean;
  isReady: boolean;
} {
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customCategories, setCustomCategories] = useState<Record<string, string>>({});
  const [baseList, setBaseList] = useState<BaseItem[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!sharedListId || !db) {
      setIsReady(false);
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    setIsLoading(true);

    const salaDoc = doc(db, "salas", sharedListId);
    const itemsCol = collection(db, "salas", sharedListId, "items");
    const historicoCol = collection(db, "salas", sharedListId, "historico");
    const baseCol = collection(db, "salas", sharedListId, "listaBase");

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
      setIsReady(true);
      setIsLoading(false);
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
    });

    const unsubHistorico = onSnapshot(historicoCol, (snap) => {
      if (!isMounted) return;
      const remote: HistoryRecord[] = snap.docs.map((d) => d.data() as HistoryRecord);
      setHistory(remote);
    });

    const unsubBase = onSnapshot(baseCol, (snap) => {
      if (!isMounted) return;
      const remote: BaseItem[] = snap.docs.map((d) => d.data() as BaseItem);
      setBaseList(remote);
    });

    return () => {
      isMounted = false;
      unsubSala(); unsubItems(); unsubHistorico(); unsubBase();
    };
  }, [sharedListId]);

  return { items, categories, customCategories, baseList, history, isLoading, isReady };
}