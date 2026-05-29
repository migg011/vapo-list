interface PersistenceMetric {
  event: string;
  timestamp: number;
  value?: number;
  details?: Record<string, unknown>;
}

const MAX_METRICS = 500;
const metrics: PersistenceMetric[] = [];
const counters = new Map<string, number>();
const latencies: number[] = [];
const MAX_LATENCIES = 100;

export function incrementPersistenceMetric(event: string, delta: number = 1): void {
  counters.set(event, (counters.get(event) ?? 0) + delta);
  metrics.push({ event, timestamp: Date.now(), value: delta });
  if (metrics.length > MAX_METRICS) metrics.shift();
}

export function recordPersistenceMetric(event: string, details: Record<string, unknown>): void {
  metrics.push({ event, timestamp: Date.now(), details });
  if (metrics.length > MAX_METRICS) metrics.shift();
}

export function recordPersistenceLatency(event: string, durationMs: number): void {
  latencies.push(durationMs);
  if (latencies.length > MAX_LATENCIES) latencies.shift();
  metrics.push({ event, timestamp: Date.now(), value: durationMs });
  if (metrics.length > MAX_METRICS) metrics.shift();
}

export function getPersistenceMetrics(): Record<string, number> {
  return {
    persistenceWrites: counters.get('persistenceWrites') ?? 0,
    persistenceReads: counters.get('persistenceReads') ?? 0,
    persistenceFailures: counters.get('persistenceFailures') ?? 0,
    persistenceRecoverySuccess: counters.get('persistenceRecoverySuccess') ?? 0,
    persistenceRecoveryDiscarded: counters.get('persistenceRecoveryDiscarded') ?? 0,
    persistenceEvictionCount: counters.get('persistenceEvictionCount') ?? 0,
    persistenceSnapshotSize: counters.get('persistenceSnapshotSize') ?? 0,
    persistenceSnapshotLatency: counters.get('persistenceSnapshotLatency') ?? 0,
    persistenceCompactions: counters.get('persistenceCompactions') ?? 0,
    persistenceCorruptionDetected: counters.get('persistenceCorruptionDetected') ?? 0,
    avgLatencyMs: latencies.length > 0
      ? latencies.reduce((a, b) => a + b, 0) / latencies.length
      : 0,
    totalPersistenceEvents: metrics.length,
  };
}

export function getPersistenceCounter(name: string): number {
  return counters.get(name) ?? 0;
}

export function clearPersistenceMetrics(): void {
  counters.clear();
  metrics.length = 0;
  latencies.length = 0;
}
