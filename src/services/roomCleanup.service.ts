import { collection, doc, getDocs, writeBatch, deleteDoc } from "firebase/firestore";
import { db } from "@/biblioteca/firebase";
import { COLECAO_SALAS, segmentosDaSubcolecao, SUBCOLECAO_ITENS, SUBCOLECAO_HISTORICO } from "@/services/persistencia/caminhos";

const SUBCOLLECTIONS = [SUBCOLECAO_ITENS, SUBCOLECAO_HISTORICO] as const;

const LIMITE_DE_LOTE = 500;

async function deleteSubcollectionInBatches(
  listId: string,
  subCol: string,
): Promise<void> {
  if (!db) throw new Error('Firestore nao inicializado');
  while (true) {
    const snap = await getDocs(
      collection(db, ...segmentosDaSubcolecao(listId, subCol)),
    );
    if (snap.empty) return;

    const batch = writeBatch(db);
    let count = 0;

    for (const docSnap of snap.docs) {
      if (count >= LIMITE_DE_LOTE) break;
      batch.delete(docSnap.ref);
      count++;
    }

    await batch.commit();

    if (count < LIMITE_DE_LOTE) return;
  }
}

export interface CascadeDeleteResult {
  success: boolean;
  error?: string;
}

export function cascadeDeleteRoom(listId: string): Promise<CascadeDeleteResult> {
  return (async () => {
    try {
      if (!db) throw new Error('Firestore nao inicializado');
      for (const subCol of SUBCOLLECTIONS) {
        await deleteSubcollectionInBatches(listId, subCol);
      }

      await deleteDoc(doc(db, COLECAO_SALAS, listId));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro desconhecido ao excluir sala";
      console.error("[RoomCleanup] Cascade delete failed:", message, err);
      return { success: false, error: message };
    }
  })();
}
