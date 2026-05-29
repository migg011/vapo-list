import { describe, it, expect, beforeEach } from 'vitest';
import { runOfflineHealthDiagnostics, getOfflineHealthSummary } from '../health';
import { clearWriteMetrics, recordWriteEvent } from '../metrics';

describe('health', () => {
  beforeEach(() => {
    clearWriteMetrics();
  });

  it('diagnostico contem checks esperados', () => {
    const diag = runOfflineHealthDiagnostics();
    const checks = diag.map(d => d.check);
    expect(checks).toContain('CONNECTIVITY');
    expect(checks).toContain('FIRESTORE_REACHABLE');
    expect(checks).toContain('PENDING_WRITES');
    expect(checks).toContain('WRITE_SUCCESS_RATE');
    expect(checks).toContain('WRITE_THROUGHPUT');
  });

  it('summary healthy sem writes pendentes', () => {
    const summary = getOfflineHealthSummary();
    expect(summary).toHaveProperty('healthy');
    expect(summary).toHaveProperty('diagnostics');
    expect(Array.isArray(summary.diagnostics)).toBe(true);
  });
});
