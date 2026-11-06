import { doc, getDocFromServer, disableNetwork, enableNetwork } from '@/servicos/persistencia/firestore';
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
    if (db) {
      disableNetwork(db).catch((error) => {
        registrarDegradacao({ modulo: 'Connection', mensagem: 'Falha ao suspender a conexão do Firestore.', causa: error });
      });
    }
  });
}

async function probeFirestore(): Promise<void> {
  if (!db) return;
  try {
    // O transporte pode estar aguardando o recuo da última tentativa.
    // Retomar a rede explicitamente permite reproduzir a fila na reconexão.
    await enableNetwork(db);
    const start = performance.now();
    await getDocFromServer(doc(db, COLECAO_SALAS, 'PROBE-NETWORK'));
    state.probeLatencyMs = performance.now() - start;
    state.firestoreReachable = true;
    state.lastProbeAt = Date.now();
  } catch (error) {
    // A sala de diagnóstico é privada. Uma recusa de permissão confirma
    // que o servidor respondeu, sem conceder acesso ao documento.
    state.firestoreReachable = typeof error === 'object' && error !== null &&
      'code' in error && error.code === 'permission-denied';
    if (!state.firestoreReachable) {
      registrarDegradacao({ modulo: 'Connection', mensagem: 'Falha ao verificar conexão com o Firestore.', causa: error });
    }
    state.lastProbeAt = Date.now();
    state.probeLatencyMs = null;
  } finally {
    notify();
  }
}

export function obterEstadoDaConexao(): Readonly<EstadoDaConexao> {
  return { ...state };
}

export function aoMudarDeConexao(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
