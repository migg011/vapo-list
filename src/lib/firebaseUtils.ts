import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { COLECAO_SALAS, caminhoDaSala } from "@/services/persistencia/caminhos";
import { recordWriteEvent } from "@/services/offline";

const TOUCH_THROTTLE_MS = 30_000;
const lastTouch = new Map<string, number>();

export function touchRoom(listId: string): void {
  if (!db) return;
  const now = Date.now();
  const last = lastTouch.get(listId);
  if (last && now - last < TOUCH_THROTTLE_MS) return;
  lastTouch.set(listId, now);

  const opId = `touch-${listId}-${Date.now()}`;
  const start = performance.now();
  updateDoc(doc(db, COLECAO_SALAS, listId), { lastActivity: serverTimestamp() })
    .then(() => {
      recordWriteEvent({ operationId: opId, path: caminhoDaSala(listId), operation: 'updateDoc', timestamp: Date.now(), status: 'succeeded', latencyMs: performance.now() - start });
    })
    .catch((err) => {
      recordWriteEvent({ operationId: opId, path: caminhoDaSala(listId), operation: 'updateDoc', timestamp: Date.now(), status: 'failed', error: String(err) });
    });
}

export function clearTouchCache(): void {
  lastTouch.clear();
}
