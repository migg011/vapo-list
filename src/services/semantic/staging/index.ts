export { collectSemanticCandidates, attachSemanticStatus, hydrateAllCandidates } from './staging';
export { deduplicateCandidates, resetDedupSession, getDedupStats } from './dedup';
export { scheduleSemanticHydration, getHydrationOccurrences, resetHydrationState } from './hydration';
export { isSemanticCandidateSafe } from './guards';
export { getSchedulerState, resetScheduler } from './batching';
export type {
  SemanticCandidate,
  SemanticStatus,
  StagingResult,
  ParsedItemWithStatus,
  HydrationJob,
  HydrationBatch,
  HydrationSchedulerState,
} from './types';
