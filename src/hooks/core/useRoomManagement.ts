/**
 * useRoomManagement.ts
 *
 * ARQUITETURA: Local-first, Firebase é opcional.
 *
 * Comportamento:
 * - Sempre inicia em modo LOCAL com listId gerado automaticamente
 * - Firebase só ativa quando usuário clicar em "Sincronizar"
 * - Nenhum bloqueio no primeiro uso
 * - Dados persistem em localStorage, migram para Firebase quando solicitado
 */

import { useCallback, useEffect, useState } from "react";
import {
  doc,
  setDoc,
  writeBatch,
  getDoc,
  serverTimestamp,
} from "firebase/firestore";
import { getDb, getFirebaseAuth, isFirebaseConfigured, initializeFirebaseApp, waitForFirebaseReady } from "../../lib/firebase";
import { storage } from "../../utils/storage";
import { migrateItemPayload } from "../../utils/validation/firestorePayloadValidator";
import { onAuthStateChanged, signInAnonymously } from "firebase/auth";
import type { Item, Category, BaseItem, HistoryRecord } from "../../types";

interface UseRoomManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onRoomCreated?: (roomId: string) => void;
  onRoomJoined?: (roomId: string) => void;
  onRoomLeft?: () => void;
  onSyncEnabled?: () => void;
}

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

async function migrateLocalDataToList(listId: string, ownerId: string) {
  const items = storage.get<Item[]>("ITEMS", []);
  const baseList = storage.get<BaseItem[]>("BASE_LIST", []);
  const categories = storage.get<Category[]>("CATEGORIES", []);
  const customCategories = storage.get<Record<string, string>>("CUSTOM_CATEGORIES", {});
  const history = storage.get<HistoryRecord[]>("HISTORY", []);

  const batch = writeBatch(getDb());
  const listRef = doc(getDb(), "salas", listId);

  batch.set(listRef, {
    createdAt: serverTimestamp(),
    customCategories,
    categories: categories.length > 0 ? categories : undefined,
    ownerId,
  });

  items.forEach((it) => {
    const payload = migrateItemPayload(it.id, {
      name: it.name,
      categoryId: it.categoryId,
      qty: it.qty,
      status: it.status,
      price: it.price,
    });
    if (payload) {
      const ref = doc(getDb(), "salas", listId, "items", it.id);
      batch.set(ref, payload);
    }
  });

  baseList.forEach((b, i) => {
    const ref = doc(getDb(), "salas", listId, "listaBase", `${i}`);
    batch.set(ref, b);
  });

  history.forEach((h) => {
    const ref = doc(getDb(), "salas", listId, "historico", h.id);
    batch.set(ref, h);
  });

  await batch.commit();
  storage.set(`MIGRATION_COMPLETE_${listId}`, true);
  storage.remove("ITEMS");
  storage.remove("BASE_LIST");
  storage.remove("CATEGORIES");
  storage.remove("CUSTOM_CATEGORIES");
  storage.remove("HISTORY");
}

export function useRoomManagement(options?: UseRoomManagementOptions): {
  sharedListId: string | null;
  isLocalMode: boolean;
  isInitializing: boolean;
  isMigrating: boolean;
  ownerId: string | null;
  createRoom: () => Promise<string>;
  joinRoom: (listId: string) => Promise<string>;
  leaveRoom: () => void;
  enableSync: () => Promise<void>;
} {
  const {
    onError,
    onSuccess,
    onRoomCreated,
    onRoomJoined,
    onRoomLeft,
    onSyncEnabled,
  } = options || {};

  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isMigrating, setIsMigrating] = useState(false);
  const [ownerUid, setOwnerUid] = useState<string | null>(null);
  const [isLocalMode, setIsLocalMode] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem("sharedListId");
    if (stored) {
      setSharedListId(stored);
    } else {
      const newId = generateListId();
      localStorage.setItem("sharedListId", newId);
      setSharedListId(newId);
    }
    setIsInitializing(false);
  }, []);

  const createRoom = useCallback(async (): Promise<string> => {
    const listId = generateListId();
    localStorage.setItem("sharedListId", listId);
    setSharedListId(listId);
    onRoomCreated?.(listId);
    return listId;
  }, [onRoomCreated]);

  const joinRoom = useCallback(
    async (listId: string): Promise<string> => {
      const trimmed = listId.trim().toUpperCase();
      if (!trimmed) throw new Error("Código inválido");

      if (!isFirebaseConfigured) {
        localStorage.setItem("sharedListId", trimmed);
        setSharedListId(trimmed);
        onRoomJoined?.(trimmed);
        return trimmed;
      }

      await initializeFirebaseApp();
      const db = await waitForFirebaseReady(5000);
      if (!db) throw new Error("Firebase não disponível");

      const snap = await getDoc(doc(getDb(), "salas", trimmed));
      if (!snap.exists()) throw new Error("Lista não encontrada");

      localStorage.setItem("sharedListId", trimmed);
      setSharedListId(trimmed);
      onRoomJoined?.(trimmed);
      return trimmed;
    },
    [onRoomJoined],
  );

  const leaveRoom = useCallback(() => {
    localStorage.removeItem("sharedListId");
    const newId = generateListId();
    localStorage.setItem("sharedListId", newId);
    setSharedListId(newId);
    setIsLocalMode(true);
    onRoomLeft?.();
  }, [onRoomLeft]);

  const enableSync = useCallback(async () => {
    if (!isFirebaseConfigured) {
      throw new Error("Firebase não configurado");
    }

    if (!sharedListId) {
      throw new Error("Lista não encontrada");
    }

    setIsMigrating(true);

    try {
      // Initialize Firebase app + auth on demand
      await initializeFirebaseApp();

      // Get authenticated user
      const auth = getFirebaseAuth();
      let uid = ownerUid;

      if (!uid) {
        // Sign in anonymously and get uid
        const result = await signInAnonymously(auth);
        uid = result.user?.uid ?? null;
        if (!uid) throw new Error("Falha na autenticação");
        setOwnerUid(uid);
      }

      // Check sala exists via migration
      const localItems = storage.get<Item[]>("ITEMS", []);
      const localBaseList = storage.get<BaseItem[]>("BASE_LIST", []);
      const hasLocalData = localItems.length > 0 || localBaseList.length > 0;

      if (hasLocalData) {
        await migrateLocalDataToList(sharedListId, uid);
      } else {
        await setDoc(doc(getDb(), "salas", sharedListId), {
          createdAt: serverTimestamp(),
          customCategories: {},
          ownerId: uid,
        }, { merge: true });
      }

      setIsLocalMode(false);
      onSyncEnabled?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao sincronizar";
      onError?.(msg);
      throw err;
    } finally {
      setIsMigrating(false);
    }
  }, [sharedListId, ownerUid, onSyncEnabled]);

  return {
    sharedListId,
    isLocalMode,
    isInitializing,
    isMigrating,
    ownerId: ownerUid,
    createRoom,
    joinRoom,
    leaveRoom,
    enableSync,
  };
}