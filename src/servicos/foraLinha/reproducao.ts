import { doc, updateDoc, setDoc, deleteDoc, writeBatch } from '@/servicos/persistencia/firestore';
import { db } from '@/biblioteca/firebase';
import { funcionalidadeOfflineEstaAtiva } from './bandeirasDeFuncionalidade';
import { obterEstadoDaConexao } from './conexao';
import { registrarEventoDeEscrita } from './metricas';
import { difundirEscrita } from './difusao';
import { desenfileirarProxima, concluirEscrita, falharEscrita, obterQuantidadeDePendentes, configurarCoordenacaoEntreAbas } from './fila';
import { reprocessarParaPendente, obterEstatisticasDaFila, removerEscritasMortasMaisAntigasQue, contarEscritasMortas } from './armazenamento';
import { desserializarParaFirestore } from './serializador';
import { detectarEReconciliar, definirEstadoDeSincronizacao } from './reconciliacao';
import type { EntradaDeLoteEnfileirada, OperacaoDeEscrita } from './tipos';
import type { ResultadoDaReconciliacao } from './reconciliacao';
import { calcularHashDeIntegridade } from './integridade';
import { ErroDeValidacao } from '@/servicos/erros/erros';
import { LIMITE_DE_OPERACOES_POR_LOTE } from '@/servicos/persistencia/limites';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';

let running = false;
let pollingTimer: ReturnType<typeof setTimeout> | null = null;
const POLL_INTERVAL_MS = 3000;
const MAX_CONCURRENT = 5;
const DEAD_LETTER_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

/**
 * Valida o lote lido da fila — o IndexedDB é entrada externa, então o payload
 * é conferido antes de virar writeBatch. Sem isso, uma entrada malformada era
 * ignorada em silêncio (ou aplicada pela metade) no replay.
 */
export function validarEntradasDeLote(dados: unknown): EntradaDeLoteEnfileirada[] {
  if (!Array.isArray(dados)) {
    throw new ErroDeValidacao('O lote enfileirado não é uma lista de operações.');
  }
  return dados.map((entrada, indice) => {
    if (typeof entrada !== 'object' || entrada === null) {
      throw new ErroDeValidacao(`A entrada ${indice} do lote não é um objeto.`);
    }
    const { type, path, data } = entrada as Record<string, unknown>;
    if (type !== 'set' && type !== 'update' && type !== 'delete') {
      throw new ErroDeValidacao(`A entrada ${indice} do lote tem um tipo de operação inválido.`);
    }
    if (typeof path !== 'string' || path.length === 0) {
      throw new ErroDeValidacao(`A entrada ${indice} do lote não tem caminho.`);
    }
    if (data !== undefined && (typeof data !== 'object' || data === null || Array.isArray(data))) {
      throw new ErroDeValidacao(`Os dados da entrada ${indice} do lote não são um mapa de campos.`);
    }
    return { type, path, data: data as Record<string, unknown> | undefined };
  });
}

async function commitBatchChunked(entries: EntradaDeLoteEnfileirada[]): Promise<void> {
  if (!db) return;
  for (let i = 0; i < entries.length; i += LIMITE_DE_OPERACOES_POR_LOTE) {
    const chunk = entries.slice(i, i + LIMITE_DE_OPERACOES_POR_LOTE);
    const batch = writeBatch(db);
    for (const entry of chunk) {
      const segments = parsePath(entry.path);
      const ref = doc(db, segments[0], ...segments.slice(1));
      const entryData = entry.data ? desserializarParaFirestore(entry.data) : undefined;
      if (entry.type === 'set') batch.set(ref, entryData as Record<string, unknown>);
      else if (entry.type === 'update') batch.update(ref, entryData as Record<string, import('firebase/firestore').FieldValue>);
      else if (entry.type === 'delete') batch.delete(ref);
    }
    await batch.commit();
  }
}

export function aReproducaoEstaRodando(): boolean {
  return running;
}

export async function iniciarAgendadorDeReproducao(): Promise<void> {
  if (running || !funcionalidadeOfflineEstaAtiva('HABILITAR_AGENDADOR_DE_REPRODUCAO')) return;
  running = true;

  const resetCount = await reprocessarParaPendente();
  if (resetCount > 0) {
    const stats = await obterEstatisticasDaFila();
    registrarEventoDeEscrita({
      operationId: `startup-reset-${Date.now()}`,
      path: '',
      operation: 'updateDoc',
      timestamp: Date.now(),
      status: 'retried',
      error: `reset_${resetCount}_orphaned_processing_pending_${stats.pending}`,
    });
  }

  configurarCoordenacaoEntreAbas();
  poll();
}

export function pararAgendadorDeReproducao(): void {
  running = false;
  if (pollingTimer !== null) {
    clearTimeout(pollingTimer);
    pollingTimer = null;
  }
}

function poll(): void {
  if (!running) return;
  pollingTimer = setTimeout(async () => {
    if (!running) return;
    try {
      await drainQueue();
    } catch (erro) {
      // O agendador continua: a fila é drenada de novo no próximo ciclo.
      registrarDegradacao({
        modulo: 'Agendador',
        mensagem: 'Falha ao drenar a fila; o agendador tenta de novo no próximo ciclo.',
        causa: erro,
        chave: 'drenagem',
      });
    }
    poll();
  }, POLL_INTERVAL_MS);
}

