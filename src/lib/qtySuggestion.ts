import type { HistoryRecord } from '@/types';

const DEFAULT_LOOKBACK = 3;
const MIN_OCCURRENCES = 2;
const MAX_VARIANCE_RATIO = 0.6;

// Pre-built index keyed by month range, reused across lookups
interface HistoryIndex {
  months: HistoryRecord[];
  wordMap: Map<string, { name: string; qty: number; monthId: string }[]>;
}

let indexCache: { key: string; index: HistoryIndex } | null = null;

function buildIndex(history: HistoryRecord[], lookback: number): HistoryIndex {
  const sorted = [...history].sort((a, b) => (a.id > b.id ? -1 : 1));
  const recent = sorted.slice(0, lookback);
  const wordMap = new Map<string, { name: string; qty: number; monthId: string }[]>();

  for (const month of recent) {
    for (const item of month.items) {
      if (item.status !== 'bought' && item.status !== 'pending') continue;
      if (!item.name || item.qty < 1) continue;

      const normalized = item.name.toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (normalized.length < 2) continue;

      const parts = normalized.split(/\s+/);
      for (const part of parts) {
        if (part.length < 2) continue;
        let bucket = wordMap.get(part);
        if (!bucket) {
          bucket = [];
          wordMap.set(part, bucket);
        }
        bucket.push({ name: item.name, qty: item.qty, monthId: month.id });
      }
    }
  }

  return { months: recent, wordMap };
}

function getOrBuildIndex(history: HistoryRecord[], lookback: number): HistoryIndex {
  const key = `${lookback}:${history.length}:${history[0]?.id ?? ''}`;
  if (indexCache && indexCache.key === key) return indexCache.index;
  const index = buildIndex(history, lookback);
  indexCache = { key, index };
  return index;
}

export interface FingerprintMatch {
  name: string;
  qty: number;
  monthId: string;
}

export function findFingerprintMatches(
  fingerprint: string,
  history: HistoryRecord[],
  lookback: number = DEFAULT_LOOKBACK,
): FingerprintMatch[] {
  if (!fingerprint || history.length === 0) return [];

  const idx = getOrBuildIndex(history, lookback);
  const fpParts = fingerprint.split('__').filter(Boolean);
  if (fpParts.length === 0) return [];

  const seen = new Set<string>();
  const matches: FingerprintMatch[] = [];

  for (const fpPart of fpParts) {
    if (fpPart.length < 2) continue;
    const bucket = idx.wordMap.get(fpPart);
    if (!bucket) continue;

    for (const entry of bucket) {
      const dedupKey = `${entry.monthId}::${entry.name}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      matches.push(entry);
    }
  }

  return matches;
}

export function computeQtySuggestion(
  fingerprint: string,
  history: HistoryRecord[],
  lookback: number = DEFAULT_LOOKBACK,
): number | null {
  if (!fingerprint || history.length < MIN_OCCURRENCES) return null;

  const matches = findFingerprintMatches(fingerprint, history, lookback);
  if (matches.length < MIN_OCCURRENCES) return null;

  const quantities = matches.map((m) => m.qty);

  // mode calculation
  if (quantities.length === 0) return null;

  const freq = new Map<number, number>();
  for (const v of quantities) {
    freq.set(v, (freq.get(v) ?? 0) + 1);
  }

  let maxFreq = 0;
  let modeValue = quantities[0];
  let modeCount = 0;

  for (const [value, count] of freq) {
    if (count > maxFreq) {
      maxFreq = count;
      modeValue = value;
      modeCount = count;
    }
  }

  if (modeCount < MIN_OCCURRENCES) return null;

  const uniqueValues = new Set(quantities);
  if (uniqueValues.size > 1) {
    const sorted = [...quantities].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const maxDeviation = Math.max(...quantities.map((v) => Math.abs(v - median)));
    if (median > 0 && maxDeviation / median > MAX_VARIANCE_RATIO) {
      return null;
    }
  }

  return modeValue;
}

// Invalidate the index cache when history changes structurally
export function invalidateQtyIndex(): void {
  indexCache = null;
}
