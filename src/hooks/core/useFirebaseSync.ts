import { useEffect, useState, useRef } from "react";
import { collection, doc, onSnapshot, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { recordWriteEvent } from "@/services/offline";
import { ITEM_STATUS, LEGACY_CATEGORY_MAP } from "@/constants/categories";
import type { Item, Category, BaseItem, HistoryRecord } from "@/types";
import type { UserPreferences } from "@/services/categorization/types";

export type SessionEndReason = "owner_deleted" | "not_found";

export function useFirebaseSync(
  sharedListId: string | null,
  onSessionEnd?: (reason: SessionEndReason) => void,
): {
  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  categorizationPreferences: UserPreferences | null;
  baseList: BaseItem[];
  history: HistoryRecord[];
  isLoading: boolean;
  isReady: boolean;
  roomOwnerId: string | null;
  roomOwnerName: string | null;
  roomStatus: string | null;
} {
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customCategories, setCustomCategories] = useState<Record<string, string>>({});
  const [categorizationPreferences, setCategorizationPreferences] = useState<UserPreferences | null>(null);
  const [baseList, setBaseList] = useState<BaseItem[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [roomOwnerId, setRoomOwnerId] = useState<string | null>(null);
  const [roomOwnerName, setRoomOwnerName] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<string | null>(null);
  const onSessionEndRef = useRef(onSessionEnd);
  onSessionEndRef.current = onSessionEnd;
  const sharedListIdRef = useRef(sharedListId);
  sharedListIdRef.current = sharedListId;

  useEffect(() => {
    if (!sharedListId || !db) {
      setIsReady(false);
      setIsLoading(false);
      setItems([]);
      setCategories([]);
      setCustomCategories({});
      setCategorizationPreferences(null);
      setBaseList([]);
      setHistory([]);
      setRoomOwnerId(null);
      setRoomOwnerName(null);
      setRoomStatus(null);
      return;
    }

    let isMounted = true;
    let sessionEnded = false;
    let bootstrapConfirmed = false;
    let cancelled = false;
    setIsLoading(true);
    setCategorizationPreferences(null);

    const triggerSessionEnd = (reason: SessionEndReason) => {
      if (isMounted && !sessionEnded && sharedListIdRef.current) {
        sessionEnded = true;
        onSessionEndRef.current?.(reason);
      }
    };

    // Probe room existence instead of fixed grace timer
    getDoc(doc(db, "salas", sharedListId)).then((snap) => {
      if (!isMounted || cancelled || sessionEnded || bootstrapConfirmed) return;
      if (!snap.exists() || snap.data()?.status === "deleted") {
        triggerSessionEnd("not_found");
      }
    }).catch(() => {});

    const salaDoc = doc(db, "salas", sharedListId);
    const itemsCol = collection(db, "salas", sharedListId, "items");
    const historicoCol = collection(db, "salas", sharedListId, "historico");
    const baseCol = collection(db, "salas", sharedListId, "listaBase");

    const unsubSala = onSnapshot(salaDoc, (snap) => {
      if (!isMounted || sessionEnded) return;

      if (!snap.exists()) {
        if (bootstrapConfirmed) {
          triggerSessionEnd("owner_deleted");
        }
        return;
      }

      const data = snap.data();
      if (!data) return;

      if (data.status === "deleted") {
        triggerSessionEnd("owner_deleted");
        return;
      }

      bootstrapConfirmed = true;

      if (Array.isArray(data.categories) && data.categories.length > 0) {
        setCategories(data.categories as Category[]);
      }
      if (data.customCategories && typeof data.customCategories === "object") {
        setCustomCategories(data.customCategories as Record<string, string>);
      }
      if (data.categorizationPreferences && typeof data.categorizationPreferences === "object") {
        setCategorizationPreferences(data.categorizationPreferences as UserPreferences);
      }
      setRoomOwnerId(data.ownerId ?? null);
      setRoomOwnerName(data.ownerName ?? null);
      setRoomStatus(data.status ?? null);
      setIsReady(true);
      setIsLoading(false);
    }, (err) => {
      console.error("[FirebaseSync] Sala listener error:", err);
      if (isMounted) { setIsLoading(false); }
    });

    const unsubItems = onSnapshot(itemsCol, (snap) => {
      if (!isMounted || sessionEnded) return;
      if (snap.metadata.hasPendingWrites) {
        recordWriteEvent({ operationId: `snapshot-items-pending-${Date.now()}`, path: `salas/${sharedListId}/items`, operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
      }
      if (snap.metadata.fromCache) {
        recordWriteEvent({ operationId: `snapshot-items-cache-${Date.now()}`, path: `salas/${sharedListId}/items`, operation: 'updateDoc', timestamp: Date.now(), status: 'retried', error: 'fromCache' });
      }
      const remote: Item[] = snap.docs.map((d) => {
        const data = d.data() as Partial<Item> & { price?: number | null };
        const rawCategoryId = data.categoryId ?? "outros";
        return {
          id: d.id,
          name: data.name ?? "",
          categoryId: LEGACY_CATEGORY_MAP[rawCategoryId] ?? rawCategoryId,
          qty: data.qty ?? 1,
          status: (data.status as Item["status"]) ?? ITEM_STATUS.PENDING,
          createdAt: data.createdAt ?? Date.now(),
          price: data.price === null ? undefined : data.price,
          totalPrice:
            data.totalPrice === null || data.totalPrice === undefined
              ? undefined
              : data.totalPrice,
        };
      });
      remote.sort((a, b) => a.createdAt - b.createdAt);
      setItems(remote);
    }, (err) => {
      console.error("[FirebaseSync] Items listener error:", err);
    });

    const unsubHistorico = onSnapshot(historicoCol, (snap) => {
      if (!isMounted || sessionEnded) return;
      if (snap.metadata.hasPendingWrites) {
        recordWriteEvent({ operationId: `snapshot-historico-pending-${Date.now()}`, path: `salas/${sharedListId}/historico`, operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
      }
      const remote: HistoryRecord[] = snap.docs.map((d) => d.data() as HistoryRecord);
      setHistory(remote);
    }, (err) => {
      console.error("[FirebaseSync] Historico listener error:", err);
    });

    const unsubBase = onSnapshot(baseCol, (snap) => {
      if (!isMounted || sessionEnded) return;
      if (snap.metadata.hasPendingWrites) {
        recordWriteEvent({ operationId: `snapshot-base-pending-${Date.now()}`, path: `salas/${sharedListId}/listaBase`, operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
      }
      const remote: BaseItem[] = snap.docs.map((d) => d.data() as BaseItem);
      setBaseList(remote);
    }, (err) => {
      console.error("[FirebaseSync] Base listener error:", err);
    });

    return () => {
      isMounted = false;
      cancelled = true;
      unsubSala(); unsubItems(); unsubHistorico(); unsubBase();
    };
  }, [sharedListId]);

  return { items, categories, customCategories, categorizationPreferences, baseList, history, isLoading, isReady, roomOwnerId, roomOwnerName, roomStatus };
}
