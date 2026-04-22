import { useCallback, useEffect, useRef, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  QuerySnapshot,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import type { Item, BaseItem, HistoryRecord, Category } from "../types";

/**
 * Custom hook to manage Firestore listeners with proper cleanup
 * to prevent memory leaks when component unmounts or dependencies change
 */
export function useFirestoreSync<T>(
  collectionRef: () => FirebaseFirestore.CollectionReference<FirebaseFirestore.DocumentData> | null,
  transformFn: (doc: FirebaseFirestore.DocumentData) => T,
  deps: React.DependencyList = []
) {
  const [data, setData] = useState<T[]>([]);
  const isMounted = useRef(true);

  // Cleanup function to prevent setting state on unmounted component
  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  // Main effect to set up listener
  useEffect(() => {
    if (!collectionRef) return;

    const ref = collectionRef();
    if (!ref) return;

    const unsub = onSnapshot(ref, (snapshot: QuerySnapshot) => {
      const transformed = snapshot.docs.map((doc) => {
        const data = doc.data();
        return {
          id: doc.id,
          ...transformFn(data),
        };
      });

      // Only update state if component is still mounted
      if (isMounted.current) {
        setData(transformed);
      }
    });

    // Return cleanup function to unsubscribe
    return () => unsub();
  }, [...deps]);

  return data;
}

/**
 * Specific hook for syncing shopping list items
 */
export function useItemsSync(listId: string | null) {
  const itemsCol = () =>
    listId ? collection(db, "salas", listId, "items") : null;
  return useFirestoreSync<Item>(
    itemsCol,
    (data) => ({
      name: data.name ?? "",
      categoryId: data.categoryId ?? "outros",
      qty: data.qty ?? 1,
      status: data.status ?? "pending",
      createdAt: data.createdAt ?? Date.now(),
      price: data.price == null ? undefined : Number(data.price),
    }),
    [listId]
  );
}

/**
 * Specific hook for syncing list metadata (categories, customCategories)
 */
export function useListMetadataSync(listId: string | null) {
  const salaDocRef = () =>
    listId ? doc(db, "salas", listId) : null;
  return useFirestoreSync<{ categories: Category[]; customCategories: Record<string, string> }>(
    salaDocRef,
    (data) => ({
      categories: Array.isArray(data.categories) ? data.categories : [],
      customCategories: data.customCategories && typeof data.customCategories === "object"
        ? data.customCategories
        : {},
    }),
    [listId]
  );
}

/**
 * Specific hook for syncing base list
 */
export function useBaseListSync(listId: string | null) {
  const baseCol = () =>
    listId ? collection(db, "salas", listId, "listaBase") : null;
  return useFirestoreSync<BaseItem>(
    baseCol,
    (data) => data,
    [listId]
  );
}

/**
 * Specific hook for syncing history
 */
export function useHistorySync(listId: string | null) {
  const historicoCol = () =>
    listId ? collection(db, "salas", listId, "historico") : null;
  return useFirestoreSync<HistoryRecord>(
    historicoCol,
    (data) => data,
    [listId]
  );
}