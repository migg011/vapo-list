import { loadLatestSnapshot } from './persistenceStore';
import { validateSnapshot } from './persistenceSerializer';
import type { RuntimeSnapshotPayload, SemanticRuntimeSnapshot } from './persistenceSerializer';
import { bulkRestoreCooldowns } from '../../runtime/hydrationCooldown';
import { bulkRestoreDedupHistory } from '../../runtime/hydrationDedup';
import { bulkRestoreResolved } from '../../runtime/hydrationReplayGuard';
import { restoreOverflowWindow } from '../../runtime/hydrationOverflow';
import { bulkRestoreCounters } from '../../runtime/hydrationMetrics';
import { evictCooldowns, evictDedupHistory, evictResolvedFingerprints } from './persistenceEviction';
import { incrementPersistenceMetric, recordPersistenceMetric } from './persistenceMetrics';

export interface RecoveryResult {
  recovered: boolean;
  cooldownsRestored: number;
  resolvedRestored: number;
  dedupRestored: number;
  overflowRestored: boolean;
  metricsRestored: number;
  discardedEntries: number;
  corruptionDetected: boolean;
  durationMs: number;
}

function parseSnapshotData(data: string): RuntimeSnapshotPayload | null {
  try {
    return JSON.parse(data) as RuntimeSnapshotPayload;
  } catch {
    return null;
  }
}

function reconstructSnapshot(record: {
  schemaVersion: number;
  createdAt: number;
  updatedAt: number;
  checksum: string;
  data: string;
}): SemanticRuntimeSnapshot | null {
  const payload = parseSnapshotData(record.data);
  if (!payload) return null;
  return {
    schemaVersion: record.schemaVersion,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    checksum: record.checksum,
    data: payload,
  };
}

export async function recoverRuntimeState(): Promise<RecoveryResult> {
  const startTime = Date.now();
  const result: RecoveryResult = {
    recovered: false,
    cooldownsRestored: 0,
    resolvedRestored: 0,
    dedupRestored: 0,
    overflowRestored: false,
    metricsRestored: 0,
    discardedEntries: 0,
    corruptionDetected: false,
    durationMs: 0,
  };

  try {
    const record = await loadLatestSnapshot();
    if (!record) {
      incrementPersistenceMetric('persistenceRecoverySuccess');
      result.recovered = true;
      result.durationMs = Date.now() - startTime;
      return result;
    }

    incrementPersistenceMetric('persistenceReads');

    const snapshot = reconstructSnapshot(record);
    if (!snapshot) {
      incrementPersistenceMetric('persistenceCorruptionDetected');
      incrementPersistenceMetric('persistenceRecoveryDiscarded');
      result.corruptionDetected = true;
      result.durationMs = Date.now() - startTime;
      recordPersistenceMetric('persistence:corruption', { reason: 'json_parse_failed' });
      return result;
    }

    const validation = validateSnapshot(snapshot);
    if (!validation.valid || !validation.parsed) {
      incrementPersistenceMetric('persistenceCorruptionDetected');
      incrementPersistenceMetric('persistenceRecoveryDiscarded');
      result.corruptionDetected = true;
      result.durationMs = Date.now() - startTime;
      recordPersistenceMetric('persistence:corruption', { reason: validation.reason });
      return result;
    }

    const data = validation.parsed.data;

    // Restore cooldowns
    const validCooldowns = evictCooldowns(data.cooldowns || []);
    bulkRestoreCooldowns(validCooldowns);
    result.cooldownsRestored = validCooldowns.length;

    // Restore resolved fingerprints
    const validResolved = evictResolvedFingerprints(data.resolvedFingerprints || []);
    bulkRestoreResolved(validResolved);
    result.resolvedRestored = validResolved.length;

    // Restore dedup history
    const validDedup = evictDedupHistory(data.dedupHistory || []);
    bulkRestoreDedupHistory(validDedup);
    result.dedupRestored = validDedup.length;

    // Restore overflow window
    if (data.overflow && typeof data.overflow.startTime === 'number') {
      restoreOverflowWindow(data.overflow);
      result.overflowRestored = true;
    }

    // Restore metrics
    if (data.metrics && typeof data.metrics === 'object') {
      const metricsRecord: Record<string, number> = {};
      let restoredCount = 0;
      for (const [key, val] of Object.entries(data.metrics)) {
        if (typeof val === 'number' && val >= 0) {
          metricsRecord[key] = val;
          restoredCount++;
        }
      }
      bulkRestoreCounters(metricsRecord);
      result.metricsRestored = restoredCount;
    }

    const discarded =
      (data.cooldowns?.length ?? 0) - validCooldowns.length +
      (data.resolvedFingerprints?.length ?? 0) - validResolved.length +
      (data.dedupHistory?.length ?? 0) - validDedup.length;
    result.discardedEntries = Math.max(0, discarded);

    incrementPersistenceMetric('persistenceRecoverySuccess');
    result.recovered = true;
  } catch (err) {
    incrementPersistenceMetric('persistenceFailures');
    recordPersistenceMetric('persistence:recovery:error', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  result.durationMs = Date.now() - startTime;
  return result;
}
