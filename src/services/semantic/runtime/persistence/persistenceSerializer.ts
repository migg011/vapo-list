const SCHEMA_VERSION = 1;

export interface CooldownSnapshot {
  fingerprint: string;
  hydratedAt: number;
  ttl: number;
}

export interface DedupSnapshot {
  fingerprint: string;
  lastSeen: number;
}

export interface MetricsSnapshot {
  hydrationScheduled: number;
  hydrationStarted: number;
  hydrationCompleted: number;
  hydrationSkippedCooldown: number;
  hydrationSkippedDuplicate: number;
  hydrationSkippedReplay: number;
  hydrationSkippedOverflow: number;
  hydrationQueueOverflow: number;
  hydrationLockContention: number;
  hydrationBatchSize: number;
  hydrationActiveWorkers: number;
  hydrationCooldownHits: number;
}

export interface OverflowSnapshot {
  startTime: number;
  candidateCount: number;
  discardedCount: number;
}

export interface RuntimeSnapshotPayload {
  cooldowns: CooldownSnapshot[];
  resolvedFingerprints: string[];
  dedupHistory: DedupSnapshot[];
  overflow: OverflowSnapshot;
  metrics: MetricsSnapshot;
}

export interface SemanticRuntimeSnapshot {
  schemaVersion: number;
  createdAt: number;
  updatedAt: number;
  checksum: string;
  data: RuntimeSnapshotPayload;
}

export function computeChecksum(data: RuntimeSnapshotPayload): string {
  const str = JSON.stringify(data);
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return `cs_${Math.abs(hash).toString(36)}`;
}

export function createSnapshot(
  cooldowns: CooldownSnapshot[],
  resolvedFingerprints: string[],
  dedupHistory: DedupSnapshot[],
  overflow: OverflowSnapshot,
  metrics: MetricsSnapshot,
): SemanticRuntimeSnapshot {
  const data: RuntimeSnapshotPayload = { cooldowns, resolvedFingerprints, dedupHistory, overflow, metrics };
  const checksum = computeChecksum(data);
  const now = Date.now();
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    checksum,
    data,
  };
}

export function validateSnapshot(snapshot: unknown): {
  valid: boolean;
  reason?: string;
  parsed?: SemanticRuntimeSnapshot;
} {
  if (!snapshot || typeof snapshot !== 'object') {
    return { valid: false, reason: 'not_an_object' };
  }

  const s = snapshot as Record<string, unknown>;

  if (typeof s.schemaVersion !== 'number' || s.schemaVersion < 1) {
    return { valid: false, reason: 'invalid_schema_version' };
  }

  if (typeof s.createdAt !== 'number' || s.createdAt <= 0) {
    return { valid: false, reason: 'invalid_created_at' };
  }

  if (typeof s.checksum !== 'string' || !s.checksum.startsWith('cs_')) {
    return { valid: false, reason: 'invalid_checksum' };
  }

  if (!s.data || typeof s.data !== 'object') {
    return { valid: false, reason: 'missing_data' };
  }

  const data = s.data as Record<string, unknown>;

  if (!Array.isArray(data.cooldowns)) {
    return { valid: false, reason: 'invalid_cooldowns' };
  }

  if (!Array.isArray(data.resolvedFingerprints)) {
    return { valid: false, reason: 'invalid_resolved' };
  }

  if (!Array.isArray(data.dedupHistory)) {
    return { valid: false, reason: 'invalid_dedup' };
  }

  if (!data.overflow || typeof data.overflow !== 'object') {
    return { valid: false, reason: 'invalid_overflow' };
  }

  const computed = computeChecksum(data as unknown as RuntimeSnapshotPayload);
  if (s.checksum !== computed) {
    return { valid: false, reason: 'checksum_mismatch' };
  }

  return { valid: true, parsed: s as unknown as SemanticRuntimeSnapshot };
}

export function getSchemaVersion(): number {
  return SCHEMA_VERSION;
}
