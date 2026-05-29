import { getPersistenceMetrics, getPersistenceCounter } from './persistenceMetrics';
import { isIndexedDBAvailable, countSnapshots } from './persistenceStore';

export type PersistenceHealthStatus = 'green' | 'yellow' | 'red';

export interface PersistenceHealthDiagnostics {
  status: PersistenceHealthStatus;
  storage: {
    available: boolean;
    snapshotCount: number;
    status: PersistenceHealthStatus;
  };
  writes: {
    total: number;
    failures: number;
    failureRate: number;
    status: PersistenceHealthStatus;
  };
  recovery: {
    success: number;
    discarded: number;
    corruptionDetected: number;
    status: PersistenceHealthStatus;
  };
  eviction: {
    count: number;
    status: PersistenceHealthStatus;
  };
  metrics: Record<string, number>;
}

function assess(value: number, yellow: number, red: number): PersistenceHealthStatus {
  if (value >= red) return 'red';
  if (value >= yellow) return 'yellow';
  return 'green';
}

export async function getPersistenceHealth(): Promise<PersistenceHealthDiagnostics> {
  const metrics = getPersistenceMetrics();
  const available = await isIndexedDBAvailable();
  const snapshotCount = await countSnapshots();

  const totalWrites = getPersistenceCounter('persistenceWrites');
  const totalFailures = getPersistenceCounter('persistenceFailures');
  const failureRate = totalWrites > 0 ? totalFailures / totalWrites : 0;

  const corruptionDetected = getPersistenceCounter('persistenceCorruptionDetected');

  const diag = {
    status: 'green' as PersistenceHealthStatus,
    storage: {
      available,
      snapshotCount,
      status: assess(snapshotCount > 5 ? snapshotCount - 5 : 0, 5, 10),
    },
    writes: {
      total: totalWrites,
      failures: totalFailures,
      failureRate,
      status: assess(failureRate, 0.1, 0.3),
    },
    recovery: {
      success: getPersistenceCounter('persistenceRecoverySuccess'),
      discarded: getPersistenceCounter('persistenceRecoveryDiscarded'),
      corruptionDetected,
      status: assess(corruptionDetected, 3, 10),
    },
    eviction: {
      count: getPersistenceCounter('persistenceEvictionCount'),
      status: assess(getPersistenceCounter('persistenceEvictionCount'), 100, 1000),
    },
    metrics,
  };

  const statuses: PersistenceHealthStatus[] = [
    diag.storage.status,
    diag.writes.status,
    diag.recovery.status,
    diag.eviction.status,
  ];
  if (statuses.some(s => s === 'red')) diag.status = 'red';
  else if (statuses.some(s => s === 'yellow')) diag.status = 'yellow';

  return diag;
}
