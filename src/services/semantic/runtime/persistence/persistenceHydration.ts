import { saveSnapshot } from './persistenceStore';
import { createSnapshot, getSchemaVersion } from './persistenceSerializer';
import type { MetricsSnapshot } from './persistenceSerializer';
import {
  getAllCooldowns,
  getAllResolved,
  getAllDedupHistory,
  getOverflowWindow,
  getAllCounters,
} from '../../runtime';
import { evictCooldowns, evictDedupHistory, evictResolvedFingerprints } from './persistenceEviction';
import { incrementPersistenceMetric, recordPersistenceLatency } from './persistenceMetrics';
import { recoverRuntimeState } from './persistenceRecovery';
import type { RecoveryResult } from './persistenceRecovery';

const DEBOUNCE_MS = 2000;
const MIN_SNAPSHOT_INTERVAL_MS = 10_000;
const MAX_PENDING_WRITES = 5;

let snapshotTimer: ReturnType<typeof setTimeout> | null = null;
let lastSnapshotAt = 0;
let pendingWrites = 0;
let isPersisting = false;

// Track whether the in-memory state has changed since last snapshot
let stateGeneration = 0;
let lastSnapshotGeneration = -1;

export function markStateChanged(): void {
  stateGeneration++;
}

async function persistSnapshot(): Promise<void> {
  if (isPersisting) return;
  if (pendingWrites >= MAX_PENDING_WRITES) {
    incrementPersistenceMetric('persistenceFailures');
    return;
  }

  const now = Date.now();
  if (now - lastSnapshotAt < MIN_SNAPSHOT_INTERVAL_MS) return;
  if (stateGeneration === lastSnapshotGeneration) return;

  isPersisting = true;
  pendingWrites++;
  const startTime = Date.now();

  try {
    const cooldowns = getAllCooldowns();
    const resolvedFingerprints = getAllResolved();
    const dedupHistory = getAllDedupHistory();
    const overflow = getOverflowWindow();
    const allCounters = getAllCounters();

    const metrics: MetricsSnapshot = {
      hydrationScheduled: allCounters.hydrationScheduled ?? 0,
      hydrationStarted: allCounters.hydrationStarted ?? 0,
      hydrationCompleted: allCounters.hydrationCompleted ?? 0,
      hydrationSkippedCooldown: allCounters.hydrationSkippedCooldown ?? 0,
      hydrationSkippedDuplicate: allCounters.hydrationSkippedDuplicate ?? 0,
      hydrationSkippedReplay: allCounters.hydrationSkippedReplay ?? 0,
      hydrationSkippedOverflow: allCounters.hydrationSkippedOverflow ?? 0,
      hydrationQueueOverflow: allCounters.hydrationQueueOverflow ?? 0,
      hydrationLockContention: allCounters.hydrationLockContention ?? 0,
      hydrationBatchSize: allCounters.hydrationBatchSize ?? 0,
      hydrationActiveWorkers: allCounters.hydrationActiveWorkers ?? 0,
      hydrationCooldownHits: allCounters.hydrationCooldownHits ?? 0,
    };

    const evictedCooldowns = evictCooldowns(cooldowns);
    const evictedDedup = evictDedupHistory(dedupHistory);
    const evictedResolved = evictResolvedFingerprints(resolvedFingerprints);

    const snapshot = createSnapshot(
      evictedCooldowns,
      evictedResolved,
      evictedDedup,
      overflow,
      metrics,
    );

    await saveSnapshot(snapshot);

    lastSnapshotAt = Date.now();
    lastSnapshotGeneration = stateGeneration;
    incrementPersistenceMetric('persistenceWrites');
    recordPersistenceLatency('persistenceSnapshotLatency', Date.now() - startTime);
  } catch {
    incrementPersistenceMetric('persistenceFailures');
  } finally {
    pendingWrites--;
    isPersisting = false;
  }
}

export function scheduleSnapshot(): void {
  if (snapshotTimer) {
    clearTimeout(snapshotTimer);
  }
  snapshotTimer = setTimeout(() => {
    snapshotTimer = null;
    persistSnapshot().catch((err) => {
      console.warn("[PersistenceHydration] persistSnapshot failed:", err);
    });
  }, DEBOUNCE_MS);
}

export function forceSnapshot(): Promise<void> {
  if (snapshotTimer) {
    clearTimeout(snapshotTimer);
    snapshotTimer = null;
  }
  return persistSnapshot();
}

export function cancelScheduledSnapshot(): void {
  if (snapshotTimer) {
    clearTimeout(snapshotTimer);
    snapshotTimer = null;
  }
}

export async function bootRecovery(): Promise<RecoveryResult> {
  const result = await recoverRuntimeState();
  if (result.recovered) {
    markStateChanged();
    lastSnapshotGeneration = stateGeneration;
  }
  return result;
}

export function getPersistenceSchedulerState(): {
  hasPendingTimer: boolean;
  pendingWrites: number;
  isPersisting: boolean;
  lastSnapshotAt: number;
  stateGeneration: number;
} {
  return {
    hasPendingTimer: snapshotTimer !== null,
    pendingWrites,
    isPersisting,
    lastSnapshotAt,
    stateGeneration,
  };
}

export function resetPersistenceScheduler(): void {
  cancelScheduledSnapshot();
  pendingWrites = 0;
  isPersisting = false;
  lastSnapshotAt = 0;
  stateGeneration = 0;
  lastSnapshotGeneration = -1;
}
