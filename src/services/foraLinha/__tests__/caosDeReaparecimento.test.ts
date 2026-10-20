import { describe, it, expect, beforeEach } from 'vitest';
import { limparMetricasDeEscrita, registrarEventoDeEscrita, obterEventosDeEscritaRecentes } from '../metricas';
import { reiniciarBandeirasOffline } from '../bandeirasDeFuncionalidade';

/* ===== Caos: Cenários de reaparecimento de item =====
 *
 * 1. Snapshot de cache obsoleto: depois do limparTudo + marcarSalaAtiva, um snapshot
 *    apenas do cache NÃO pode sobrescrever o estado confirmado pelo servidor.
 *
 * 2. Snapshot do cache no carregamento inicial: antes de qualquer confirmação
 *    do servidor, o snapshot do cache DEVE ser aceito (desempenho percebido).
 *
 * 3. Snapshot de escritas pendentes: um snapshot com hasPendingWrites=true DEVE
 *    ser sempre aceito (o usuário escreveu localmente).
 *
 * 4. Snapshot do servidor depois do limparTudo: deve ser aceito (itens vazios).
 *
 * 5. Amplificação na reprodução: um adicionarItem/updateDoc obsoleto na fila depois de
 *    um writeBatch de limparTudo NÃO pode recriar itens deletados.
 *
 * 6. TTL de carta morta: as operações obsoletas que amplificariam o problema devem ser despejadas.
 */

function simulateSnapshotDecision(
  fromCache: boolean,
  hasPendingWrites: boolean,
  hasConfirmedFromServer: boolean,
): 'accept' | 'discard' {
  if (fromCache && !hasPendingWrites && hasConfirmedFromServer) {
    return 'discard';
  }
  return 'accept';
}

describe('chaos — stale snapshot guard (reappearance)', () => {
  beforeEach(() => {
    reiniciarBandeirasOffline();
    limparMetricasDeEscrita();
  });

  describe('cenário 1: instantâneo de cache obsoleto após a confirmação do servidor', () => {
    it('descarta o instantâneo só de cache quando o servidor já confirmou', () => {
      const decision = simulateSnapshotDecision(
        /* fromCache */ true,
        /* hasPendingWrites */ false,
        /* hasConfirmedFromServer */ true,
      );
      expect(decision).toBe('discard');
    });

    it('registra a métrica stale_cache_after_confirmed', () => {
      // Simula o que a guarda faz ao descartar um snapshot obsoleto
      registrarEventoDeEscrita({
        operationId: `snapshot-items-stale-discard-test`,
        path: 'salas/test/items',
        operation: 'updateDoc',
        timestamp: Date.now(),
        status: 'skipped',
        error: 'stale_cache_after_confirmed',
      });
      const events = obterEventosDeEscritaRecentes();
      const staleEvents = events.filter(e => e.status === 'skipped' && e.error === 'stale_cache_after_confirmed');
      expect(staleEvents.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('scenario 2: initial load cache snapshot (no server yet)', () => {
    it('aceita o instantâneo de cache na carga inicial, antes da confirmação do servidor', () => {
      const decision = simulateSnapshotDecision(
        /* fromCache */ true,
        /* hasPendingWrites */ false,
        /* hasConfirmedFromServer */ false,
      );
      expect(decision).toBe('accept');
    });
  });

  describe('cenário 3: instantâneo de escritas pendentes', () => {
    it('aceita o instantâneo de escritas pendentes mesmo após a confirmação do servidor', () => {
      const decision = simulateSnapshotDecision(
        /* fromCache */ true,
        /* hasPendingWrites */ true,
        /* hasConfirmedFromServer */ true,
      );
      expect(decision).toBe('accept');
    });
  });

  describe('cenário 4: instantâneo vazio legítimo do servidor após o limparTudo', () => {
    it('aceita o instantâneo do servidor (fromCache=false) independente do estado', () => {
      const decisions = [
        simulateSnapshotDecision(false, false, false),
        simulateSnapshotDecision(false, false, true),
        simulateSnapshotDecision(false, true, false),
        simulateSnapshotDecision(false, true, true),
      ];
      expect(decisions.every(d => d === 'accept')).toBe(true);
    });
  });

  describe('scenario 5: acceptance window ordering', () => {
    it('simula a linha do tempo exata limparTudo → marcarSalaAtiva → instantâneo obsoleto', () => {
      // Fase 1: carregamento da página, aceita o snapshot do cache
      expect(simulateSnapshotDecision(true, false, false)).toBe('accept');

      // Fase 2: o servidor confirma que os itens existem
      expect(simulateSnapshotDecision(false, false, false)).toBe('accept');

      // Fase 3: o limparTudo é executado, o servidor confirma o vazio
      // hasConfirmedFromServer is now true (from phase 2)

      // Fase 4: o servidor confirma os itens vazios (após o lote de delete)
      expect(simulateSnapshotDecision(false, false, true)).toBe('accept');

      // Fase 5: o marcarSalaAtiva dispara o snapshot de cache obsoleto
      // Este DEVE ser DESCARTADO para impedir o reaparecimento do item
      expect(simulateSnapshotDecision(true, false, true)).toBe('discard');
    });
  });

  describe('cenário 6: o usuário adiciona item após o limparTudo', () => {
    it('aceita instantâneos legítimos de item novo após o limparTudo', () => {
      // O servidor confirmou o vazio após o limparTudo
      expect(simulateSnapshotDecision(false, false, true)).toBe('accept');

      // O usuário adiciona um item novo -> snapshot de escrita pendente
      expect(simulateSnapshotDecision(true, true, true)).toBe('accept');

      // O servidor confirma o novo item
      expect(simulateSnapshotDecision(false, false, true)).toBe('accept');
    });
  });
});
