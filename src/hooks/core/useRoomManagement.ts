import { useCallback, useEffect, useState } from "react";
import { doc, setDoc, getDoc, serverTimestamp, collection } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";

interface UseRoomManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onRoomCreated?: (roomId: string) => void;
  onRoomJoined?: (roomId: string) => void;
  onRoomLeft?: () => void;
}

const generateListId = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const array = new Uint8Array(8);
  crypto.getRandomValues(array);
  let id = "";
  for (let i = 0; i < 8; i++) {
    id += alphabet[array[i] % alphabet.length];
  }
  return `${id.slice(0, 4)}-${id.slice(4, 8)}`;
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

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      try {
        const stored = localStorage.getItem("sharedListId");
        if (isMounted) {
          setSharedListId(stored ?? null);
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
    const ownerId = uid ?? auth?.currentUser?.uid;
    if (!ownerId) throw new Error("Autenticação necessária para criar lista");
    if (!db) throw new Error("Firebase não disponível");

    const listId = generateListId();
    const ownerName = displayName || "Sem nome";

    await setDoc(doc(db, "salas", listId), {
      ownerId,
      ownerName,
      createdAt: serverTimestamp(),
      lastActivity: serverTimestamp(),
      status: "active",
      customCategories: {},
    });

    // Add creator as first participant
    await setDoc(doc(db, "salas", listId, "participantes", ownerId), {
      uid: ownerId,
      name: ownerName,
      joinedAt: serverTimestamp(),
    });

    localStorage.setItem("sharedListId", listId);
    setSharedListId(listId);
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

    // Add joining user as participant
    const userId = auth?.currentUser?.uid;
    const userName = displayName || "Sem nome";
    if (userId) {
      await setDoc(doc(db, "salas", trimmed, "participantes", userId), {
        uid: userId,
        name: userName,
        joinedAt: serverTimestamp(),
      }).catch((err) => {
        console.error("[RoomManagement] Failed to add participant:", err);
      });
    }

    localStorage.setItem("sharedListId", trimmed);
    setSharedListId(trimmed);
    onRoomJoined?.(trimmed);
    return trimmed;
  }, [onRoomJoined, displayName]);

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
