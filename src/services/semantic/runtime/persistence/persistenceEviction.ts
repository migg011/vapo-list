import type { CooldownSnapshot, DedupSnapshot } from './persistenceSerializer';

const MAX_COOLDOWN_SNAPSHOT = 10_000;
const MAX_DEDUP_SNAPSHOT = 10_000;
const MAX_RESOLVED_SNAPSHOT = 10_000;
const EVICTION_BATCH = 200;

export function evictCooldowns(entries: CooldownSnapshot[]): CooldownSnapshot[] {
  const now = Date.now();
  const remaining = entries.filter(e => e.ttl > now);

  if (remaining.length <= MAX_COOLDOWN_SNAPSHOT) return remaining;

  const sorted = [...remaining].sort((a, b) => a.hydratedAt - b.hydratedAt);
  return sorted.slice(sorted.length - MAX_COOLDOWN_SNAPSHOT);
}

export function evictDedupHistory(entries: DedupSnapshot[]): DedupSnapshot[] {
  if (entries.length <= MAX_DEDUP_SNAPSHOT) return entries;

  const sorted = [...entries].sort((a, b) => a.lastSeen - b.lastSeen);
  return sorted.slice(sorted.length - MAX_DEDUP_SNAPSHOT);
}

export function evictResolvedFingerprints(fingerprints: string[]): string[] {
  if (fingerprints.length <= MAX_RESOLVED_SNAPSHOT) return fingerprints;
  return fingerprints.slice(fingerprints.length - MAX_RESOLVED_SNAPSHOT);
}

export function getEvictionLimits(): {
  maxCooldowns: number;
  maxDedup: number;
  maxResolved: number;
} {
  return {
    maxCooldowns: MAX_COOLDOWN_SNAPSHOT,
    maxDedup: MAX_DEDUP_SNAPSHOT,
    maxResolved: MAX_RESOLVED_SNAPSHOT,
  };
}
