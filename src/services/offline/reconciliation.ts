import { doc, getDoc, type DocumentData } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toEpochMillis, type TimestampLike } from '@/utils/date';
import { recordWriteEvent } from './metrics';

export type SyncState = 'synced' | 'pending' | 'divergent' | 'reconciled';

export interface ConflictInfo {
  kind: 'no_conflict' | 'compatible' | 'conflict';
  fields?: string[];
  serverUpdatedAt?: number;
  queuedAt?: number;
}

export interface ResultadoDaReconciliacao {
  action: 'write' | 'skip' | 'merge';
  reason: string;
  conflict: ConflictInfo;
}

const syncStates = new Map<string, SyncState>();
const conflictCounts = { total: 0, resolved: 0, lww: 0 };

export function getSyncState(path: string): SyncState {
  return syncStates.get(path) ?? 'synced';
}

export function setSyncState(path: string, state: SyncState): void {
  syncStates.set(path, state);
}

export function clearSyncState(path: string): void {
  syncStates.delete(path);
}

export function getConflictMetrics(): { total: number; resolved: number; lww: number } {
  return { ...conflictCounts };
}

export function clearConflictMetrics(): void {
  conflictCounts.total = 0;
  conflictCounts.resolved = 0;
  conflictCounts.lww = 0;
}

export async function detectAndReconcile(
  path: string,
  queuedAt: number,
  queuedFields: string[],
  isDeleteOperation: boolean,
  queuedAuthorityVersion?: number,
): Promise<ResultadoDaReconciliacao> {
  const start = performance.now();

  try {
    if (!db) {
      setSyncState(path, 'divergent');
      return { action: 'write', reason: 'firestore_not_initialized', conflict: { kind: 'no_conflict' } };
    }
    const segments = path.split('/').filter(Boolean);
    const ref = doc(db, segments[0], ...segments.slice(1));
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      if (isDeleteOperation) {
        setSyncState(path, 'reconciled');
        return { action: 'skip', reason: 'document_already_deleted', conflict: { kind: 'no_conflict' } };
      }
      setSyncState(path, 'divergent');
      conflictCounts.total++;
      return { action: 'write', reason: 'document_created_while_offline', conflict: { kind: 'compatible' } };
    }

    const serverData = snap.data() as DocumentData;
    const serverAuthorityVersion = (serverData.authorityVersion as number | undefined) ?? 0;
    if (queuedAuthorityVersion !== undefined && queuedAuthorityVersion <= serverAuthorityVersion) {
      setSyncState(path, 'reconciled');
      conflictCounts.total++;
      return { action: 'skip', reason: `authorityVersion_stale:queued=${queuedAuthorityVersion}<=server=${serverAuthorityVersion}`, conflict: { kind: 'no_conflict' } };
    }

    // Leitura de DOCUMENTO do servidor: heterogeneidade inerente (Timestamp,
    // number, Date, POJO {seconds,nanoseconds}) → normalização única via
    // toEpochMillis, com precisão total e sem exceções.
    const serverUpdatedAt = toEpochMillis(serverData.updatedAt as TimestampLike) ?? 0;
    const timeDiff = serverUpdatedAt > queuedAt;

    if (!timeDiff) {
      setSyncState(path, 'synced');
      return { action: 'write', reason: 'no_conflict', conflict: { kind: 'no_conflict', serverUpdatedAt, queuedAt } };
    }

    const serverFields = Object.keys(serverData);
    const conflictingFields = queuedFields.filter(f => serverFields.includes(f));

    if (conflictingFields.length === 0) {
      conflictCounts.total++;
      conflictCounts.resolved++;
      setSyncState(path, 'reconciled');
      return { action: 'write', reason: 'field_compatible_no_overlap', conflict: { kind: 'compatible', fields: queuedFields, serverUpdatedAt, queuedAt } };
    }

    conflictCounts.total++;
    conflictCounts.lww++;
    setSyncState(path, 'divergent');

    recordWriteEvent({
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
    setSyncState(path, 'divergent');
    return { action: 'write', reason: 'probe_error_proceeding', conflict: { kind: 'no_conflict' } };
  }
}
