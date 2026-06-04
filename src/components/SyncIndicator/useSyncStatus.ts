import { useState, useEffect } from 'react';
import { onConnectionChange, getConnectionState } from '@/services/offline/connection';
import { getPendingCount } from '@/services/offline/queue';

export type SyncState = 'synced' | 'syncing' | 'pending';

async function computeState(): Promise<{ state: SyncState; pendingCount: number }> {
  const conn = getConnectionState();
  const online = conn.isOnline && conn.firestoreReachable;
  const count = await getPendingCount();
  let state: SyncState;
  if (count > 0 && !online) state = 'pending';
  else if (count > 0) state = 'syncing';
  else state = 'synced';
  return { state, pendingCount: count };
}

export function useSyncStatus(): { state: SyncState; pendingCount: number } {
  const [status, setStatus] = useState<{ state: SyncState; pendingCount: number }>({
    state: 'synced',
    pendingCount: 0,
  });

  useEffect(() => {
    let mounted = true;

    const check = () => {
      computeState().then((s) => {
        if (mounted) setStatus(s);
      });
    };

    check();
    const interval = setInterval(check, 3000);
    const unsub = onConnectionChange(check);

    return () => {
      mounted = false;
      clearInterval(interval);
      unsub();
    };
  }, []);

  return status;
}
