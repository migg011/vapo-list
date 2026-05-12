/**
 * useRoomManagement.ts
 *
 * RESPONSABILIDADE ÚNICA: Gerenciamento de salas compartilhadas
 *
 * Este hook:
 * - Criar novas salas (generateListId)
 * - Entrar em salas existentes
 * - Sair de salas
 * - Migrar dados locais para a nuvem
 * - Gerenciar localStorage para persistência de ID
 * - Associar salas ao ownerId do usuário autenticado
 *
 * Suporta dois modos: "firebase" (Firestore) e "local" (sem dependência Firebase).
 *
 * Entrada: callbacks de erro/sucesso (opcionais)
 * Saída: sharedListId + operações para criar/entrar/sair + migração
 */

import { useCallback, useEffect, useState } from "react";
import {
  doc,
  setDoc,
  writeBatch,
  getDoc,
  serverTimestamp,
} from "firebase/firestore";
import { getDb, getFirebaseAuth, isFirebaseConfigured, waitForFirebaseReady } from "../../lib/firebase";
import { storage } from "../../utils/storage";
import {
  migrateItemPayload,
  migrateBaseItemPayload,
  migrateHistoryPayload,
} from "../../utils/validation/firestorePayloadValidator";
import { onAuthStateChanged, User } from "firebase/auth";
import type {
  Item,
  Category,
  BaseItem,
  HistoryRecord,
} from "../../types";

interface UseRoomManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onRoomCreated?: (roomId: string) => void;
  onRoomJoined?: (roomId: string) => void;
  onRoomLeft?: () => void;
  onMigrationStarted?: () => void;
  onMigrationComplete?: () => void;
  onMigrationSkipped?: () => void;
  onMigrationError?: (error: string) => void;
}

interface UseRoomManagementResult {
  sharedListId: string | null;
  isInitializing: boolean;
  isMigrating: boolean;
  ownerId: string | null;
  migrationData: {
    items: Item[];
    baseList: BaseItem[];
    hasData: boolean;
  } | null;
  hasMigrationData: boolean;
  createRoom: () => Promise<string>;
  joinRoom: (listId: string) => Promise<string>;
  leaveRoom: () => void;
  migrateLocalData: () => Promise<void>;
  skipMigration: () => void;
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

/**
 * Migra dados locais (localStorage) para a nuvem (Firestore)
 * com atomicidade garantida via writeBatch.
 */
async function migrateLocalDataToList(listId: string, ownerId: string) {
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

  // Stage 1: Preparar operações do batch
  batch.set(listRef, {
    createdAt: serverTimestamp(),
    customCategories,
    categories: categories.length > 0 ? categories : undefined,
    ownerId,
  });

  // ── Migrar items com validação stricta ──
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

  // Stage 2: Commit atomicamente
  await batch.commit();

  // Stage 3: Marcar migração como completa (flag atômica)
  storage.set(`MIGRATION_COMPLETE_${listId}`, true);

  // Stage 4: Limpar dados locais SÓ após sucesso
  storage.remove("ITEMS");
  storage.remove("BASE_LIST");
  storage.remove("CATEGORIES");
  storage.remove("CUSTOM_CATEGORIES");
  storage.remove("HISTORY");
}

const salaDoc = (id: string) => doc(getDb(), "salas", id);

export function useRoomManagement(options?: UseRoomManagementOptions): UseRoomManagementResult {
  const {
    onError,
    onSuccess,
    onRoomCreated,
    onRoomJoined,
    onRoomLeft,
    onMigrationStarted,
    onMigrationComplete,
    onMigrationSkipped,
    onMigrationError,
  } = options || {};

  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isMigrating, setIsMigrating] = useState(false);
  const [ownerUid, setOwnerUid] = useState<string | null>(null);
  const [migrationData, setMigrationData] = useState<{
    items: Item[];
    baseList: BaseItem[];
    hasData: boolean;
  } | null>(null);
  const [firebaseReady, setFirebaseReady] = useState(false);

  const handleError = (errorMsg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : errorMsg;
    console.error(message, err);
    onError?.(message);
  };

  const handleSuccess = (message: string) => {
    onSuccess?.(message);
  };

  // ── Inicialização: Detectar modo local ou Firebase ────
  useEffect(() => {
    let isMounted = true;

    const initializeListId = async () => {
      if (!isFirebaseConfigured) {
        console.info("📱 Modo LOCAL ativo");
        if (isMounted) {
          setFirebaseReady(false);
          setIsInitializing(false);
          const listId = localStorage.getItem("sharedListId");
          setSharedListId(listId);
        }
        return;
      }

      const db = await waitForFirebaseReady(10000);
      if (!db) {
        console.warn("⚠️ Firebase não disponível, usando modo LOCAL");
        if (isMounted) {
          setFirebaseReady(false);
          setIsInitializing(false);
          const listId = localStorage.getItem("sharedListId");
          setSharedListId(listId);
        }
        return;
      }

      if (isMounted) {
        setFirebaseReady(true);
        const listId = localStorage.getItem("sharedListId");
        setSharedListId(listId);

        if (listId) {
          const localItems = storage.get<Item[]>("ITEMS", []);
          const localBaseList = storage.get<BaseItem[]>("BASE_LIST", []);
          const migrationCompleted = storage.get<boolean>(`MIGRATION_COMPLETE_${listId}`, false);
          const hasLocalData =
            (localItems.length > 0 || localBaseList.length > 0) &&
            !migrationCompleted;

          if (hasLocalData && isMounted) {
            setMigrationData({ items: localItems, baseList: localBaseList, hasData: true });
          }
        }
      }

      if (isMounted) setIsInitializing(false);
    };

    initializeListId().catch((err) => {
      console.error("Erro na inicialização:", err);
      if (isMounted) {
        setFirebaseReady(false);
        setIsInitializing(false);
      }
    });

    return () => { isMounted = false; };
  }, []);

