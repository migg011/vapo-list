const FLAGS: Record<string, boolean> = {
  ENABLE_OFFLINE_QUEUE: false,
  ENABLE_WRITE_COALESCING: false,
  ENABLE_REPLAY_SCHEDULER: false,
  ENABLE_RECONCILIATION: false,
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
  FLAGS.ENABLE_OFFLINE_QUEUE = false;
  FLAGS.ENABLE_WRITE_COALESCING = false;
  FLAGS.ENABLE_REPLAY_SCHEDULER = false;
  FLAGS.ENABLE_RECONCILIATION = false;
  FLAGS.ENABLE_WRITE_METRICS = true;
  FLAGS.ENABLE_CONNECTION_PROBE = true;
}
