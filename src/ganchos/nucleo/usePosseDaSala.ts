import { useCallback, useRef, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/biblioteca/firebase";
import { COLECAO_SALAS } from "@/services/persistencia/caminhos";
import { cascadeDeleteRoom } from "@/services/roomCleanup.service";

export function usePosseDaSala(
  idDaSala: string | null,
  currentUserId: string | null,
  roomOwnerId: string | null,
) {
  const [estaApagando, setIsDeleting] = useState(false);
  const deletingRef = useRef(false);

  const ehDono = Boolean(currentUserId && roomOwnerId && currentUserId === roomOwnerId);

  const sairDaSala = useCallback(() => {
    localStorage.removeItem("sharedListId");
  }, []);

  const verifyOwnership = useCallback(async (): Promise<boolean> => {
    if (!idDaSala || !currentUserId) return false;
    try {
      if (!db) return false;
      const snap = await getDoc(doc(db, COLECAO_SALAS, idDaSala));
      if (!snap.exists()) return false;
      return snap.data().ownerId === currentUserId;
    } catch {
      return false;
    }
  }, [idDaSala, currentUserId]);

  const apagarSala = useCallback(async (): Promise<boolean> => {
    if (!idDaSala || !currentUserId || deletingRef.current) return false;
    if (!ehDono) return false;

    const verified = await verifyOwnership();
    if (!verified) return false;

    deletingRef.current = true;
    setIsDeleting(true);

    try {
      const result = await cascadeDeleteRoom(idDaSala);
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
  }, [idDaSala, currentUserId, ehDono, verifyOwnership]);

  return {
    ehDono,
    estaApagando,
    sairDaSala,
    apagarSala,
  };
}
