import { beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';

const readServer = vi.hoisted(() => vi.fn());
const createDocument = vi.hoisted(() => vi.fn(() => 'private-probe'));
vi.mock('@/biblioteca/firebase', () => ({ db: 'local-test' }));
vi.mock('@/servicos/persistencia/firestore', () => ({
  doc: createDocument,
  getDocFromServer: readServer,
  disableNetwork: vi.fn(async () => {}),
  enableNetwork: vi.fn(async () => {}),
}));

import { aoMudarDeConexao, obterEstadoDaConexao } from '../conexao';

describe('Reconexão ao Firestore', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it('reconhece a resposta de permissão e notifica a recuperação do servidor', async () => {
    readServer.mockRejectedValueOnce({ code: 'permission-denied' });
    const listener = vi.fn();
    const unsubscribe = aoMudarDeConexao(listener);
    try {
      window.dispatchEvent(new Event('offline'));
      expect(obterEstadoDaConexao().firestoreReachable).toBe(false);
      window.dispatchEvent(new Event('online'));
      await waitFor(() => expect(obterEstadoDaConexao().firestoreReachable).toBe(true));
      expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ firestoreReachable: true }));
      expect(createDocument).toHaveBeenCalledWith('local-test', 'salas', 'PROBE-NETWORK');
    } finally {
      unsubscribe();
    }
  });

  it('mantém o servidor indisponível quando a consulta falha por rede', async () => {
    readServer.mockRejectedValueOnce({ code: 'unavailable' });
    window.dispatchEvent(new Event('offline'));
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(readServer).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(obterEstadoDaConexao().probeLatencyMs).toBeNull());
    expect(obterEstadoDaConexao().firestoreReachable).toBe(false);
  });
});
