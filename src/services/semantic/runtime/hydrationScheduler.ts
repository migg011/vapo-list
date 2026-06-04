import type { HydrationJob } from '../staging/types';
import { isSemanticCandidateSafe } from '../staging/guards';
import { isFeatureEnabled } from '../featureFlags';
import { lookupSemantic, registerFromRaw } from '../dictionary';
import { enqueueEnrichment } from '../enrichment/queue';
import { recordOccurrence, computeEscalatedConfidence } from '../confidenceEscalation';
import { normalizeProductName } from '../normalizer';
import { shadowCompare } from '../shadow';
import { recordSemanticMetric } from '../metrics';
import { DEFAULT_CATEGORIES } from '@/constants/categories';

import { acquireHydrationLock, releaseHydrationLock, releaseAllLocks } from './hydrationLocks';
import { recordHydration, clearAllCooldowns } from './hydrationCooldown';
import {
  shouldHydrateCandidate,
  markResolved,
  clearResolvedSet,
  enterReplayContext,
  exitReplayContext,
  isReplayContext,
} from './hydrationReplayGuard';
import { deduplicateBatch, clearDedupHistory } from './hydrationDedup';
import {
  recordPendingHydration,
  completePendingHydration,
  recordActiveHydration,
  completeActiveHydration,
  recordCandidate,
  recordDiscardedCandidate,
  isOverflow,
  canAcceptMoreCandidates,
  getOverflowLimits,
  resetOverflowState,
} from './hydrationOverflow';
import { incrementMetric, recordMetric, recordLatency, clearHydrationMetrics } from './hydrationMetrics';

const FALLBACK_CATEGORY = 'outros';
const MIN_OCCURRENCES_FOR_DICTIONARY = 3;
const MIN_OCCURRENCES_FOR_ENRICHMENT = 5;
const MAX_QUEUE_SIZE = 200;

interface QueuedJob extends HydrationJob {
  enqueuedAt: number;
}

const jobQueue: QueuedJob[] = [];
let isProcessing = false;

const occurrenceCache = new Map<string, number>();

function getCategoryLabel(categoryId: string): string {
  return DEFAULT_CATEGORIES.find(c => c.id === categoryId)?.name ?? FALLBACK_CATEGORY;
}

function getOccurrenceCount(fingerprint: string): number {
  return occurrenceCache.get(fingerprint) ?? 0;
}

function setOccurrenceCount(fingerprint: string, count: number): void {
  occurrenceCache.set(fingerprint, count);
}

export async function scheduleHydration(jobs: HydrationJob[]): Promise<void> {
  if (jobs.length === 0) return;
  if (!isFeatureEnabled('ENABLE_SEMANTIC_PIPELINE')) {
    for (const _ of jobs) incrementMetric('hydrationSkippedOverflow');
    return;
  }

  const filtered: HydrationJob[] = [];
  for (const job of jobs) {
    const guard = isSemanticCandidateSafe(job.rawName);
    if (!guard.safe) {
      incrementMetric('hydrationSkippedOverflow');
      recordSemanticMetric('hydration:rejected', {
        reason: guard.reason,
        rawName: job.rawName,
        fingerprint: job.fingerprint,
      });
      continue;
    }
    filtered.push(job);
  }

  if (filtered.length === 0) return;

  const fingerprints = filtered.map(j => j.fingerprint);
  const deduplicated = deduplicateBatch(fingerprints);

  if (!canAcceptMoreCandidates(deduplicated.length)) {
    for (const _ of deduplicated) {
      incrementMetric('hydrationSkippedOverflow');
      recordDiscardedCandidate();
    }
    recordSemanticMetric('hydration:batch:overflow', { count: deduplicated.length });
    return;
  }

  let enqueued = 0;

  for (const fp of deduplicated) {
    const job = filtered.find(j => j.fingerprint === fp);
    if (!job) continue;

    const decision = shouldHydrateCandidate({
      fingerprint: fp,
      isReplayed: isReplayContext(),
    });

    if (!decision.hydrate) {
      if (decision.reason === 'in_cooldown') {
        incrementMetric('hydrationSkippedCooldown');
        incrementMetric('hydrationCooldownHits');
      } else if (decision.reason === 'replay_blocked') {
        incrementMetric('hydrationSkippedReplay');
      } else if (decision.reason === 'duplicate_across_batches') {
        incrementMetric('hydrationSkippedDuplicate');
      } else if (decision.reason?.startsWith('already_')) {
        incrementMetric('hydrationSkippedDuplicate');
      } else {
        incrementMetric('hydrationSkippedOverflow');
      }
      continue;
    }

    if (!acquireHydrationLock(fp)) {
      incrementMetric('hydrationLockContention');
      recordDiscardedCandidate();
      continue;
    }

    jobQueue.push({ ...job, enqueuedAt: Date.now() });
    enqueued++;
    incrementMetric('hydrationScheduled');
    recordCandidate();
  }

  if (jobQueue.length > MAX_QUEUE_SIZE) {
    const overflow = jobQueue.splice(0, jobQueue.length - MAX_QUEUE_SIZE);
    incrementMetric('hydrationQueueOverflow', overflow.length);
    for (const j of overflow) {
      recordDiscardedCandidate();
      releaseHydrationLock(j.fingerprint);
    }
  }

  if (enqueued > 0) {
    incrementMetric('hydrationBatchSize');
    processQueue().catch((err) => {
      console.warn("[HydrationScheduler] processQueue failed:", err);
    });
  }
}

