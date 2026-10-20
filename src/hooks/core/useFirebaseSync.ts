import { startTransition, useEffect, useState, useRef } from "react";
import { collection, doc, onSnapshot, getDoc } from "firebase/firestore";
import { db } from "@/biblioteca/firebase";
import { registrarEventoDeEscrita } from "@/services/foraLinha";
import {
  COLECAO_SALAS,
  caminhoDaSala,
  caminhoDoItem,
  caminhoDaColecaoDeItens,
  caminhoDaColecaoDeHistorico,
  segmentosDaColecaoDeItens,
  segmentosDaColecaoDeHistorico,
} from "@/services/persistencia/caminhos";

import {
  areCategoriesEqual,
  areHistoryRecordsEqual,
  areItemFieldsEqual,
  arePreferencesEqual,
  areRecordsEqual,
  stabilizeIdentical,
} from "@/hooks/core/snapshotItems";
import { itemDoDocumento } from "@/services/persistencia/documentosItem";
import type { Item, Category, HistoryRecord } from "@/types";
import type { PreferenciasDoUsuario } from "@/services/categorizacao/tipos";

export type MotivoDeFimDeSessao = "owner_deleted" | "not_found";

export function useFirebaseSync(
  sharedListId: string | null,
  onSessionEnd?: (reason: MotivoDeFimDeSessao) => void,
): {
  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  categorizationPreferences: PreferenciasDoUsuario | null;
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
  const [categorizationPreferences, setCategorizationPreferences] = useState<PreferenciasDoUsuario | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [roomOwnerId, setRoomOwnerId] = useState<string | null>(null);
  const [roomOwnerName, setRoomOwnerName] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<string | null>(null);

  // Stable refs — avoids re-subscribing onSnapshot when items changes
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const categoriesRef = useRef<Category[]>(categories);
  categoriesRef.current = categories;
  const customCategoriesRef = useRef<Record<string, string>>(customCategories);
  customCategoriesRef.current = customCategories;
  const preferencesRef = useRef<PreferenciasDoUsuario | null>(categorizationPreferences);
  preferencesRef.current = categorizationPreferences;
  const historyRef = useRef<HistoryRecord[]>(history);
  historyRef.current = history;
  const roomOwnerIdRef = useRef(roomOwnerId);
  roomOwnerIdRef.current = roomOwnerId;
  const roomOwnerNameRef = useRef(roomOwnerName);
  roomOwnerNameRef.current = roomOwnerName;
  const roomStatusRef = useRef(roomStatus);
  roomStatusRef.current = roomStatus;
  const isReadyRef = useRef(isReady);
  isReadyRef.current = isReady;
  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;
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

    const triggerSessionEnd = (reason: MotivoDeFimDeSessao) => {
      if (isMounted && !sessionEnded && sharedListIdRef.current) {
        sessionEnded = true;
        onSessionEndRef.current?.(reason);
      }
    };

    // Probe room existence instead of fixed grace timer
    getDoc(doc(db, COLECAO_SALAS, sharedListId)).then((snap) => {
      if (!isMounted || cancelled || sessionEnded || bootstrapConfirmed) return;
      if (!snap.exists() || snap.data()?.status === "deleted") {
        triggerSessionEnd("not_found");
      }
    }).catch((err) => {
      console.warn("[FirebaseSync] Room probe failed (non-critical):", err);
    });

    const salaDoc = doc(db, COLECAO_SALAS, sharedListId);
    const itemsCol = collection(db, ...segmentosDaColecaoDeItens(sharedListId));
    const historicoCol = collection(db, ...segmentosDaColecaoDeHistorico(sharedListId));

    let salaConfirmedFromServer = false;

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

      if (!snap.metadata.fromCache) {
        salaConfirmedFromServer = true;
      }

      if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && salaConfirmedFromServer) {
        registrarEventoDeEscrita({ operationId: `snapshot-sala-stale-discard-${Date.now()}`, path: caminhoDaSala(sharedListId), operation: 'updateDoc', timestamp: Date.now(), status: 'skipped', error: 'stale_cache_after_confirmed' });
        return;
      }

      bootstrapConfirmed = true;

      if (Array.isArray(data.categories) && data.categories.length > 0) {
        const candidates = data.categories as Category[];
        const stabilized = stabilizeIdentical(categoriesRef.current, candidates, areCategoriesEqual);
        if (stabilized.changed) {
          startTransition(() => setCategories(stabilized.items));
        }
      }
      if (data.customCategories && typeof data.customCategories === "object") {
        const candidates = data.customCategories as Record<string, string>;
        if (!areRecordsEqual(customCategoriesRef.current, candidates)) {
          startTransition(() => setCustomCategories(candidates));
        }
      }
      if (data.categorizationPreferences && typeof data.categorizationPreferences === "object") {
        const candidates = data.categorizationPreferences as PreferenciasDoUsuario;
        if (!arePreferencesEqual(preferencesRef.current, candidates)) {
          startTransition(() => setCategorizationPreferences(candidates));
        }
      }
      // NUNCA chamar setState com valor idêntico: o React 18 re-renderiza o
      // componente na primeira chamada idêntica após uma mudança real
      // (fast-bailout só vale quando fiber.lanes === NoLanes).
      const nextOwnerId = data.ownerId ?? null;
      const nextOwnerName = data.ownerName ?? null;
      const nextStatus = data.status ?? null;
      if (roomOwnerIdRef.current !== nextOwnerId) setRoomOwnerId(nextOwnerId);
      if (roomOwnerNameRef.current !== nextOwnerName) setRoomOwnerName(nextOwnerName);
      if (roomStatusRef.current !== nextStatus) setRoomStatus(nextStatus);
      if (isReadyRef.current !== true) setIsReady(true);
      if (isLoadingRef.current !== false) setIsLoading(false);
    }, (err) => {
      console.error("[FirebaseSync] Sala listener error:", err);
      if (isMounted) { setIsLoading(false); }
    });

    // Guard: after a confirmed server snapshot, discard stale cache-only snapshots
    let hasConfirmedFromServer = false;

    const unsubItems = onSnapshot(itemsCol, (snap) => {
      if (!isMounted || sessionEnded) return;

      // Ignore snapshots while local writes are pending — avoids UI flicker
      // from the race between optimistic local state and server confirmation
      if (snap.metadata.hasPendingWrites) {
        registrarEventoDeEscrita({ operationId: `snapshot-items-pending-${Date.now()}`, path: caminhoDaColecaoDeItens(sharedListId), operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
        return;
      }

      if (!snap.metadata.fromCache) {
        hasConfirmedFromServer = true;
      }

      if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && hasConfirmedFromServer) {
        registrarEventoDeEscrita({ operationId: `snapshot-items-stale-discard-${Date.now()}`, path: caminhoDaColecaoDeItens(sharedListId), operation: 'updateDoc', timestamp: Date.now(), status: 'skipped', error: 'stale_cache_after_confirmed' });
        return;
      }

      const currentMap = new Map(itemsRef.current.map((it) => [it.id, it]));

      const remote: Item[] = [];
      for (const d of snap.docs) {
        const data = d.data() as Partial<Item> & { price?: number | null };
        const existing = currentMap.get(d.id);
        const incomingVersion = (data.authorityVersion as number | undefined) ?? 0;
        const currentVersion = existing?.authorityVersion ?? 0;

        if (incomingVersion < currentVersion) {
          registrarEventoDeEscrita({ operationId: `snapshot-items-version-stale-${Date.now()}`, path: caminhoDoItem(sharedListId, d.id), operation: 'updateDoc', timestamp: Date.now(), status: 'skipped', error: `version_regression:local=${currentVersion}>snapshot=${incomingVersion}` });
          remote.push(existing!);
          continue;
        }

        remote.push(itemDoDocumento(d.id, data));
      }
      remote.sort((a, b) => a.createdAt - b.createdAt);

      const stabilized = stabilizeIdentical(itemsRef.current, remote, areItemFieldsEqual);
      if (stabilized.changed) {
        startTransition(() => setItems(stabilized.items));
      }
    }, (err) => {
      console.error("[FirebaseSync] Items listener error:", err);
    });

    let histConfirmedFromServer = false;

    const unsubHistorico = onSnapshot(historicoCol, (snap) => {
      if (!isMounted || sessionEnded) return;
      if (snap.metadata.hasPendingWrites) {
        registrarEventoDeEscrita({ operationId: `snapshot-historico-pending-${Date.now()}`, path: caminhoDaColecaoDeHistorico(sharedListId), operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
      }

      if (!snap.metadata.fromCache) {
        histConfirmedFromServer = true;
      }

      if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && histConfirmedFromServer) {
        registrarEventoDeEscrita({ operationId: `snapshot-historico-stale-discard-${Date.now()}`, path: caminhoDaColecaoDeHistorico(sharedListId), operation: 'updateDoc', timestamp: Date.now(), status: 'skipped', error: 'stale_cache_after_confirmed' });
        return;
      }

      const candidates: HistoryRecord[] = snap.docs.map((d) => d.data() as HistoryRecord);
      candidates.sort((a, b) => a.id.localeCompare(b.id));
      const stabilized = stabilizeIdentical(historyRef.current, candidates, areHistoryRecordsEqual);
      if (stabilized.changed) {
        startTransition(() => setHistory(stabilized.items));
      }
    }, (err) => {
      console.error("[FirebaseSync] Historico listener error:", err);
    });

    return () => {
      isMounted = false;
      cancelled = true;
      unsubSala(); unsubItems(); unsubHistorico();
    };
  }, [sharedListId]);

  return { items, categories, customCategories, categorizationPreferences, history, isLoading, isReady, roomOwnerId, roomOwnerName, roomStatus };
}
