import { useState, useEffect } from 'react';
import { aoMudarDeConexao, obterEstadoDaConexao } from '@/servicos/foraLinha/conexao';
import { obterQuantidadeDePendentes } from '@/servicos/foraLinha/fila';
import { getActiveWriteCount, onWriteStateChanged } from '@/servicos/foraLinha/escritaNoFirestore';

export type EstadoDaSincronizacao = 'synced' | 'syncing' | 'pending';

interface EstadoDoPoll {
  state: EstadoDaSincronizacao;
  pendingCount: number;
}

async function calcularEstadoDoPoll(): Promise<EstadoDoPoll> {
  const conn = obterEstadoDaConexao();
  const online = conn.estaOnline && conn.firestoreReachable;
  const count = await obterQuantidadeDePendentes() + getActiveWriteCount();
  let state: EstadoDaSincronizacao;
  if (count > 0 && !online) state = 'pending';
  else if (count > 0) state = 'syncing';
  else state = 'synced';
  return { state, pendingCount: count };
}

export function useStatusDaSincronizacao(): EstadoDoPoll {
  const [status, setStatus] = useState<EstadoDoPoll>({
    state: 'synced',
    pendingCount: 0,
  });

  useEffect(() => {
    let mounted = true;
    let generation = 0;

    const check = () => {
      const currentGeneration = ++generation;
      if (getActiveWriteCount() > 0) {
        setStatus({ state: 'syncing', pendingCount: getActiveWriteCount() });
      }
      calcularEstadoDoPoll().then((s) => {
        if (!mounted || generation !== currentGeneration) return;
        // Bail-out: o poll roda a cada 3s, mas o estado só muda quando o
        // status/pendentes mudam de verdade — sem o guard, era um render
        // novo do consumidor a cada tique com o MESMO conteúdo.
        setStatus((anterior) =>
          anterior.state === s.state && anterior.pendingCount === s.pendingCount ? anterior : s,
        );
      });
    };

    check();
    const interval = setInterval(check, 3000);
    const unsub = aoMudarDeConexao(check);
    const unsubscribeWrites = onWriteStateChanged(check);

    return () => {
      mounted = false;
      clearInterval(interval);
      unsub();
      unsubscribeWrites();
    };
  }, []);

  return status;
}
