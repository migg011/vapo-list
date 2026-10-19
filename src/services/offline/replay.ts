import { doc, updateDoc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { isOfflineFeatureEnabled } from './featureFlags';
import { getConnectionState } from './connection';
import { recordWriteEvent } from './metrics';
import { broadcastWrite } from './broadcast';
import { dequeueNext, completeWrite, failWrite, getPendingCount, setupMultiTabCoordination } from './queue';
import { resetProcessingToPending, getQueueStats, removeDeadWritesOlderThan, countDeadWrites } from './storage';
import { deserializeForFirestore } from './serializer';
import { detectAndReconcile, setSyncState } from './reconciliation';
import type { WriteOperation } from './types';
import type { ResultadoDaReconciliacao } from './reconciliation';
import { computeIntegrityHash } from './integrity';

let running = false;
let pollingTimer: ReturnType<typeof setTimeout> | null = null;
const POLL_INTERVAL_MS = 3000;
const MAX_CONCURRENT = 5;
const DEAD_LETTER_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const BATCH_CHUNK_SIZE = 500;

type BatchEntry = { type: 'set' | 'update' | 'delete'; path: string; data?: Record<string, unknown> };

async function commitBatchChunked(entries: BatchEntry[]): Promise<void> {
  if (!db) return;
  for (let i = 0; i < entries.length; i += BATCH_CHUNK_SIZE) {
    const chunk = entries.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const entry of chunk) {
      const segments = parsePath(entry.path);
      const ref = doc(db, segments[0], ...segments.slice(1));
      const entryData = entry.data ? deserializeForFirestore(entry.data) : undefined;
      if (entry.type === 'set') batch.set(ref, entryData as Record<string, unknown>);
      else if (entry.type === 'update') batch.update(ref, entryData as Record<string, import('firebase/firestore').FieldValue>);
      else if (entry.type === 'delete') batch.delete(ref);
    }
    await batch.commit();
  }
}

export function isReplayRunning(): boolean {
  return running;
}

export async function startReplayScheduler(): Promise<void> {
  if (running || !isOfflineFeatureEnabled('ENABLE_REPLAY_SCHEDULER')) return;
  running = true;

  const resetCount = await resetProcessingToPending();
  if (resetCount > 0) {
    const stats = await getQueueStats();
    recordWriteEvent({
      operationId: `startup-reset-${Date.now()}`,
      path: '',
      operation: 'updateDoc',
      timestamp: Date.now(),
      status: 'retried',
      error: `reset_${resetCount}_orphaned_processing_pending_${stats.pending}`,
    });
  }

  setupMultiTabCoordination();
  poll();
}

export function stopReplayScheduler(): void {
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
    } catch {
      // scheduler loop continues regardless
    }
    poll();
  }, POLL_INTERVAL_MS);
}

