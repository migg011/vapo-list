import { useCallback, useEffect, useRef, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  CollectionReference,
  DocumentData,
  QuerySnapshot,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import type { Item, BaseItem, HistoryRecord, Category } from "../types";

type FirestoreCollection = CollectionReference<DocumentData>;

interface FirestoreSyncOptions<T> {
  collectionRef: () => FirestoreCollection | null;
  transformFn: (doc: DocumentData) => T;
  deps?: React.DependencyList;
}

export function useFirestoreSync<T>({
  collectionRef,
  transformFn,
  deps = [],
}: FirestoreSyncOptions<T>): T[] {
  const [data, setData] = useState<T[]>([]);
  const isMounted = useRef(true);

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const ref = collectionRef();
    if (!ref) return;

    const unsub = onSnapshot(ref, (snapshot: QuerySnapshot<DocumentData>) => {
      const transformed = snapshot.docs.map((doc) => {
        const data = doc.data();
        return {
          id: doc.id,
          ...transformFn(data),
        };
      });

      if (isMounted.current) {
        setData(transformed);
      }
    });

    return () => unsub();
  }, []);

  return data;
}

export function useItemsSync(listId: string | null): Item[] {
  const collectionRef = useCallback(
    () => (listId ? collection(db, "salas", listId, "items") : null),
    [listId],
  );
  const transformFn = useCallback(
    (data: DocumentData) => ({
      name: data.name ?? "",
      categoryId: data.categoryId ?? "outros",
      qty: data.qty ?? 1,
      status: data.status ?? "pending",
      createdAt: data.createdAt ?? Date.now(),
      price: data.price == null ? undefined : Number(data.price),
    }),
    [],
  );
  return useFirestoreSync<Item>({ collectionRef, transformFn, deps: [listId] });
}

export function useListMetadataSync(listId: string | null): { categories: Category[]; customCategories: Record<string, string> }[] {
  const collectionRef = useCallback(
    () => (listId ? (doc(db, "salas", listId) as unknown as FirestoreCollection) : null),
    [listId],
  );
  const transformFn = useCallback(
    (data: DocumentData) => ({
      categories: Array.isArray(data.categories) ? data.categories : [],
      customCategories:
        data.customCategories && typeof data.customCategories === "object"
          ? data.customCategories
          : {},
    }),
    [],
  );
  return useFirestoreSync<{ categories: Category[]; customCategories: Record<string, string> }>({ collectionRef, transformFn, deps: [listId] });
}

export function useBaseListSync(listId: string | null): BaseItem[] {
  const collectionRef = useCallback(
    () => (listId ? collection(db, "salas", listId, "listaBase") : null),
    [listId],
  );
  const transformFn = useCallback((data: DocumentData) => data, []);
  return useFirestoreSync<BaseItem>({ collectionRef, transformFn, deps: [listId] });
}

export function useHistorySync(listId: string | null): HistoryRecord[] {
  const collectionRef = useCallback(
    () => (listId ? collection(db, "salas", listId, "historico") : null),
    [listId],
  );
  const transformFn = useCallback((data: DocumentData) => data, []);
  return useFirestoreSync<HistoryRecord>({ collectionRef, transformFn, deps: [listId] });
}