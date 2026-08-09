export type WriteOperationStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'dead';
export type WriteOperationPriority = 'critical' | 'high' | 'medium' | 'low';
export type WriteOperationKind = 'setDoc' | 'updateDoc' | 'deleteDoc' | 'writeBatch';

export interface WriteOperation {
  id: string;
  path: string;
  operation: WriteOperationKind;
  data: unknown;
  priority: WriteOperationPriority;
  status: WriteOperationStatus;
  createdAt: number;
  attemptCount: number;
  maxAttempts: number;
  lastAttemptAt?: number;
  lastError?: string;
  deduplicationKey?: string;
  orderingGroup?: string;
  dataIntegrityHash?: string;
  /** Sala de origem da escrita, extraída do path (`salas/{roomId}/...`).
   *  Permite isolamento por sala: uma troca de sala nunca reencaminha
   *  mutações pendentes para o listener/documentos de outra sala. */
  roomId?: string;
}

export interface WriteEvent {
  operationId: string;
  path: string;
  operation: WriteOperationKind;
  timestamp: number;
  status: 'submitted' | 'succeeded' | 'failed' | 'retried' | 'deduplicated' | 'coalesced' | 'skipped';
  latencyMs?: number;
  error?: string;
}

export interface OfflineQueueConfig {
  maxQueueSize: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  enableDeduplication: boolean;
  enableCoalescing: boolean;
}

export const DEFAULT_OFFLINE_CONFIG: OfflineQueueConfig = {
  maxQueueSize: 500,
  maxRetries: 3,
  retryBaseDelayMs: 1000,
  retryMaxDelayMs: 60000,
  enableDeduplication: true,
  enableCoalescing: true,
};

export interface ConnectionState {
  isOnline: boolean;
  lastOnlineAt: number | null;
  lastOfflineAt: number | null;
  firestoreReachable: boolean;
  lastProbeAt: number | null;
  probeLatencyMs: number | null;
}

export interface WriteMetricsSnapshot {
  writesSubmitted: number;
  writesSucceeded: number;
  writesFailed: number;
  writesPending: number;
  writesRetried: number;
  writesDeduplicated: number;
  writesCoalesced: number;
  averageLatencyMs: number;
  latencySamples: number;
  pendingWrites: number;
  oldestPendingAge: number | null;
  /** Eventos de telemetria do ciclo do snapshot (prefixo `snapshot-`). */
  snapshotEventsLogged: number;
}

export interface OfflineHealthDiagnostic {
  check: string;
  status: 'ok' | 'warning' | 'critical';
  value: unknown;
  message: string;
}