  // ── Monitorar autenticação e atualizar ownerId ────
  useEffect(() => {
    let isMounted = true;

    if (!isFirebaseConfigured) {
      return;
    }

    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (isMounted) {
        setOwnerUid(user?.uid ?? null);
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // ── Operação: Migrar dados locais para a nuvem ────
  const migrateLocalData = useCallback(async () => {
    if (!sharedListId || !firebaseReady || !migrationData || !ownerUid) return;

    setIsMigrating(true);
    onMigrationStarted?.();
    try {
      await migrateLocalDataToList(sharedListId, ownerUid);
      setMigrationData(null);
      onMigrationComplete?.();
    } catch (error) {
      console.error("Erro na migração:", error);
      onMigrationError?.(error instanceof Error ? error.message : "Erro desconhecido");
      throw error;
    } finally {
      setIsMigrating(false);
    }
  }, [sharedListId, firebaseReady, migrationData, ownerUid, onMigrationStarted, onMigrationComplete, onMigrationError]);

  // ── Operação: Pular migração ────
  const skipMigration = useCallback(() => {
    if (!sharedListId) return;
    storage.set(`MIGRATION_COMPLETE_${sharedListId}`, true);
    setMigrationData(null);
    onMigrationSkipped?.();
  }, [sharedListId, onMigrationSkipped]);

  // ── Operação: Criar nova sala ────
  const createRoom = useCallback(async (): Promise<string> => {
    if (!firebaseReady) {
      const listId = generateListId();
      localStorage.setItem("sharedListId", listId);
      setSharedListId(listId);
      setMigrationData(null);
      onRoomCreated?.(listId);
      return listId;
    }

    if (!ownerUid) {
      throw new Error("Usuário não autenticado");
    }

    const listId = generateListId();

    const localItems = storage.get<Item[]>("ITEMS", []);
    const localBaseList = storage.get<BaseItem[]>("BASE_LIST", []);
    const hasLocalData = localItems.length > 0 || localBaseList.length > 0;

    if (hasLocalData) {
      setIsMigrating(true);
      onMigrationStarted?.();
      try {
        await migrateLocalDataToList(listId, ownerUid);
        onMigrationComplete?.();
      } catch (error) {
        console.error("Erro na migração:", error);
        setIsMigrating(false);
        onMigrationError?.(error instanceof Error ? error.message : "Erro desconhecido");
        throw error;
      } finally {
        setIsMigrating(false);
      }
    } else {
      await setDoc(salaDoc(listId), {
        createdAt: serverTimestamp(),
        customCategories: {},
        ownerId: ownerUid,
      });
    }

    localStorage.setItem("sharedListId", listId);
    setSharedListId(listId);
    setMigrationData(null);
    onRoomCreated?.(listId);
    return listId;
  }, [firebaseReady, ownerUid, onRoomCreated, onMigrationStarted, onMigrationComplete, onMigrationError]);

  // ── Operação: Entrar em sala existente ────
  const joinRoom = useCallback(
    async (listId: string): Promise<string> => {
      if (!firebaseReady) {
        const trimmed = listId.trim().toUpperCase();
        if (!trimmed) throw new Error("Código inválido");
        localStorage.setItem("sharedListId", trimmed);
        setSharedListId(trimmed);
        setMigrationData(null);
        onRoomJoined?.(trimmed);
        return trimmed;
      }

      const trimmed = listId.trim().toUpperCase();
      if (!trimmed) throw new Error("Código inválido");

      const TIMEOUT_MS = 8000;
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("TIMEOUT_ERROR")), TIMEOUT_MS)
      );

      try {
        const snap = await Promise.race([
          getDoc(salaDoc(trimmed)),
          timeoutPromise,
        ]);

        if (!snap.exists()) {
          throw new Error("Lista não encontrada");
        }

        localStorage.setItem("sharedListId", trimmed);
        setSharedListId(trimmed);
        setMigrationData(null);
        onRoomJoined?.(trimmed);
        return trimmed;
      } catch (err) {
        if (err instanceof Error && err.message === "TIMEOUT_ERROR") {
          throw new Error("Conexão lenta. Tente novamente.");
        }
        throw err;
      }
    },
    [firebaseReady, onRoomJoined],
  );

  // ── Operação: Sair da sala ────
  const leaveRoom = useCallback(() => {
    localStorage.removeItem("sharedListId");
    setSharedListId(null);
    setMigrationData(null);
    onRoomLeft?.();
  }, [onRoomLeft]);

  return {
    sharedListId,
    isInitializing,
    isMigrating,
    ownerId: ownerUid,
    migrationData,
    hasMigrationData: migrationData?.hasData === true,
    createRoom,
    joinRoom,
    leaveRoom,
    migrateLocalData,
    skipMigration,
  };
}
