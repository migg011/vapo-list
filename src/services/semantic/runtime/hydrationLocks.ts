const LOCKS_CHANNEL = 'vapolist-hydration-locks';
const LOCK_TIMEOUT_MS = 30_000;
const HEARTBEAT_INTERVAL_MS = 5_000;
const MAX_CONCURRENT_LOCKS = 50;
const EVICTION_BATCH = 50;

interface LockEntry {
  acquiredAt: number;
  tabId: string;
  lastHeartbeat: number;
}

interface LockMessage {
  type: 'acquire' | 'release' | 'heartbeat';
  fingerprint: string;
  tabId: string;
  timestamp: number;
}

const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const localLocks = new Map<string, LockEntry>();
const remoteLocks = new Map<string, LockEntry>();

let channel: BroadcastChannel | null = null;
let isBroadcastAvailable = false;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

function openChannel(): void {
  if (channel) return;
  try {
    channel = new BroadcastChannel(LOCKS_CHANNEL);
    isBroadcastAvailable = true;
    channel.onmessage = (event: MessageEvent<LockMessage>) => {
      const msg = event.data;
      if (msg.tabId === TAB_ID) return;
      switch (msg.type) {
        case 'acquire':
          if (!remoteLocks.has(msg.fingerprint)) {
            remoteLocks.set(msg.fingerprint, {
              acquiredAt: msg.timestamp,
              tabId: msg.tabId,
              lastHeartbeat: Date.now(),
            });
          }
          break;
        case 'release': {
          const existing = remoteLocks.get(msg.fingerprint);
          if (existing && existing.tabId === msg.tabId) {
            remoteLocks.delete(msg.fingerprint);
          }
          break;
        }
        case 'heartbeat': {
          const entry = remoteLocks.get(msg.fingerprint);
          if (entry && entry.tabId === msg.tabId) {
            entry.lastHeartbeat = Date.now();
          }
          break;
        }
      }
    };
  } catch {
    isBroadcastAvailable = false;
  }
}

function broadcast(msg: LockMessage): void {
  if (!isBroadcastAvailable) return;
  try { channel?.postMessage(msg); } catch { /* fail silently */ }
}

function evictStale(): void {
  const now = Date.now();
  const staleLocal: string[] = [];
  for (const [fp, lock] of localLocks) {
    if (now - lock.acquiredAt > LOCK_TIMEOUT_MS) staleLocal.push(fp);
  }
  for (const fp of staleLocal) localLocks.delete(fp);

  const staleRemote: string[] = [];
  for (const [fp, lock] of remoteLocks) {
    if (now - lock.lastHeartbeat > LOCK_TIMEOUT_MS) staleRemote.push(fp);
    if (remoteLocks.size > MAX_CONCURRENT_LOCKS * 2) staleRemote.push(fp);
  }
  for (const fp of staleRemote) remoteLocks.delete(fp);

  if (remoteLocks.size > MAX_CONCURRENT_LOCKS * 2) {
    const sorted = [...remoteLocks.entries()].sort(
      ([, a], [, b]) => a.lastHeartbeat - b.lastHeartbeat,
    );
    const toDelete = sorted.slice(0, sorted.length - MAX_CONCURRENT_LOCKS);
    for (const [fp] of toDelete) remoteLocks.delete(fp);
  }
}

function startHeartbeat(): void {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => {
    for (const [fp] of localLocks) {
      broadcast({ type: 'heartbeat', fingerprint: fp, tabId: TAB_ID, timestamp: Date.now() });
    }
  }, HEARTBEAT_INTERVAL_MS);
}

function stopHeartbeat(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

export function acquireHydrationLock(fingerprint: string): boolean {
  if (!fingerprint) return false;
  openChannel();
  evictStale();
  if (localLocks.has(fingerprint)) return false;
  if (remoteLocks.has(fingerprint)) return false;
  if (localLocks.size >= MAX_CONCURRENT_LOCKS) return false;

  const now = Date.now();
  localLocks.set(fingerprint, { acquiredAt: now, tabId: TAB_ID, lastHeartbeat: now });
  broadcast({ type: 'acquire', fingerprint, tabId: TAB_ID, timestamp: now });
  startHeartbeat();
  return true;
}

export function releaseHydrationLock(fingerprint: string): void {
  if (!fingerprint) return;
  localLocks.delete(fingerprint);
  broadcast({ type: 'release', fingerprint, tabId: TAB_ID, timestamp: Date.now() });
  if (localLocks.size === 0) stopHeartbeat();
}

export function isLocked(fingerprint: string): boolean {
  if (!fingerprint) return false;
  evictStale();
  return localLocks.has(fingerprint) || remoteLocks.has(fingerprint);
}

export function isLocallyLocked(fingerprint: string): boolean {
  if (!fingerprint) return false;
  evictStale();
  return localLocks.has(fingerprint);
}

export function isRemotelyLocked(fingerprint: string): boolean {
  if (!fingerprint) return false;
  evictStale();
  return remoteLocks.has(fingerprint);
}

export function getLockStats(): { local: number; remote: number; total: number; maxConcurrent: number } {
  evictStale();
  return {
    local: localLocks.size,
    remote: remoteLocks.size,
    total: localLocks.size + remoteLocks.size,
    maxConcurrent: MAX_CONCURRENT_LOCKS,
  };
}

export function releaseAllLocks(): void {
  for (const fp of localLocks.keys()) {
    broadcast({ type: 'release', fingerprint: fp, tabId: TAB_ID, timestamp: Date.now() });
  }
  localLocks.clear();
  remoteLocks.clear();
  stopHeartbeat();
}

export function getTabId(): string {
  return TAB_ID;
}
