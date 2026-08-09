import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  recordWriteEvent,
  getWriteMetrics,
  getRecentWriteEvents,
  clearWriteMetrics,
  flushWriteMetrics,
} from '../metrics';
import { enqueueWrite, completeWrite } from '../queue';
import { getWriteById } from '../storage';
import type { WriteEvent } from '../types';

/**
 * Testes adversariais da telemetria desacoplada do ciclo do onSnapshot.
 *
 * Simula rajadas de snapshots (múltiplos usuários), verifica:
 *  1. custo zero no milissegundo inicial (nenhuma agregação inline);
 *  2. zero I/O IndexedDB no caminho da telemetria;
 *  3. ausência de vazamento no Map de pendências (eventos `snapshot-*`);
 *  4. anel de retenção limitado (sem crescimento de memória);
 *  5. descarga assíncrona em lote (requestIdleCallback/intervalo);
 *  6. convergência preservada: telemetria intercalada com mutações reais
 *     não altera a persistência da fila (IndexedDB).
 */

function snapshotEvent(opId: string, status: WriteEvent['status'] = 'submitted'): WriteEvent {
  return { operationId: opId, path: 'salas/room-test/items', operation: 'updateDoc', timestamp: Date.now(), status };
}

function realEvent(opId: string, status: WriteEvent['status'] = 'submitted', latencyMs?: number): WriteEvent {
  return { operationId: opId, path: 'salas/room-test/items/item-1', operation: 'updateDoc', timestamp: Date.now(), status, latencyMs };
}

describe('telemetria desacoplada do ciclo do onSnapshot', () => {
  beforeEach(() => {
    clearWriteMetrics();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearWriteMetrics();
  });

  it('custo zero no milissegundo inicial: rajada de snapshots não agrega contadores até o flush', () => {
    for (let i = 0; i < 2000; i++) {
      recordWriteEvent(snapshotEvent(`snapshot-items-${i}`));
      recordWriteEvent(snapshotEvent(`snapshot-items-stale-${i}`, 'skipped'));
    }

    const m = getWriteMetrics();
    expect(m.writesSubmitted).toBe(0);
    expect(m.writesSucceeded).toBe(0);
    expect(m.writesFailed).toBe(0);
    expect(m.snapshotEventsLogged).toBe(4000);
    expect(m.writesPending).toBe(0);
  });

  it('zero I/O IndexedDB no caminho da telemetria (nenhuma transação durante a rajada)', () => {
    const openSpy = vi.spyOn(indexedDB, 'open');
    try {
      for (let i = 0; i < 5000; i++) {
        recordWriteEvent(snapshotEvent(`snapshot-items-${i}`));
      }
      expect(openSpy).not.toHaveBeenCalled();
    } finally {
      openSpy.mockRestore();
    }
  });

  it('eventos snapshot-* não vazam no Map de pendências nem poluem contadores reais', () => {
    for (let i = 0; i < 10000; i++) {
      recordWriteEvent(snapshotEvent(`snapshot-items-pending-${i}`));
    }
    recordWriteEvent(realEvent('op-real-1'));
    recordWriteEvent(realEvent('op-real-1', 'succeeded', 100));

    const m = getWriteMetrics();
    expect(m.snapshotEventsLogged).toBe(10000);
    expect(m.writesPending).toBe(0);
    expect(m.writesSubmitted).toBe(1);
    expect(m.writesSucceeded).toBe(1);
    expect(m.averageLatencyMs).toBe(100);
  });

  it('anel de retenção é limitado: 1200 eventos mantêm no máximo 500 (DEV)', () => {
    for (let i = 0; i < 1200; i++) {
      recordWriteEvent(snapshotEvent(`snapshot-burst-${i}`));
    }
    const recent = getRecentWriteEvents(1000) as WriteEvent[];
    expect(recent.length).toBe(500);
    expect(recent[0].operationId).toBe('snapshot-burst-700');
    expect(recent[recent.length - 1].operationId).toBe('snapshot-burst-1199');
  });

  it('descarga assíncrona em lote: o scheduler (fallback de intervalo) agrega sem leitura', () => {
    vi.useFakeTimers();
    recordWriteEvent(realEvent('op-async-1'));
    recordWriteEvent(realEvent('op-async-2', 'succeeded', 50));

    // Nenhuma agregação inline: um único flush foi agendado, não executado
    expect(vi.getTimerCount()).toBe(1);

    // O intervalo espaçado descarrega o lote
    vi.advanceTimersByTime(5000);

    const m = getWriteMetrics();
    expect(m.writesSubmitted).toBe(1);
    expect(m.writesSucceeded).toBe(1);
    expect(m.averageLatencyMs).toBe(50);
  });

  it('leitura sincroniza o lote (flush on-read): semântica síncrona preservada', () => {
    recordWriteEvent(realEvent('op-sync-1'));
    const m = getWriteMetrics();
    expect(m.writesSubmitted).toBe(1);
    expect(m.writesPending).toBe(1);
  });

  it('clearWriteMetrics cancela agendamentos pendentes e zera tudo', () => {
    vi.useFakeTimers();
    recordWriteEvent(realEvent('op-clear-1'));
    clearWriteMetrics();
    vi.advanceTimersByTime(10000);

    const m = getWriteMetrics();
    expect(m.writesSubmitted).toBe(0);
    expect(m.writesPending).toBe(0);
    expect(m.snapshotEventsLogged).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('convergência preservada: rajada de telemetria de snapshot intercalada com mutações reais não afeta a fila (IndexedDB)', async () => {
    const burst: Promise<unknown>[] = [];
    for (let i = 0; i < 50; i++) {
      burst.push(enqueueWrite(`salas/room-test/items/item-burst-${i}`, 'updateDoc', { qty: 1, authorityVersion: i + 1 }, { deduplicationKey: `burst-${i}` }));
      recordWriteEvent(snapshotEvent(`snapshot-items-burst-${i}`));
    }
    const ids = await Promise.all(burst);

    const first = await getWriteById(ids[0]);
    expect(first).toBeDefined();
    expect(first!.status).toBe('pending');

    await completeWrite(ids[0]);
    const completed = await getWriteById(ids[0]);
    expect(completed).toBeUndefined();

    const m = getWriteMetrics();
    expect(m.snapshotEventsLogged).toBe(50);
    expect(m.writesSubmitted).toBe(50);
    expect(m.writesSucceeded).toBe(1);
    expect(m.writesPending).toBe(49);
  }, 15000);

  it('flushWriteMetrics é idempotente e não duplica contadores em leituras repetidas', () => {
    recordWriteEvent(realEvent('op-idem-1'));
    flushWriteMetrics();
    flushWriteMetrics();
    const m = getWriteMetrics();
    expect(m.writesSubmitted).toBe(1);
  });
});
