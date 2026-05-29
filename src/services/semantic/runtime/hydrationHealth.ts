import { getLockStats } from './hydrationLocks';
import { getCooldownPressure } from './hydrationCooldown';
import { getDedupStats } from './hydrationDedup';
import { getOverflowStats } from './hydrationOverflow';
import { getHydrationMetrics, getHydrationCounter } from './hydrationMetrics';

export type HealthStatus = 'green' | 'yellow' | 'red';

export interface HydrationHealthDiagnostics {
  status: HealthStatus;
  queue: {
    pressure: number;
    pending: number;
    active: number;
    status: HealthStatus;
  };
  locks: {
    contention: number;
    local: number;
    remote: number;
    total: number;
    status: HealthStatus;
  };
  cooldown: {
    pressure: number;
    entries: number;
    status: HealthStatus;
  };
  dedup: {
    historySize: number;
    duplicationRate: number;
    status: HealthStatus;
  };
  overflow: {
    rate: number;
    discarded: number;
    candidates: number;
    status: HealthStatus;
  };
  metrics: Record<string, number>;
}

const YELLOW_QUEUE = 0.5;
const RED_QUEUE = 0.8;
const YELLOW_LOCK = 0.3;
const RED_LOCK = 0.6;
const YELLOW_COOLDOWN = 0.6;
const RED_COOLDOWN = 0.85;
const YELLOW_DUPLICATION = 0.3;
const RED_DUPLICATION = 0.6;
const YELLOW_OVERFLOW = 0.3;
const RED_OVERFLOW = 0.6;

function assess(value: number, yellow: number, red: number): HealthStatus {
  if (value >= red) return 'red';
  if (value >= yellow) return 'yellow';
  return 'green';
}

export function getHydrationHealth(): HydrationHealthDiagnostics {
  const lockStats = getLockStats();
  const cooldownPressure = getCooldownPressure();
  const dedupStats = getDedupStats();
  const overflowStats = getOverflowStats();
  const metrics = getHydrationMetrics();
  const totalAttempts =
    getHydrationCounter('hydrationSkippedDuplicate') +
    getHydrationCounter('hydrationSkippedCooldown') +
    getHydrationCounter('hydrationSkippedOverflow') +
    getHydrationCounter('hydrationStarted');
  const duplicationRate = totalAttempts > 0
    ? (getHydrationCounter('hydrationSkippedDuplicate') + getHydrationCounter('hydrationSkippedReplay')) / totalAttempts
    : 0;

  const queuePressure = Math.min(1, overflowStats.pendingHydrations / 200);
  const lockContention = lockStats.total > 10
    ? Math.min(1, getHydrationCounter('hydrationLockContention') / (lockStats.total + getHydrationCounter('hydrationLockContention')))
    : 0;

  const diag = {
    status: 'green' as HealthStatus,
    queue: {
      pressure: queuePressure,
      pending: overflowStats.pendingHydrations,
      active: overflowStats.activeHydrations,
      status: assess(queuePressure, YELLOW_QUEUE, RED_QUEUE),
    },
    locks: {
      contention: lockContention,
      local: lockStats.local,
      remote: lockStats.remote,
      total: lockStats.total,
      status: assess(lockContention, YELLOW_LOCK, RED_LOCK),
    },
    cooldown: {
      pressure: cooldownPressure,
      entries: Math.round(cooldownPressure * dedupStats.historySize),
      status: assess(cooldownPressure, YELLOW_COOLDOWN, RED_COOLDOWN),
    },
    dedup: {
      historySize: dedupStats.historySize,
      duplicationRate,
      status: assess(duplicationRate, YELLOW_DUPLICATION, RED_DUPLICATION),
    },
    overflow: {
      rate: overflowStats.overflowRate,
      discarded: overflowStats.discardedInWindow,
      candidates: overflowStats.candidatesInWindow,
      status: assess(overflowStats.overflowRate, YELLOW_OVERFLOW, RED_OVERFLOW),
    },
    metrics,
  };

  const statuses: HealthStatus[] = [
    diag.queue.status,
    diag.locks.status,
    diag.cooldown.status,
    diag.dedup.status,
    diag.overflow.status,
  ];
  if (statuses.some(s => s === 'red')) diag.status = 'red';
  else if (statuses.some(s => s === 'yellow')) diag.status = 'yellow';

  return diag;
}
