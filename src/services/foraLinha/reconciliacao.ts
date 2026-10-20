import { doc, getDoc, type DocumentData } from 'firebase/firestore';
import { db } from '@/biblioteca/firebase';
import { paraMillisDeEpoch, type CarimboDeTempoCompativel } from '@/utilitarios/tempo';
import { registrarEventoDeEscrita } from './metricas';

export type EstadoDeSincronizacao = 'synced' | 'pending' | 'divergent' | 'reconciled';

export interface InformacaoDeConflito {
  kind: 'no_conflict' | 'compatible' | 'conflict';
  fields?: string[];
  serverUpdatedAt?: number;
  queuedAt?: number;
}

export interface ResultadoDaReconciliacao {
  action: 'write' | 'skip' | 'merge';
  reason: string;
  conflict: InformacaoDeConflito;
}

const syncStates = new Map<string, EstadoDeSincronizacao>();
const conflictCounts = { total: 0, resolved: 0, lww: 0 };

export function obterEstadoDeSincronizacao(path: string): EstadoDeSincronizacao {
  return syncStates.get(path) ?? 'synced';
}

export function definirEstadoDeSincronizacao(path: string, state: EstadoDeSincronizacao): void {
  syncStates.set(path, state);
}

export function limparEstadoDeSincronizacao(path: string): void {
  syncStates.delete(path);
}

export function obterMetricasDeConflito(): { total: number; resolved: number; lww: number } {
  return { ...conflictCounts };
}

export function limparMetricasDeConflito(): void {
  conflictCounts.total = 0;
  conflictCounts.resolved = 0;
  conflictCounts.lww = 0;
}

export async function detectarEReconciliar(
  path: string,
  queuedAt: number,
  queuedFields: string[],
  isDeleteOperation: boolean,
  queuedAuthorityVersion?: number,
): Promise<ResultadoDaReconciliacao> {
  const start = performance.now();

  try {
    if (!db) {
      definirEstadoDeSincronizacao(path, 'divergent');
      return { action: 'write', reason: 'firestore_not_initialized', conflict: { kind: 'no_conflict' } };
    }
    const segments = path.split('/').filter(Boolean);
    const ref = doc(db, segments[0], ...segments.slice(1));
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      if (isDeleteOperation) {
        definirEstadoDeSincronizacao(path, 'reconciled');
        return { action: 'skip', reason: 'document_already_deleted', conflict: { kind: 'no_conflict' } };
      }
      definirEstadoDeSincronizacao(path, 'divergent');
      conflictCounts.total++;
      return { action: 'write', reason: 'document_created_while_offline', conflict: { kind: 'compatible' } };
    }

    const serverData = snap.data() as DocumentData;
    const serverAuthorityVersion = (serverData.authorityVersion as number | undefined) ?? 0;
    if (queuedAuthorityVersion !== undefined && queuedAuthorityVersion <= serverAuthorityVersion) {
      definirEstadoDeSincronizacao(path, 'reconciled');
      conflictCounts.total++;
      return { action: 'skip', reason: `authorityVersion_stale:queued=${queuedAuthorityVersion}<=server=${serverAuthorityVersion}`, conflict: { kind: 'no_conflict' } };
    }

    // Leitura de DOCUMENTO do servidor: heterogeneidade inerente (Timestamp,
    // number, Date, POJO {seconds,nanoseconds}) → normalização única via
    // paraMillisDeEpoch, com precisão total e sem exceções.
    const serverUpdatedAt = paraMillisDeEpoch(serverData.updatedAt as CarimboDeTempoCompativel) ?? 0;
    const timeDiff = serverUpdatedAt > queuedAt;

    if (!timeDiff) {
      definirEstadoDeSincronizacao(path, 'synced');
      return { action: 'write', reason: 'no_conflict', conflict: { kind: 'no_conflict', serverUpdatedAt, queuedAt } };
    }

    const serverFields = Object.keys(serverData);
    const conflictingFields = queuedFields.filter(f => serverFields.includes(f));

    if (conflictingFields.length === 0) {
      conflictCounts.total++;
      conflictCounts.resolved++;
      definirEstadoDeSincronizacao(path, 'reconciled');
      return { action: 'write', reason: 'field_compatible_no_overlap', conflict: { kind: 'compatible', fields: queuedFields, serverUpdatedAt, queuedAt } };
    }

    conflictCounts.total++;
    conflictCounts.lww++;
    definirEstadoDeSincronizacao(path, 'divergent');

    registrarEventoDeEscrita({
      operationId: `conflict-${path}-${Date.now()}`,
      path,
      operation: 'updateDoc',
      timestamp: Date.now(),
      status: 'retried',
      error: `conflict:${conflictingFields.join(',')}`,
      latencyMs: performance.now() - start,
    });

    return {
      action: 'write',
      reason: `lww_conflict:${conflictingFields.join(',')}`,
      conflict: { kind: 'conflict', fields: conflictingFields, serverUpdatedAt, queuedAt },
    };
  } catch {
    definirEstadoDeSincronizacao(path, 'divergent');
    return { action: 'write', reason: 'probe_error_proceeding', conflict: { kind: 'no_conflict' } };
  }
}
