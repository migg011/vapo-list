const MAX_PENDING_HYDRATIONS = 200;
const MAX_CONCURRENT_HYDRATIONS = 10;
const MAX_CANDIDATES_PER_BATCH = 25;
const MAX_GLOBAL_COOLDOWN_ENTRIES = 10_000;
const OVERFLOW_WINDOW_MS = 60_000;

interface OverflowWindow {
  startTime: number;
  candidateCount: number;
  discardedCount: number;
}

let currentWindow: OverflowWindow = {
  startTime: Date.now(),
  candidateCount: 0,
  discardedCount: 0,
};

let pendingHydrations = 0;
let activeHydrations = 0;

function resetWindowIfNeeded(): void {
  if (Date.now() - currentWindow.startTime > OVERFLOW_WINDOW_MS) {
    currentWindow = { startTime: Date.now(), candidateCount: 0, discardedCount: 0 };
  }
}

export function recordPendingHydration(): void {
  pendingHydrations++;
}

export function completePendingHydration(): void {
  pendingHydrations = Math.max(0, pendingHydrations - 1);
}

export function recordActiveHydration(): void {
  activeHydrations++;
}

export function completeActiveHydration(): void {
  activeHydrations = Math.max(0, activeHydrations - 1);
}

export function recordCandidate(): void {
  resetWindowIfNeeded();
  currentWindow.candidateCount++;
}

export function recordDiscardedCandidate(): void {
  resetWindowIfNeeded();
  currentWindow.discardedCount++;
}

export function isOverflow(): boolean {
  resetWindowIfNeeded();
  if (pendingHydrations >= MAX_PENDING_HYDRATIONS) return true;
  if (activeHydrations >= MAX_CONCURRENT_HYDRATIONS) return true;
  if (currentWindow.discardedCount > currentWindow.candidateCount * 0.5 && currentWindow.candidateCount > 100) return true;
  return false;
}

export function canAcceptMoreCandidates(batchCount: number): boolean {
  resetWindowIfNeeded();
  if (batchCount > MAX_CANDIDATES_PER_BATCH) return false;
  return !isOverflow();
}

export function getOverflowLimits(): {
  maxPending: number;
  maxConcurrent: number;
  maxPerBatch: number;
  maxCooldownEntries: number;
} {
  return {
    maxPending: MAX_PENDING_HYDRATIONS,
    maxConcurrent: MAX_CONCURRENT_HYDRATIONS,
    maxPerBatch: MAX_CANDIDATES_PER_BATCH,
    maxCooldownEntries: MAX_GLOBAL_COOLDOWN_ENTRIES,
  };
}

export function getOverflowStats(): {
  pendingHydrations: number;
  activeHydrations: number;
  candidatesInWindow: number;
  discardedInWindow: number;
  overflowRate: number;
} {
  resetWindowIfNeeded();
  return {
    pendingHydrations,
    activeHydrations,
    candidatesInWindow: currentWindow.candidateCount,
    discardedInWindow: currentWindow.discardedCount,
    overflowRate: currentWindow.candidateCount > 0
      ? currentWindow.discardedCount / currentWindow.candidateCount
      : 0,
  };
}

export function resetOverflowState(): void {
  pendingHydrations = 0;
  activeHydrations = 0;
  currentWindow = { startTime: Date.now(), candidateCount: 0, discardedCount: 0 };
}

export function getOverflowWindow(): { startTime: number; candidateCount: number; discardedCount: number } {
  return { ...currentWindow };
}

export function restoreOverflowWindow(window: { startTime: number; candidateCount: number; discardedCount: number }): void {
  currentWindow = {
    startTime: window.startTime,
    candidateCount: Math.max(0, window.candidateCount),
    discardedCount: Math.max(0, window.discardedCount),
  };
}
