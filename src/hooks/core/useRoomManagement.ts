import { useCallback, useEffect, useState } from "react";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { signInAnonymously } from "firebase/auth";
import { db, auth, isFirebaseConfigured } from "../../lib/firebase";

interface UseRoomManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onRoomCreated?: (roomId: string) => void;
  onRoomJoined?: (roomId: string) => void;
  onRoomLeft?: () => void;
}

const generateListId = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let part1 = "", part2 = "";
  for (let i = 0; i < 4; i++) { part1 += alphabet[Math.floor(Math.random() * alphabet.length)]; part2 += alphabet[Math.floor(Math.random() * alphabet.length)]; }
  return `${part1}-${part2}`;
};

export function useRoomManagement(options?: UseRoomManagementOptions): {
  sharedListId: string | null;
  isInitializing: boolean;
  ownerId: string | null;
  createRoom: () => Promise<string>;
  joinRoom: (listId: string) => Promise<string>;
  leaveRoom: () => void;
} {
  const { onRoomCreated, onRoomJoined, onRoomLeft } = options || {};
  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      try {
        let listId = localStorage.getItem("sharedListId");
        const isNew = !listId;
        if (isNew) { listId = generateListId(); localStorage.setItem("sharedListId", listId); }
        if (isMounted) setSharedListId(listId);

        if (db && auth && isNew) {
          await setDoc(doc(db, "salas", listId), {
            createdAt: serverTimestamp(),
            customCategories: {},
          });
        }
      } catch (err) {
        console.warn("[Room] Init error:", err);
      } finally {
        if (isMounted) setIsInitializing(false);
      }
    };

    init();
    return () => { isMounted = false; };
  }, []);

  const createRoom = useCallback(async (): Promise<string> => {
    const listId = generateListId();
    localStorage.setItem("sharedListId", listId);
    setSharedListId(listId);
    if (db) {
      await setDoc(doc(db, "salas", listId), { createdAt: serverTimestamp(), customCategories: {} }).catch(() => {});
    }
    onRoomCreated?.(listId);
    return listId;
  }, [onRoomCreated]);

  const joinRoom = useCallback(async (listId: string): Promise<string> => {
    const trimmed = listId.trim().toUpperCase();
    if (!trimmed) throw new Error("Código inválido");
    if (!db) throw new Error("Firebase não disponível");
    const snap = await getDoc(doc(db, "salas", trimmed));
    if (!snap.exists()) throw new Error("Lista não encontrada");
    localStorage.setItem("sharedListId", trimmed);
    setSharedListId(trimmed);
    onRoomJoined?.(trimmed);
    return trimmed;
  }, [onRoomJoined]);

  const leaveRoom = useCallback(() => {
    localStorage.removeItem("sharedListId");
    setSharedListId(null);
    onRoomLeft?.();
  }, [onRoomLeft]);

  return { sharedListId, isInitializing, ownerId: auth?.currentUser?.uid ?? null, createRoom, joinRoom, leaveRoom };
}