export type SituacaoDeOperacaoDeEscrita = 'pending' | 'processing' | 'completed' | 'failed' | 'dead';
export type PrioridadeDeOperacaoDeEscrita = 'critical' | 'high' | 'medium' | 'low';
export type TipoDeOperacaoDeEscrita = 'setDoc' | 'updateDoc' | 'deleteDoc' | 'writeBatch';

/**
 * Entrada de um writeBatch pronta para a fila: o caminho do documento e o
 * payload serializável da operação. É o formato que a reprodução valida antes
 * de reaplicar (nenhum lote entra na fila sem este contrato).
 */
export interface EntradaDeLoteEnfileirada {
  type: 'set' | 'update' | 'delete';
  path: string;
  data?: Record<string, unknown>;
}

/** Dados aceitos pelo ponto único de escrita, por tipo de operação. */
export type DadosDeEscrita =
  | Record<string, unknown>
  | EntradaDeLoteEnfileirada[]
  | null;

export interface OperacaoDeEscrita {
  id: string;
  path: string;
  operation: TipoDeOperacaoDeEscrita;
  data: DadosDeEscrita;
  priority: PrioridadeDeOperacaoDeEscrita;
  status: SituacaoDeOperacaoDeEscrita;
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

export interface EventoDeEscrita {
  operationId: string;
  path: string;
  operation: TipoDeOperacaoDeEscrita;
  timestamp: number;
  status: 'submitted' | 'succeeded' | 'failed' | 'retried' | 'deduplicated' | 'coalesced' | 'skipped';
  latencyMs?: number;
  error?: string;
}

export interface EstadoDaConexao {
  estaOnline: boolean;
  lastOnlineAt: number | null;
  lastOfflineAt: number | null;
  firestoreReachable: boolean;
  lastProbeAt: number | null;
  probeLatencyMs: number | null;
}

export interface InstantaneoDeMetricasDeEscrita {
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

export interface DiagnosticoDeSaudeOffline {
  check: string;
  status: 'ok' | 'warning' | 'critical';
  value: unknown;
  message: string;
}
