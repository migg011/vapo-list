export { scheduleHydration, resetSchedulerState, enterReplayContext, exitReplayContext, isReplayContext } from './hydrationScheduler';
export { acquireHydrationLock, releaseHydrationLock, isLocked, isLocallyLocked, isRemotelyLocked, getLockStats, releaseAllLocks } from './hydrationLocks';
export { recordHydration, isInCooldown, getCooldownRemainingMs, clearCooldown, clearAllCooldowns, getCooldownStats, getCooldownPressure, getAllCooldowns, bulkRestoreCooldowns } from './hydrationCooldown';
export { deduplicateBatch, isDuplicateAcrossBatches, markAsProcessed, clearDedupHistory, getDedupHistorySize, getDedupStats, getAllDedupHistory, bulkRestoreDedupHistory } from './hydrationDedup';
export { shouldHydrateCandidate, markResolved, isResolved, clearResolvedSet, getReplayGuardStats, assertSemanticMonotonic, isValidTransition, getAllResolved, bulkRestoreResolved } from './hydrationReplayGuard';
export { recordCandidate, recordDiscardedCandidate, isOverflow, canAcceptMoreCandidates, getOverflowLimits, getOverflowStats, resetOverflowState, getOverflowWindow, restoreOverflowWindow } from './hydrationOverflow';
export { incrementMetric, recordMetric, recordLatency, getHydrationMetrics, clearHydrationMetrics, getHydrationCounter, getHydrationMetricNames, getAllCounters, bulkRestoreCounters } from './hydrationMetrics';
export { getHydrationHealth } from './hydrationHealth';
export type { HealthStatus, HydrationHealthDiagnostics } from './hydrationHealth';
