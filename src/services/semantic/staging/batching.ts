import type { HydrationJob, HydrationBatch, HydrationSchedulerState } from './types';

const MAX_BATCH_SIZE = 25;
const MAX_PENDING_BATCHES = 10;
const MIN_BATCH_INTERVAL_MS = 3000;

const pendingBatches: HydrationBatch[] = [];
let activeJobs = 0;
let totalScheduled = 0;
let totalSkipped = 0;
let totalRejected = 0;
let lastBatchAt = 0;

export function createBatch(jobs: HydrationJob[]): HydrationBatch | null {
  const now = Date.now();
  if (now - lastBatchAt < MIN_BATCH_INTERVAL_MS) return null;
  if (pendingBatches.length >= MAX_PENDING_BATCHES) return null;

  const batch: HydrationBatch = {
    jobs: jobs.slice(0, MAX_BATCH_SIZE),
    createdAt: now,
  };

  if (batch.jobs.length === 0) return null;

  pendingBatches.push(batch);
  lastBatchAt = now;
  totalScheduled += batch.jobs.length;
  return batch;
}

export function dequeueBatch(): HydrationBatch | null {
  if (pendingBatches.length === 0) return null;
  return pendingBatches.shift() ?? null;
}

export function incrementActiveJobs(delta: number): void {
  activeJobs += delta;
}

export function decrementActiveJobs(delta: number): void {
  activeJobs = Math.max(0, activeJobs - delta);
}

export function getMaxConcurrentJobs(): number {
  return MAX_BATCH_SIZE;
}

export function getSchedulerState(): HydrationSchedulerState {
  return {
    pendingBatches: pendingBatches.length,
    activeJobs,
    totalScheduled,
    totalSkipped,
    totalRejected,
  };
}

export function recordSkipped(count: number): void {
  totalSkipped += count;
}

export function recordRejected(count: number): void {
  totalRejected += count;
}

export function resetScheduler(): void {
  pendingBatches.length = 0;
  activeJobs = 0;
  totalScheduled = 0;
  totalSkipped = 0;
  totalRejected = 0;
  lastBatchAt = 0;
}