async function processQueue(): Promise<void> {
  if (isProcessing) return;
  isProcessing = true;

  while (jobQueue.length > 0) {
    if (isOverflow()) {
      incrementMetric('hydrationQueueOverflow');
      const drained = jobQueue.splice(0, jobQueue.length);
      for (const j of drained) {
        recordDiscardedCandidate();
        releaseHydrationLock(j.fingerprint);
      }
      break;
    }

    const job = jobQueue.shift();
    if (!job) break;

    if (isOverflow()) {
      incrementMetric('hydrationSkippedOverflow');
      releaseHydrationLock(job.fingerprint);
      continue;
    }

    incrementMetric('hydrationStarted');
    incrementMetric('hydrationActiveWorkers');
    recordPendingHydration();
    recordActiveHydration();

    const jobStart = Date.now();

    try {
      await processSingleJob(job);
      incrementMetric('hydrationCompleted');
      recordLatency('hydrationLatency', Date.now() - jobStart);
    } catch (err) {
      recordSemanticMetric('hydration:error', {
        fingerprint: job.fingerprint,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      completeActiveHydration();
      completePendingHydration();
      incrementMetric('hydrationActiveWorkers', -1);
      releaseHydrationLock(job.fingerprint);
      recordHydration(job.fingerprint);
      markResolved(job.fingerprint);
    }
  }

  isProcessing = false;
}

async function processSingleJob(job: HydrationJob): Promise<void> {
  console.log("[RUNTIME PROCESS JOB]", job.rawName, "len:", job.rawName.length);
  const { rawName, fingerprint, categoryId } = job;

  shadowCompare(rawName, rawName);

  const lookup = await lookupSemantic(rawName);

  if (lookup.hit && lookup.entry) {
    recordSemanticMetric('hydration:lookup:hit', { fingerprint });
    recordOccurrence(fingerprint);
    return;
  }

  const occurrenceCount = getOccurrenceCount(fingerprint) + 1;
  setOccurrenceCount(fingerprint, occurrenceCount);

  recordSemanticMetric('hydration:occurrence', { fingerprint, occurrences: occurrenceCount });

  if (occurrenceCount < MIN_OCCURRENCES_FOR_DICTIONARY) {
    recordSemanticMetric('hydration:deferred:insufficient_occurrences', {
      fingerprint,
      occurrences: occurrenceCount,
      threshold: MIN_OCCURRENCES_FOR_DICTIONARY,
    });
    return;
  }

  const catLabel = getCategoryLabel(categoryId);

  const confidence = computeEscalatedConfidence(
    fingerprint,
    { level: 'low', score: 0.3 },
    false,
  );

  registerFromRaw(rawName, categoryId, catLabel, 'heuristic', false);
  recordSemanticMetric('hydration:registered', {
    fingerprint,
    source: 'manual_parse',
    occurrences: occurrenceCount,
  });

  if (occurrenceCount >= MIN_OCCURRENCES_FOR_ENRICHMENT) {
    const enriched = enqueueEnrichment({
      fingerprint,
      rawName,
      categoryId,
      source: 'heuristic',
      confidence,
      occurrences: occurrenceCount,
      eligibleAt: Date.now(),
      status: 'pending',
    });

    if (enriched) {
      recordSemanticMetric('hydration:enqueued', { fingerprint, occurrences: occurrenceCount });
    } else {
      recordSemanticMetric('hydration:enqueue:skipped', {
        fingerprint,
        reason: 'queue_full_or_cooldown',
      });
    }
  }
}

export function resetSchedulerState(): void {
  jobQueue.length = 0;
  isProcessing = false;
  occurrenceCache.clear();
  releaseAllLocks();
  clearAllCooldowns();
  clearDedupHistory();
  clearResolvedSet();
  resetOverflowState();
  clearHydrationMetrics();
}

export { enterReplayContext, exitReplayContext, isReplayContext } from './hydrationReplayGuard';
