interface HydrationMetric {
  event: string;
  timestamp: number;
  value?: number;
  details?: Record<string, unknown>;
}

const MAX_METRICS = 1000;
const metrics: HydrationMetric[] = [];
const counters = new Map<string, number>();
const latencies: number[] = [];
const MAX_LATENCIES = 200;

export function incrementMetric(event: string, delta: number = 1): void {
  counters.set(event, (counters.get(event) ?? 0) + delta);
  metrics.push({ event, timestamp: Date.now(), value: delta });
  if (metrics.length > MAX_METRICS) metrics.shift();
}

export function recordMetric(event: string, details: Record<string, unknown>): void {
  metrics.push({ event, timestamp: Date.now(), details });
  if (metrics.length > MAX_METRICS) metrics.shift();
}

export function recordLatency(event: string, durationMs: number): void {
  latencies.push(durationMs);
  if (latencies.length > MAX_LATENCIES) latencies.shift();
  metrics.push({ event, timestamp: Date.now(), value: durationMs });
  if (metrics.length > MAX_METRICS) metrics.shift();
}

export function getHydrationMetrics(): Record<string, number> {
  return {
    hydrationScheduled: counters.get('hydrationScheduled') ?? 0,
    hydrationStarted: counters.get('hydrationStarted') ?? 0,
    hydrationCompleted: counters.get('hydrationCompleted') ?? 0,
    hydrationSkippedCooldown: counters.get('hydrationSkippedCooldown') ?? 0,
    hydrationSkippedDuplicate: counters.get('hydrationSkippedDuplicate') ?? 0,
    hydrationSkippedReplay: counters.get('hydrationSkippedReplay') ?? 0,
    hydrationSkippedOverflow: counters.get('hydrationSkippedOverflow') ?? 0,
    hydrationQueueOverflow: counters.get('hydrationQueueOverflow') ?? 0,
    hydrationLockContention: counters.get('hydrationLockContention') ?? 0,
    hydrationBatchSize: counters.get('hydrationBatchSize') ?? 0,
    hydrationActiveWorkers: counters.get('hydrationActiveWorkers') ?? 0,
    hydrationCooldownHits: counters.get('hydrationCooldownHits') ?? 0,
    avgLatencyMs: latencies.length > 0
      ? latencies.reduce((a, b) => a + b, 0) / latencies.length
      : 0,
    totalMetricEvents: metrics.length,
  };
}

export function clearHydrationMetrics(): void {
  counters.clear();
  metrics.length = 0;
  latencies.length = 0;
}

export function getHydrationCounter(name: string): number {
  return counters.get(name) ?? 0;
}

export function getHydrationMetricNames(): string[] {
  return [...new Set(metrics.map(m => m.event))];
}

export function getAllCounters(): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [key, val] of counters) {
    result[key] = val;
  }
  return result;
}

export function bulkRestoreCounters(data: Record<string, number>): void {
  for (const [key, val] of Object.entries(data)) {
    if (typeof val === 'number' && val >= 0) {
      counters.set(key, val);
    }
  }
}
