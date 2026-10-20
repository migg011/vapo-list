import { useState, useEffect } from 'react';
import { aoMudarDeConexao, obterEstadoDaConexao } from '@/services/foraLinha/conexao';
import { obterQuantidadeDePendentes } from '@/services/foraLinha/fila';

export type SyncState = 'synced' | 'syncing' | 'pending';

async function computeState(): Promise<{ state: SyncState; pendingCount: number }> {
  const conn = obterEstadoDaConexao();
  const online = conn.estaOnline && conn.firestoreReachable;
  const count = await obterQuantidadeDePendentes();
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
    const unsub = aoMudarDeConexao(check);

    return () => {
      mounted = false;
      clearInterval(interval);
      unsub();
    };
  }, []);

  return status;
}