async function drainQueue(): Promise<void> {
  const conn = getConnectionState();
  if (!conn.isOnline || !conn.firestoreReachable) return;

  const pending = await getPendingCount();
  if (pending === 0) return;

  const deadRemoved = await removeDeadWritesOlderThan(DEAD_LETTER_TTL_MS);
  if (deadRemoved > 0) {
    const remainingDead = await countDeadWrites();
    recordWriteEvent({
      operationId: `dead-ttl-${Date.now()}`,
      path: '',
      operation: 'deleteDoc',
      timestamp: Date.now(),
      status: 'succeeded',
      error: `ttl_removed_${deadRemoved}_remaining_${remainingDead}`,
    });
  }

  const toProcess = Math.min(pending, MAX_CONCURRENT);
  const ops: WriteOperation[] = [];
  for (let i = 0; i < toProcess; i++) {
    const op = await dequeueNext();
    if (op) ops.push(op);
  }

  const byPath = new Map<string, WriteOperation[]>();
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

async function replayOperation(op: WriteOperation): Promise<void> {
  try {
    // Integrity check: verify SHA-256 hash before processing
    if (op.dataIntegrityHash) {
      const rawData = op.data as Record<string, unknown> | undefined;
      const av = rawData?.authorityVersion as number | undefined;
      const expectedHash = await computeIntegrityHash(op.data, op.id, op.path, av);
      if (expectedHash !== op.dataIntegrityHash) {
        const errorMsg = `integrity_mismatch:stored=${op.dataIntegrityHash}!=computed=${expectedHash}`;
        recordWriteEvent({
          operationId: op.id,
          path: op.path,
          operation: op.operation,
          timestamp: Date.now(),
          status: 'failed',
          error: errorMsg,
        });
        setSyncState(op.path, 'divergent');
        await failWrite(op.id, errorMsg);
        return;
      }
    }

    if (isOfflineFeatureEnabled('ENABLE_RECONCILIATION') && op.operation === 'writeBatch') {
      const entries = op.data as Array<{ type: 'set' | 'update' | 'delete'; path: string; data?: Record<string, unknown> }>;
      const results = await Promise.all(entries.map(entry => {
        const fields = entry.data ? Object.keys(entry.data) : [];
        const av = entry.data?.authorityVersion as number | undefined;
        return detectAndReconcile(entry.path, op.createdAt, fields, entry.type === 'delete', av);
      }));

      const filtered: Array<{ entry: typeof entries[number]; result: ResultadoDaReconciliacao }> = [];
      for (let i = 0; i < entries.length; i++) {
        if (results[i].action !== 'skip') {
          filtered.push({ entry: entries[i], result: results[i] });
        }
      }

      if (filtered.length === 0) {
        setSyncState(op.path, 'reconciled');
        await completeWrite(op.id);
        return;
      }

      await commitBatchChunked(filtered.map(f => f.entry));
      setSyncState(op.path, 'synced');
      broadcastWrite({ type: 'committed', path: op.path, deduplicationKey: op.deduplicationKey, timestamp: Date.now() });
      await completeWrite(op.id);
      return;
    }

    const data = op.data ? deserializeForFirestore(op.data as Record<string, unknown>) : undefined;

    if (isOfflineFeatureEnabled('ENABLE_RECONCILIATION')) {
      const rawData = op.data as Record<string, unknown> | undefined;
      const fields = rawData ? Object.keys(rawData) : [];
      const queuedAv = rawData?.authorityVersion as number | undefined;
      const result = await detectAndReconcile(op.path, op.createdAt, fields, op.operation === 'deleteDoc', queuedAv);

      if (result.action === 'skip') {
        setSyncState(op.path, 'reconciled');
        await completeWrite(op.id);
        return;
      }
    }

    switch (op.operation) {
      case 'setDoc': {
        if (!db) throw new Error('Firestore not initialized');
        const segments = parsePath(op.path);
        const ref = doc(db, segments[0], ...segments.slice(1));
        await setDoc(ref, data as Record<string, unknown>, { merge: true });
        break;
      }
      case 'updateDoc': {
        if (!db) throw new Error('Firestore not initialized');
        const segments = parsePath(op.path);
        const ref = doc(db, segments[0], ...segments.slice(1));
        await updateDoc(ref, data as Record<string, import('firebase/firestore').FieldValue>);
        break;
      }
      case 'deleteDoc': {
        if (!db) throw new Error('Firestore not initialized');
        const segments = parsePath(op.path);
        const ref = doc(db, segments[0], ...segments.slice(1));
        await deleteDoc(ref);
        break;
      }
      case 'writeBatch': {
        const entries = op.data as BatchEntry[];
        await commitBatchChunked(entries);
        break;
      }
    }
    setSyncState(op.path, 'synced');
    broadcastWrite({ type: 'committed', path: op.path, deduplicationKey: op.deduplicationKey, timestamp: Date.now() });
    await completeWrite(op.id);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    setSyncState(op.path, 'divergent');
    await failWrite(op.id, errorMessage);
  }
}

function parsePath(fullPath: string): string[] {
  return fullPath.split('/').filter(Boolean);
}
