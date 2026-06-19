const MAX_RPM = 10;
const WINDOW_MS = 60_000;
const MIN_INTERVAL_MS = WINDOW_MS / MAX_RPM;
const TOKEN_ESTIMATE_RATIO = 2.5;
const DEFAULT_TPM_THRESHOLD = 10_000;

const requestTimestamps: number[] = [];
let tpmThreshold = DEFAULT_TPM_THRESHOLD;

export function configureRateLimiter(threshold: number): void {
  tpmThreshold = threshold;
}

export function isRpmAvailable(): boolean {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  while (requestTimestamps.length > 0 && requestTimestamps[0] <= cutoff) {
    requestTimestamps.shift();
  }
  return requestTimestamps.length < MAX_RPM;
}

export function getRpmUsed(): number {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  while (requestTimestamps.length > 0 && requestTimestamps[0] <= cutoff) {
    requestTimestamps.shift();
  }
  return requestTimestamps.length;
}

export function getRpmRemaining(): number {
  return MAX_RPM - getRpmUsed();
}

export function recordRpmRequest(): void {
  requestTimestamps.push(Date.now());
}

export function estimateTpmForItems(items: Array<{ rawName: string }>): number {
  const totalChars = items.reduce((sum, item) => sum + item.rawName.length, 0);
  return Math.ceil(totalChars / TOKEN_ESTIMATE_RATIO);
}

export function isTpmWithinLimit(items: Array<{ rawName: string }>): boolean {
  return estimateTpmForItems(items) <= tpmThreshold;
}

export function splitBatchByTpm(
  items: Array<{ fingerprint: string; rawName: string }>,
  maxBatchSize: number
): Array<Array<{ fingerprint: string; rawName: string }>> {
  const batches: Array<Array<{ fingerprint: string; rawName: string }>> = [];
  let current: Array<{ fingerprint: string; rawName: string }> = [];
  let currentTpm = 0;

  for (const item of items) {
    const itemTpm = estimateTpmForItems([item]);
    const willExceedTpm = currentTpm + itemTpm > tpmThreshold;
    const willExceedSize = current.length >= maxBatchSize;

    if ((willExceedTpm || willExceedSize) && current.length > 0) {
      batches.push(current);
      current = [];
      currentTpm = 0;
    }
    current.push(item);
    currentTpm += itemTpm;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

export function getMinIntervalMs(): number {
  return MIN_INTERVAL_MS;
}

export function resetRateLimiter(): void {
  requestTimestamps.length = 0;
}