async function drainQueue(): Promise<void> {
  const conn = obterEstadoDaConexao();
  if (!conn.estaOnline || !conn.firestoreReachable) return;

  const pending = await obterQuantidadeDePendentes();
  if (pending === 0) return;

  const deadRemoved = await removerEscritasMortasMaisAntigasQue(DEAD_LETTER_TTL_MS);
  if (deadRemoved > 0) {
    const remainingDead = await contarEscritasMortas();
    registrarEventoDeEscrita({
      operationId: `dead-ttl-${Date.now()}`,
      path: '',
      operation: 'deleteDoc',
      timestamp: Date.now(),
      status: 'succeeded',
      error: `ttl_removed_${deadRemoved}_remaining_${remainingDead}`,
    });
  }

  const toProcess = Math.min(pending, MAX_CONCURRENT);
  const ops: OperacaoDeEscrita[] = [];
  for (let i = 0; i < toProcess; i++) {
    const op = await desenfileirarProxima();
    if (op) ops.push(op);
  }

  const byPath = new Map<string, OperacaoDeEscrita[]>();
  for (const op of ops) {
    const existing = byPath.get(op.path);
    if (existing) existing.push(op);
    else byPath.set(op.path, [op]);
  }

  await Promise.allSettled(
    Array.from(byPath.values()).map(async (chain) => {
      for (const op of chain) {
        await replayOperation(op);
      }
    }),
  );
}

async function replayOperation(op: OperacaoDeEscrita): Promise<void> {
  try {
    // Verificação de integridade: verifica o hash SHA-256 antes de processar
    if (op.dataIntegrityHash) {
      const rawData = op.data as Record<string, unknown> | undefined;
      const av = rawData?.authorityVersion as number | undefined;
      const expectedHash = await calcularHashDeIntegridade(op.data, op.id, op.path, av);
      if (expectedHash !== op.dataIntegrityHash) {
        const errorMsg = `integrity_mismatch:stored=${op.dataIntegrityHash}!=computed=${expectedHash}`;
        registrarEventoDeEscrita({
          operationId: op.id,
          path: op.path,
          operation: op.operation,
          timestamp: Date.now(),
          status: 'failed',
          error: errorMsg,
        });
        definirEstadoDeSincronizacao(op.path, 'divergent');
        await falharEscrita(op.id, errorMsg);
        return;
      }
    }

    const entradasDoLote =
      op.operation === 'writeBatch' ? validarEntradasDeLote(op.data) : [];

    if (funcionalidadeOfflineEstaAtiva('HABILITAR_RECONCILIACAO') && op.operation === 'writeBatch') {
      const entries = entradasDoLote;
      const results = await Promise.all(entries.map(entry => {
        const fields = entry.data ? Object.keys(entry.data) : [];
        const av = entry.data?.authorityVersion as number | undefined;
        return detectarEReconciliar(entry.path, op.createdAt, fields, entry.type === 'delete', av);
      }));

      const filtered: Array<{ entry: typeof entries[number]; result: ResultadoDaReconciliacao }> = [];
      for (let i = 0; i < entries.length; i++) {
        if (results[i].action !== 'skip') {
          filtered.push({ entry: entries[i], result: results[i] });
        }
      }

      if (filtered.length === 0) {
        definirEstadoDeSincronizacao(op.path, 'reconciled');
        await concluirEscrita(op.id);
        return;
      }

      await commitBatchChunked(filtered.map(f => f.entry));
      definirEstadoDeSincronizacao(op.path, 'synced');
      difundirEscrita({ type: 'committed', path: op.path, deduplicationKey: op.deduplicationKey, timestamp: Date.now() });
      await concluirEscrita(op.id);
      return;
    }

    const data = op.data ? desserializarParaFirestore(op.data as Record<string, unknown>) : undefined;

    if (funcionalidadeOfflineEstaAtiva('HABILITAR_RECONCILIACAO')) {
      const rawData = op.data as Record<string, unknown> | undefined;
      const fields = rawData ? Object.keys(rawData) : [];
      const queuedAv = rawData?.authorityVersion as number | undefined;
      const result = await detectarEReconciliar(op.path, op.createdAt, fields, op.operation === 'deleteDoc', queuedAv);

      if (result.action === 'skip') {
        definirEstadoDeSincronizacao(op.path, 'reconciled');
        await concluirEscrita(op.id);
        return;
      }
    }

    switch (op.operation) {
      case 'setDoc': {
        if (!db) throw new Error('Firestore não inicializado');
        const segments = parsePath(op.path);
        const ref = doc(db, segments[0], ...segments.slice(1));
        await setDoc(ref, data as Record<string, unknown>, { merge: true });
        break;
      }
      case 'updateDoc': {
        if (!db) throw new Error('Firestore não inicializado');
        const segments = parsePath(op.path);
        const ref = doc(db, segments[0], ...segments.slice(1));
        await updateDoc(ref, data as Record<string, import('firebase/firestore').FieldValue>);
        break;
      }
      case 'deleteDoc': {
        if (!db) throw new Error('Firestore não inicializado');
        const segments = parsePath(op.path);
        const ref = doc(db, segments[0], ...segments.slice(1));
        await deleteDoc(ref);
        break;
      }
      case 'writeBatch': {
        await commitBatchChunked(entradasDoLote);
        break;
      }
    }
    definirEstadoDeSincronizacao(op.path, 'synced');
    difundirEscrita({ type: 'committed', path: op.path, deduplicationKey: op.deduplicationKey, timestamp: Date.now() });
    await concluirEscrita(op.id);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    definirEstadoDeSincronizacao(op.path, 'divergent');
    await falharEscrita(op.id, errorMessage);
  }
}

function parsePath(fullPath: string): string[] {
  return fullPath.split('/').filter(Boolean);
}
