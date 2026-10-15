import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { COLECAO_SALAS } from '@/services/persistencia/caminhos';
import type { ConnectionState } from './types';

const state: ConnectionState = {
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  lastOnlineAt: null,
  lastOfflineAt: null,
  firestoreReachable: true,
  lastProbeAt: null,
  probeLatencyMs: null,
};

type Listener = (state: ConnectionState) => void;
const listeners = new Set<Listener>();

function notify(): void {
  for (const fn of listeners) {
    try { fn({ ...state }); } catch { /* listener error */ }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    state.isOnline = true;
    state.lastOnlineAt = Date.now();
    notify();
    probeFirestore();
  });

  window.addEventListener('offline', () => {
    state.isOnline = false;
    state.lastOfflineAt = Date.now();
    state.firestoreReachable = false;
    notify();
  });
}

async function probeFirestore(): Promise<void> {
  if (!db) return;
  try {
    const start = performance.now();
    await getDoc(doc(db, COLECAO_SALAS, '__probe__'));
    state.probeLatencyMs = performance.now() - start;
    state.firestoreReachable = true;
    state.lastProbeAt = Date.now();
  } catch {
    state.firestoreReachable = false;
    state.lastProbeAt = Date.now();
    state.probeLatencyMs = null;
  }
}

export function getConnectionState(): Readonly<ConnectionState> {
  return { ...state };
}

export function isFirestoreReachable(): boolean {
  return state.isOnline && state.firestoreReachable;
}

export function onConnectionChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function probeConnection(): Promise<void> {
  return probeFirestore();
}
