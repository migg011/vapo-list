import type { WriteEvent, WriteMetricsSnapshot } from './types';

const events: WriteEvent[] = [];
const MAX_EVENTS = 500;

let writesSubmitted = 0;
let writesSucceeded = 0;
let writesFailed = 0;
let writesRetried = 0;
let writesDeduplicated = 0;
let writesCoalesced = 0;
let latencyTotal = 0;
let latencyCount = 0;

const pendingWrites = new Map<string, { path: string; createdAt: number }>();

export function recordWriteEvent(event: WriteEvent): void {
  events.push(event);
  if (events.length > MAX_EVENTS) {
    events.splice(0, events.length - MAX_EVENTS);
  }

  switch (event.status) {
    case 'submitted':
      writesSubmitted++;
      pendingWrites.set(event.operationId, { path: event.path, createdAt: event.timestamp });
      break;
    case 'succeeded':
      writesSucceeded++;
      pendingWrites.delete(event.operationId);
      if (event.latencyMs != null) {
        latencyTotal += event.latencyMs;
        latencyCount++;
      }
      break;
    case 'failed':
      writesFailed++;
      pendingWrites.delete(event.operationId);
      break;
    case 'retried':
      writesRetried++;
      break;
    case 'deduplicated':
      writesDeduplicated++;
      pendingWrites.delete(event.operationId);
      break;
    case 'coalesced':
      writesCoalesced++;
      break;
  }
}

export function getWriteMetrics(): WriteMetricsSnapshot {
  const now = Date.now();
  let oldestAge: number | null = null;

  for (const entry of pendingWrites.values()) {
    const age = now - entry.createdAt;
    if (oldestAge === null || age > oldestAge) {
      oldestAge = age;
    }
  }

  return {
    writesSubmitted,
    writesSucceeded,
    writesFailed,
    writesPending: pendingWrites.size,
    writesRetried,
    writesDeduplicated,
    writesCoalesced,
    averageLatencyMs: latencyCount > 0 ? latencyTotal / latencyCount : 0,
    latencySamples: latencyCount,
    pendingWrites: pendingWrites.size,
    oldestPendingAge: oldestAge,
  };
}

export function getRecentWriteEvents(limit = 50): ReadonlyArray<WriteEvent> {
  return events.slice(-limit);
}

export function clearWriteMetrics(): void {
  events.length = 0;
  writesSubmitted = 0;
  writesSucceeded = 0;
  writesFailed = 0;
  writesRetried = 0;
  writesDeduplicated = 0;
  writesCoalesced = 0;
  latencyTotal = 0;
  latencyCount = 0;
  pendingWrites.clear();
}
