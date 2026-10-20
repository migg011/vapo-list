import { useCallback, useRef, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/biblioteca/firebase";
import { COLECAO_SALAS } from "@/services/persistencia/caminhos";
import { cascadeDeleteRoom } from "@/services/roomCleanup.service";

export function useRoomOwnership(
  sharedListId: string | null,
  currentUserId: string | null,
  roomOwnerId: string | null,
) {
  const [isDeleting, setIsDeleting] = useState(false);
  const deletingRef = useRef(false);

  const isOwner = Boolean(currentUserId && roomOwnerId && currentUserId === roomOwnerId);

  const leaveRoom = useCallback(() => {
    localStorage.removeItem("sharedListId");
  }, []);

  const verifyOwnership = useCallback(async (): Promise<boolean> => {
    if (!sharedListId || !currentUserId) return false;
    try {
      if (!db) return false;
      const snap = await getDoc(doc(db, COLECAO_SALAS, sharedListId));
      if (!snap.exists()) return false;
      return snap.data().ownerId === currentUserId;
    } catch {
      return false;
    }
  }, [sharedListId, currentUserId]);

  const deleteRoom = useCallback(async (): Promise<boolean> => {
    if (!sharedListId || !currentUserId || deletingRef.current) return false;
    if (!isOwner) return false;

    const verified = await verifyOwnership();
    if (!verified) return false;

    deletingRef.current = true;
    setIsDeleting(true);

    try {
      const result = await cascadeDeleteRoom(sharedListId);
      if (!result.success) {
        console.error("[RoomOwnership] Delete failed:", result.error);
        return false;
      }
      localStorage.removeItem("sharedListId");
      return true;
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  }, [sharedListId, currentUserId, isOwner, verifyOwnership]);

  return {
    isOwner,
    isDeleting,
    leaveRoom,
    deleteRoom,
  };
}
