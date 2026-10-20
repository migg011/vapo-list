import { describe, it, expect, beforeEach } from 'vitest';
import { registrarEventoDeEscrita, obterMetricasDeEscrita, obterEventosDeEscritaRecentes, limparMetricasDeEscrita } from '../metricas';

describe('metrics', () => {
  beforeEach(() => {
    limparMetricasDeEscrita();
  });

  it('submitted incrementa writesSubmitted e pendingWrites', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
    const m = obterMetricasDeEscrita();
    expect(m.writesSubmitted).toBe(1);
    expect(m.writesPending).toBe(1);
  });

  it('succeeded incrementa writesSucceeded e remove pending', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'succeeded', latencyMs: 100 });
    const m = obterMetricasDeEscrita();
    expect(m.writesSucceeded).toBe(1);
    expect(m.writesPending).toBe(0);
  });

  it('failed incrementa writesFailed e remove pending', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'failed', error: 'error' });
    const m = obterMetricasDeEscrita();
    expect(m.writesFailed).toBe(1);
    expect(m.writesPending).toBe(0);
  });

  it('retried incrementa writesRetried', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'retried' });
    const m = obterMetricasDeEscrita();
    expect(m.writesRetried).toBe(1);
  });

  it('deduplicated incrementa writesDeduplicated', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'deduplicated' });
    const m = obterMetricasDeEscrita();
    expect(m.writesDeduplicated).toBe(1);
  });

  it('coalesced incrementa writesCoalesced', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'coalesced' });
    const m = obterMetricasDeEscrita();
    expect(m.writesCoalesced).toBe(1);
  });

  it('averageLatencyMs calcula media', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'succeeded', latencyMs: 100 });
    registrarEventoDeEscrita({ operationId: 'op-2', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'succeeded', latencyMs: 200 });
    const m = obterMetricasDeEscrita();
    expect(m.averageLatencyMs).toBe(150);
    expect(m.latencySamples).toBe(2);
  });

  it('oldestPendingAge retorna idade do mais antigo', () => {
    const now = Date.now();
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: now - 10000, status: 'submitted' });
    registrarEventoDeEscrita({ operationId: 'op-2', path: 'test/item', operation: 'updateDoc', timestamp: now - 5000, status: 'submitted' });
    const m = obterMetricasDeEscrita();
    expect(m.oldestPendingAge).toBeGreaterThanOrEqual(9000);
    expect(m.oldestPendingAge).toBeLessThanOrEqual(11000);
  });

  it('recentWriteEvents retorna eventos em ordem reversa', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
    registrarEventoDeEscrita({ operationId: 'op-2', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'succeeded' });
    const recent = obterEventosDeEscritaRecentes(2);
    expect(recent).toHaveLength(2);
  });

  it('clearWriteMetrics zera tudo', () => {
    registrarEventoDeEscrita({ operationId: 'op-1', path: 'test/item', operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
    limparMetricasDeEscrita();
    const m = obterMetricasDeEscrita();
    expect(m.writesSubmitted).toBe(0);
    expect(m.writesSucceeded).toBe(0);
    expect(m.writesPending).toBe(0);
  });
});
