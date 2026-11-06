import { funcionalidadeOfflineEstaAtiva } from './bandeirasDeFuncionalidade';
import { enfileirarEscrita } from './fila';
import { registrarEventoDeEscrita } from './metricas';
import { obterEstadoDaConexao } from './conexao';
import { difundirEscrita } from './difusao';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';
import type {
  DadosDeEscrita,
  EntradaDeLoteEnfileirada,
  PrioridadeDeOperacaoDeEscrita,
} from './tipos';

export type ResultadoDaEscritaNoFirestore =
  | { kind: 'direct' }
  | { kind: 'queued'; id: string }
  | { kind: 'error'; error: string };

interface BaseDaConfiguracaoDeEscrita {
  caminho: string;
  /** Escrita direta no Firestore; o callback recebe a fila como fallback. */
  escritaDireta: () => Promise<void>;
  prioridade?: PrioridadeDeOperacaoDeEscrita;
  chaveDeDeduplicacao?: string;
  grupoDeOrdenacao?: string;
  /** Decide se o erro deve ser enfileirado em vez de propagado. */
  deveEnfileirarNoErro?: (erro: unknown) => boolean;
}

interface EscritaDeLote extends BaseDaConfiguracaoDeEscrita {
  operacao: 'writeBatch';
  dados: EntradaDeLoteEnfileirada[];
}

interface EscritaDeDocumento extends BaseDaConfiguracaoDeEscrita {
  operacao: 'setDoc' | 'updateDoc';
  dados: Record<string, unknown>;
}

interface RemocaoDeDocumento extends BaseDaConfiguracaoDeEscrita {
  operacao: 'deleteDoc';
  dados?: null;
}

/**
 * Ponto único de escrita no Firestore.
 *
 * Toda escrita passa por aqui: tenta direto quando online, enfileira quando
 * offline, e a fila é reprocessada pelo agendador de reprodução. O payload é
 * discriminado pela operação — o lote exige a lista tipada, o que impede um
 * writeBatch de chegar à fila sem contrato.
 */
export type ConfiguracaoDeEscritaNoFirestore =
  | EscritaDeLote
  | EscritaDeDocumento
  | RemocaoDeDocumento;

let activeWriteCount = 0;
const writeStateListeners = new Set<() => void>();

function notifyWriteState(): void {
  for (const listener of writeStateListeners) {
    try {
      listener();
    } catch (error) {
      registrarDegradacao({ modulo: 'FirestoreWrite', mensagem: 'Falha ao notificar o estado da gravação.', causa: error });
    }
  }
}

function isPermanentWriteFailure(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  return ['permission-denied', 'unauthenticated', 'invalid-argument', 'not-found', 'already-exists']
    .includes(String(error.code).replace(/^firestore\//, ''));
}

export function getActiveWriteCount(): number {
  return activeWriteCount;
}

export function onWriteStateChanged(listener: () => void): () => void {
  writeStateListeners.add(listener);
  return () => { writeStateListeners.delete(listener); };
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (event) => {
    if (activeWriteCount === 0) return;
    event.preventDefault();
    event.returnValue = true;
  });
}

export async function escreverNoFirestore(
  configuracao: ConfiguracaoDeEscritaNoFirestore,
): Promise<ResultadoDaEscritaNoFirestore> {
  activeWriteCount++;
  notifyWriteState();
  try {
    return await performFirestoreWrite(configuracao);
  } finally {
    activeWriteCount--;
    notifyWriteState();
  }
}

async function performFirestoreWrite(
  configuracao: ConfiguracaoDeEscritaNoFirestore,
): Promise<ResultadoDaEscritaNoFirestore> {
  const {
    caminho,
    operacao,
    escritaDireta,
    prioridade,
    chaveDeDeduplicacao,
    grupoDeOrdenacao,
    deveEnfileirarNoErro,
  } = configuracao;
  const dados: DadosDeEscrita =
    configuracao.operacao === 'deleteDoc' ? null : configuracao.dados;

  const inicio = performance.now();
  const opcoesDaFila = { priority: prioridade, deduplicationKey: chaveDeDeduplicacao, orderingGroup: grupoDeOrdenacao };

  if (!funcionalidadeOfflineEstaAtiva('HABILITAR_FILA_OFFLINE')) {
    try {
      await escritaDireta();
      registrarEventoDeEscrita({ operationId: `direct-${Date.now()}`, path: caminho, operation: operacao, timestamp: Date.now(), status: 'succeeded', latencyMs: performance.now() - inicio });
      difundirEscrita({ type: 'committed', path: caminho, deduplicationKey: chaveDeDeduplicacao, timestamp: Date.now() });
      return { kind: 'direct' };
    } catch (erro) {
      registrarEventoDeEscrita({ operationId: `direct-${Date.now()}`, path: caminho, operation: operacao, timestamp: Date.now(), status: 'failed', error: String(erro), latencyMs: performance.now() - inicio });
      return { kind: 'error', error: String(erro) };
    }
  }

  const conexao = obterEstadoDaConexao();
  const deveTentarDireto = conexao.estaOnline && conexao.firestoreReachable;

  if (deveTentarDireto) {
    try {
      await escritaDireta();
      registrarEventoDeEscrita({ operationId: `direct-${Date.now()}`, path: caminho, operation: operacao, timestamp: Date.now(), status: 'succeeded', latencyMs: performance.now() - inicio });
      difundirEscrita({ type: 'committed', path: caminho, deduplicationKey: chaveDeDeduplicacao, timestamp: Date.now() });

      // O SDK só resolve após confirmar no servidor. Reenfileirar esse
      // sucesso repetia incrementos e restaurava o status da criação antiga.
      return { kind: 'direct' };
    } catch (erro) {
      if (isPermanentWriteFailure(erro) || (deveEnfileirarNoErro && !deveEnfileirarNoErro(erro))) {
        registrarEventoDeEscrita({ operationId: `direct-${Date.now()}`, path: caminho, operation: operacao, timestamp: Date.now(), status: 'failed', error: String(erro), latencyMs: performance.now() - inicio });
        return { kind: 'error', error: String(erro) };
      }
    }
  }

  const id = await enfileirarEscrita(caminho, operacao, dados, opcoesDaFila);
  registrarEventoDeEscrita({ operationId: id, path: caminho, operation: operacao, timestamp: Date.now(), status: 'submitted', latencyMs: performance.now() - inicio });
  difundirEscrita({ type: 'enqueued', path: caminho, deduplicationKey: chaveDeDeduplicacao, timestamp: Date.now() });
  return { kind: 'queued', id };
}
