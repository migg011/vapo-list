import type { DiagnosticoDeSaudeOffline } from './tipos';
import { obterMetricasDeEscrita } from './metricas';
import { obterEstadoDaConexao } from './conexao';
import { obterMetricasDeConflito } from './reconciliacao';

export function executarDiagnosticoDeSaudeOffline(): DiagnosticoDeSaudeOffline[] {
  const metrics = obterMetricasDeEscrita();
  const conn = obterEstadoDaConexao();
  const diagnostics: DiagnosticoDeSaudeOffline[] = [];

  diagnostics.push({
    check: 'CONNECTIVITY',
    status: conn.estaOnline ? 'ok' : 'critical',
    value: conn.estaOnline,
    message: conn.estaOnline ? 'Browser online' : 'Browser offline',
  });

  diagnostics.push({
    check: 'FIRESTORE_REACHABLE',
    status: conn.firestoreReachable ? 'ok' : 'critical',
    value: conn.firestoreReachable,
    message: conn.firestoreReachable ? 'Firestore reachable' : 'Firestore unreachable',
  });

  if (conn.probeLatencyMs !== null) {
    diagnostics.push({
      check: 'FIRESTORE_LATENCY',
      status: conn.probeLatencyMs > 2000 ? 'warning' : 'ok',
      value: Math.round(conn.probeLatencyMs),
      message: `Firestore probe: ${Math.round(conn.probeLatencyMs)}ms`,
    });
  }

  diagnostics.push({
    check: 'PENDING_WRITES',
    status: metrics.pendingWrites > 10 ? 'warning' : 'ok',
    value: metrics.writesPending,
    message: `${metrics.writesPending} writes pending`,
  });

  if (metrics.oldestPendingAge !== null) {
    const ageSec = Math.round(metrics.oldestPendingAge / 1000);
    diagnostics.push({
      check: 'OLDEST_PENDING_AGE',
      status: ageSec > 300 ? 'critical' : ageSec > 60 ? 'warning' : 'ok',
      value: ageSec,
      message: `Oldest pending write: ${ageSec}s ago`,
    });
  }

  diagnostics.push({
    check: 'WRITE_SUCCESS_RATE',
    status: metrics.writesSubmitted > 0 && metrics.writesFailed > metrics.writesSucceeded ? 'warning' : 'ok',
    value: metrics.writesSubmitted > 0
      ? Math.round((metrics.writesSucceeded / metrics.writesSubmitted) * 100)
      : 100,
    message: `Success rate: ${metrics.writesSubmitted > 0
      ? Math.round((metrics.writesSucceeded / metrics.writesSubmitted) * 100)
      : 100}%`,
  });

  diagnostics.push({
    check: 'AVERAGE_LATENCY',
    status: metrics.averageLatencyMs > 3000 ? 'warning' : 'ok',
    value: Math.round(metrics.averageLatencyMs),
    message: `Avg write latency: ${Math.round(metrics.averageLatencyMs)}ms (${metrics.latencySamples} samples)`,
  });

  diagnostics.push({
    check: 'WRITE_THROUGHPUT',
    status: 'ok',
    value: { submitted: metrics.writesSubmitted, succeeded: metrics.writesSucceeded, failed: metrics.writesFailed },
    message: `Submitted: ${metrics.writesSubmitted}, Succeeded: ${metrics.writesSucceeded}, Failed: ${metrics.writesFailed}`,
  });

  const conflictMetrics = obterMetricasDeConflito();
  diagnostics.push({
    check: 'CONFLICT_TOTAL',
    status: conflictMetrics.total > 5 ? 'warning' : 'ok',
    value: conflictMetrics.total,
    message: `Conflicts detected: ${conflictMetrics.total}`,
  });

  if (conflictMetrics.total > 0) {
    diagnostics.push({
      check: 'CONFLICT_RESOLUTION',
      status: 'ok',
      value: { lww: conflictMetrics.lww, resolved: conflictMetrics.resolved },
      message: `Resolved: ${conflictMetrics.resolved}, LWW: ${conflictMetrics.lww}`,
    });
  }

  return diagnostics;
}

export function obterResumoDeSaudeOffline(): { healthy: boolean; diagnostics: DiagnosticoDeSaudeOffline[] } {
  const diagnostics = executarDiagnosticoDeSaudeOffline();
  return {
    healthy: diagnostics.every(d => d.status !== 'critical'),
    diagnostics,
  };
}
