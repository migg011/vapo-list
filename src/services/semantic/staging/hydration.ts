import type { HydrationJob } from './types';
import { isSemanticCandidateSafe } from './guards';
import { createBatch, dequeueBatch, decrementActiveJobs, incrementActiveJobs, recordSkipped, recordRejected, getSchedulerState } from './batching';
import { isFeatureEnabled } from '../featureFlags';
import { lookupSemantic, registerFromRaw } from '../dictionary';
import { enqueueEnrichment } from '../enrichment/queue';
import { recordOccurrence, computeEscalatedConfidence } from '../confidenceEscalation';
import { normalizeProductName } from '../normalizer';
import { shadowCompare } from '../shadow';
import { recordSemanticMetric } from '../metrics';
import { DEFAULT_CATEGORIES } from '@/constants/categories';

const FALLBACK_CATEGORY = 'outros';
const MIN_OCCURRENCES_FOR_DICTIONARY = 3;
const MIN_OCCURRENCES_FOR_ENRICHMENT = 5;

const occurrenceCache = new Map<string, number>();
const pendingHydration = new Set<string>();

export function isPendingHydration(fp: string): boolean {
  return pendingHydration.has(fp);
}

export function markPendingHydration(fp: string): void {
  pendingHydration.add(fp);
}

export function clearPendingHydration(fp: string): void {
  pendingHydration.delete(fp);
}

export function resetPendingHydration(): void {
  pendingHydration.clear();
}

function getCategoryLabel(categoryId: string): string {
  return DEFAULT_CATEGORIES.find(c => c.id === categoryId)?.name ?? FALLBACK_CATEGORY;
}

export async function scheduleSemanticHydration(jobs: HydrationJob[]): Promise<void> {
  if (jobs.length === 0) return;
  if (!isFeatureEnabled('ENABLE_SEMANTIC_PIPELINE')) {
    recordSkipped(jobs.length);
    return;
  }

  const filtered: HydrationJob[] = [];
  for (const job of jobs) {
    const guard = isSemanticCandidateSafe(job.rawName);
    if (!guard.safe) {
      recordRejected(1);
      recordSemanticMetric('hydration:rejected', { reason: guard.reason, rawName: job.rawName, fingerprint: job.fingerprint });
      continue;
    }
    filtered.push(job);
  }

  if (filtered.length === 0) return;

  const batch = createBatch(filtered);
  if (!batch) {
    recordSkipped(filtered.length);
    recordSemanticMetric('hydration:batch:deferred', { count: filtered.length });
    return;
  }

  recordSemanticMetric('hydration:batch:created', { batchSize: batch.jobs.length, pendingBatches: getSchedulerState().pendingBatches });

  processBatch(batch).catch((err) => {
    console.warn("[Hydration] processBatch (enqueue) failed:", err);
  });
}

async function processBatch(batch: { jobs: HydrationJob[]; createdAt: number }): Promise<void> {
  incrementActiveJobs(batch.jobs.length);
  recordSemanticMetric('hydration:batch:processing', { batchSize: batch.jobs.length });

  await Promise.allSettled(batch.jobs.map(job => processSingleJob(job)));

  decrementActiveJobs(batch.jobs.length);

  const next = dequeueBatch();
  if (next) {
    processBatch(next).catch((err) => {
      console.warn("[Hydration] processBatch (chain) failed:", err);
    });
  }
}

async function processSingleJob(job: HydrationJob): Promise<void> {
  console.log("[PROCESS JOB]", job.rawName, "len:", job.rawName.length);
  try {
    const { rawName, fingerprint, categoryId } = job;

    shadowCompare(rawName, rawName);

    const lookup = await lookupSemantic(rawName);
    console.log("[LOOKUP]", rawName, "hit:", lookup.hit, "occurrences:", getHydrationOccurrences(fingerprint));

    if (lookup.hit && lookup.entry) {
      recordSemanticMetric('hydration:lookup:hit', { fingerprint });
      recordOccurrence(fingerprint);

      const currentOccurrences = occurrenceCache.get(fingerprint) ?? 0;
      occurrenceCache.set(fingerprint, currentOccurrences + 1);
      return;
    }

    const currentOccurrences = (occurrenceCache.get(fingerprint) ?? 0) + 1;
    occurrenceCache.set(fingerprint, currentOccurrences);

    recordSemanticMetric('hydration:occurrence', { fingerprint, occurrences: currentOccurrences });

    console.log("[OCCURRENCES]", rawName, currentOccurrences, "/", MIN_OCCURRENCES_FOR_DICTIONARY);

    if (currentOccurrences < MIN_OCCURRENCES_FOR_DICTIONARY) {
      recordSemanticMetric('hydration:deferred:insufficient_occurrences', {
        fingerprint,
        occurrences: currentOccurrences,
        threshold: MIN_OCCURRENCES_FOR_DICTIONARY,
      });
      return;
    }

    const normalized = normalizeProductName(rawName);
    const catLabel = getCategoryLabel(categoryId);

    const confidence = computeEscalatedConfidence(
      fingerprint,
      { level: 'low', score: 0.3 },
      false,
    );

    console.log("[REGISTER CALL]", rawName, categoryId, currentOccurrences);
    console.log("[HYDRATION] registering", rawName, categoryId, currentOccurrences);
    registerFromRaw(rawName, categoryId, catLabel, 'heuristic', false);
    recordSemanticMetric('hydration:registered', { fingerprint, source: 'manual_parse', occurrences: currentOccurrences });

    if (currentOccurrences >= MIN_OCCURRENCES_FOR_ENRICHMENT) {
      const enriched = enqueueEnrichment({
        fingerprint,
        rawName,
        categoryId,
        source: 'heuristic',
        confidence,
        occurrences: currentOccurrences,
        eligibleAt: Date.now(),
        status: 'pending',
      });

      if (enriched) {
        recordSemanticMetric('hydration:enqueued', { fingerprint, occurrences: currentOccurrences });
      } else {
        recordSemanticMetric('hydration:enqueue:skipped', { fingerprint, reason: 'queue_full_or_cooldown' });
      }
    }
  } catch (err) {
    recordSemanticMetric('hydration:error', {
      fingerprint: job.fingerprint,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    clearPendingHydration(fingerprint);
  }
}

export function getHydrationOccurrences(fingerprint: string): number {
  return occurrenceCache.get(fingerprint) ?? 0;
}

export function resetHydrationState(): void {
  occurrenceCache.clear();
}
