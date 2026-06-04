import { isOfflineFeatureEnabled } from './featureFlags';
import { enqueueWrite } from './queue';
import { recordWriteEvent } from './metrics';
import { getConnectionState } from './connection';
import { broadcastWrite } from './broadcast';
import type { WriteOperationKind, WriteOperationPriority } from './types';

export type WriteThroughResult = { kind: 'direct' } | { kind: 'queued'; id: string } | { kind: 'error'; error: string };

export async function writeThrough(
  path: string,
  operation: WriteOperationKind,
  data: unknown,
  directWrite: () => Promise<void>,
  options?: {
    priority?: WriteOperationPriority;
    deduplicationKey?: string;
    orderingGroup?: string;
    shouldQueueOnError?: (err: unknown) => boolean;
  },
): Promise<WriteThroughResult> {
  const start = performance.now();

  if (!isOfflineFeatureEnabled('ENABLE_OFFLINE_QUEUE')) {
    try {
      await directWrite();
      recordWriteEvent({ operationId: `direct-${Date.now()}`, path, operation, timestamp: Date.now(), status: 'succeeded', latencyMs: performance.now() - start });
      broadcastWrite({ type: 'committed', path, deduplicationKey: options?.deduplicationKey, timestamp: Date.now() });
      return { kind: 'direct' };
    } catch (err) {
      recordWriteEvent({ operationId: `direct-${Date.now()}`, path, operation, timestamp: Date.now(), status: 'failed', error: String(err), latencyMs: performance.now() - start });
      return { kind: 'error', error: String(err) };
    }
  }

  const conn = getConnectionState();
  const shouldTryDirect = conn.isOnline && conn.firestoreReachable;

  if (shouldTryDirect) {
    try {
      await directWrite();
      recordWriteEvent({ operationId: `direct-${Date.now()}`, path, operation, timestamp: Date.now(), status: 'succeeded', latencyMs: performance.now() - start });
      broadcastWrite({ type: 'committed', path, deduplicationKey: options?.deduplicationKey, timestamp: Date.now() });

      // Always enqueue after a successful direct write. The offline replay
      // reconciliation layer (detectAndReconcile) compares queued authorityVersion
      // against the server document. If the write already reached the server,
      // the version matches and the replay skips. If the server write failed
      // (e.g. offline transition), the replay applies the pending write.
      const id = await enqueueWrite(path, operation, data, options);
      recordWriteEvent({ operationId: id, path, operation, timestamp: Date.now(), status: 'submitted' });

      return { kind: 'direct' };
    } catch (err) {
      if (options?.shouldQueueOnError && !options.shouldQueueOnError(err)) {
        recordWriteEvent({ operationId: `direct-${Date.now()}`, path, operation, timestamp: Date.now(), status: 'failed', error: String(err), latencyMs: performance.now() - start });
        return { kind: 'error', error: String(err) };
      }
    }
  }

  const id = await enqueueWrite(path, operation, data, options);
  recordWriteEvent({ operationId: id, path, operation, timestamp: Date.now(), status: 'submitted', latencyMs: performance.now() - start });
  broadcastWrite({ type: 'enqueued', path, deduplicationKey: options?.deduplicationKey, timestamp: Date.now() });
  return { kind: 'queued', id };
}
