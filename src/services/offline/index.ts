export type {
  WriteOperation,
  WriteOperationStatus,
  WriteOperationPriority,
  WriteOperationKind,
  WriteEvent,
  OfflineQueueConfig,
  ConnectionState,
  WriteMetricsSnapshot,
  OfflineHealthDiagnostic,
} from './types';

export { DEFAULT_OFFLINE_CONFIG } from './types';

export {
  recordWriteEvent,
  getWriteMetrics,
  getRecentWriteEvents,
  clearWriteMetrics,
  flushWriteMetrics,
} from './metrics';

export {
  getConnectionState,
  isFirestoreReachable,
  onConnectionChange,
  probeConnection,
} from './connection';

export {
  runOfflineHealthDiagnostics,
  getOfflineHealthSummary,
} from './health';

export {
  isOfflineFeatureEnabled,
  setOfflineFeatureFlag,
  getAllOfflineFlags,
  resetOfflineFlags,
} from './featureFlags';

export {
  saveWrite,
  getPendingWrites,
  getWriteById,
  updateWriteStatus,
  removeWrite,
  getQueueSize,
  clearAllWrites,
  getQueueStats,
  getWritesByDeduplicationKey,
  resetProcessingToPending,
  countDeadWrites,
  removeDeadWritesOlderThan,
  retryDeadWrite,
} from './storage';

export {
  enqueueWrite,
  dequeueNext,
  completeWrite,
  failWrite,
  getPendingCount,
  getNextRetryDelay,
  setupMultiTabCoordination,
} from './queue';

export {
  startReplayScheduler,
  stopReplayScheduler,
  isReplayRunning,
} from './replay';

export {
  writeThrough,
} from './writeThrough';

export {
  markIncrement,
  markTimestamp,
  deserializeForFirestore,
  extractIncrementDelta,
} from './serializer';

export {
  detectAndReconcile,
  getSyncState,
  setSyncState,
  clearSyncState,
  getConflictMetrics,
} from './reconciliation';

export {
  broadcastWrite,
  onBroadcast,
  getBroadcastTabId,
} from './broadcast';
