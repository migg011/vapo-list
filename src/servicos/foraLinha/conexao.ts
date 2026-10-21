import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/biblioteca/firebase';
import { COLECAO_SALAS } from '@/servicos/persistencia/caminhos';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';
import type { EstadoDaConexao } from './tipos';

const state: EstadoDaConexao = {
  estaOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  lastOnlineAt: null,
  lastOfflineAt: null,
  firestoreReachable: true,
  lastProbeAt: null,
  probeLatencyMs: null,
};

type Listener = (state: EstadoDaConexao) => void;
const listeners = new Set<Listener>();

function notify(): void {
  for (const fn of listeners) {
    try {
      fn({ ...state });
    } catch (erro) {
      // Um listener que falha não pode derrubar os demais.
      registrarDegradacao({
        modulo: 'Conexao',
        mensagem: 'Um listener de conexão falhou; os demais foram notificados.',
        causa: erro,
      });
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    state.estaOnline = true;
    state.lastOnlineAt = Date.now();
    notify();
    probeFirestore();
  });

  window.addEventListener('offline', () => {
    state.estaOnline = false;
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

export function obterEstadoDaConexao(): Readonly<EstadoDaConexao> {
  return { ...state };
}

export function firestoreEstaAcessivel(): boolean {
  return state.estaOnline && state.firestoreReachable;
}

export function aoMudarDeConexao(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function verificarConexao(): Promise<void> {
  return probeFirestore();
}
