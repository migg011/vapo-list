import { useCallback, useEffect, useRef, useState } from "react";
import { doc, setDoc, getDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db, auth } from "../../lib/firebase";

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

export function useRoomManagement(
  uid: string | null,
  displayName: string | null,
  options?: UseRoomManagementOptions,
): {
  sharedListId: string | null;
  isInitializing: boolean;
  currentUserId: string | null;
  createRoom: () => Promise<string>;
  joinRoom: (listId: string) => Promise<string>;
  leaveRoom: () => void;
} {
  const { onRoomCreated, onRoomJoined, onRoomLeft } = options || {};
  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const isNewRoomRef = useRef(false);

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      try {
        let listId = localStorage.getItem("sharedListId");
        const isNew = !listId;
        if (isNew) {
          listId = generateListId();
          localStorage.setItem("sharedListId", listId);
        }
        if (isMounted) {
          setSharedListId(listId);
          isNewRoomRef.current = isNew;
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

  useEffect(() => {
    if (!sharedListId || !db || !isNewRoomRef.current) return;
    if (uid && displayName) {
      setDoc(doc(db, "salas", sharedListId), {
        ownerId: uid,
        ownerName: displayName,
        createdAt: serverTimestamp(),
        lastActivity: serverTimestamp(),
        status: "active",
        customCategories: {},
      }).catch((err) => console.warn("[Room] Create error:", err));
    } else {
      setDoc(doc(db, "salas", sharedListId), {
        createdAt: serverTimestamp(),
        lastActivity: serverTimestamp(),
        status: "active",
        customCategories: {},
      }).catch((err) => console.warn("[Room] Create error:", err));
    }
  }, [sharedListId, uid, displayName]);

  useEffect(() => {
    if (!sharedListId || !uid || !displayName || !isNewRoomRef.current) return;
    getDoc(doc(db, "salas", sharedListId)).then((snap) => {
      if (snap.exists() && !snap.data().ownerId) {
        updateDoc(doc(db, "salas", sharedListId), {
          ownerId: uid,
          ownerName: displayName,
        }).catch(() => {});
      }
    }).catch(() => {});
  }, [uid, displayName, sharedListId]);

  const createRoom = useCallback(async (): Promise<string> => {
    const listId = generateListId();
    localStorage.setItem("sharedListId", listId);
    setSharedListId(listId);
    if (db) {
      await setDoc(doc(db, "salas", listId), {
        ownerId: uid,
        ownerName: displayName,
        createdAt: serverTimestamp(),
        lastActivity: serverTimestamp(),
        status: "active",
        customCategories: {},
      }).catch(() => {});
    }
    onRoomCreated?.(listId);
    return listId;
  }, [uid, displayName, onRoomCreated]);

  const joinRoom = useCallback(async (listId: string): Promise<string> => {
    const trimmed = listId.trim().toUpperCase();
    if (!trimmed) throw new Error("Código inválido");
    if (!db) throw new Error("Firebase não disponível");
    const snap = await getDoc(doc(db, "salas", trimmed));
    if (!snap.exists()) throw new Error("Lista não encontrada");
    const data = snap.data();
    if (data.status === "deleted") throw new Error("Lista não encontrada");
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

  return {
    sharedListId,
    isInitializing,
    currentUserId: auth?.currentUser?.uid ?? null,
    createRoom,
    joinRoom,
    leaveRoom,
  };
}
