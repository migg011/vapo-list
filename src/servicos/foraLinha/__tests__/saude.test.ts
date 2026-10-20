import { describe, it, expect, beforeEach } from 'vitest';
import { executarDiagnosticoDeSaudeOffline, obterResumoDeSaudeOffline } from '../saude';
import { limparMetricasDeEscrita } from '../metricas';

describe('health', () => {
  beforeEach(() => {
    limparMetricasDeEscrita();
  });

  it('o diagnóstico contém as verificações esperadas', () => {
    const diag = executarDiagnosticoDeSaudeOffline();
    const checks = diag.map(d => d.check);
    expect(checks).toContain('CONNECTIVITY');
    expect(checks).toContain('FIRESTORE_REACHABLE');
    expect(checks).toContain('PENDING_WRITES');
    expect(checks).toContain('WRITE_SUCCESS_RATE');
    expect(checks).toContain('WRITE_THROUGHPUT');
  });

  it('resumo saudável sem escritas pendentes', () => {
    const summary = obterResumoDeSaudeOffline();
    expect(summary).toHaveProperty('healthy');
    expect(summary).toHaveProperty('diagnostics');
    expect(Array.isArray(summary.diagnostics)).toBe(true);
  });
});
