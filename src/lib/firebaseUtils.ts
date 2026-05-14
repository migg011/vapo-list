import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

export function touchRoom(listId: string): void {
  updateDoc(doc(db, "salas", listId), { lastActivity: serverTimestamp() }).catch(() => {});
}
