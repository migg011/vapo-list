const FLAGS: Record<string, boolean> = {
  ENABLE_OFFLINE_QUEUE: true,
  ENABLE_WRITE_COALESCING: true,
  ENABLE_REPLAY_SCHEDULER: true,
  ENABLE_RECONCILIATION: true,
  ENABLE_WRITE_METRICS: true,
  ENABLE_CONNECTION_PROBE: true,
};

export function isOfflineFeatureEnabled(flag: string): boolean {
  return FLAGS[flag] ?? false;
}

export function setOfflineFeatureFlag(flag: string, enabled: boolean): void {
  FLAGS[flag] = enabled;
}

export function getAllOfflineFlags(): Readonly<Record<string, boolean>> {
  return { ...FLAGS };
}

export function resetOfflineFlags(): void {
  FLAGS.ENABLE_OFFLINE_QUEUE = true;
  FLAGS.ENABLE_WRITE_COALESCING = true;
  FLAGS.ENABLE_REPLAY_SCHEDULER = true;
  FLAGS.ENABLE_RECONCILIATION = true;
  FLAGS.ENABLE_WRITE_METRICS = true;
  FLAGS.ENABLE_CONNECTION_PROBE = true;
}
