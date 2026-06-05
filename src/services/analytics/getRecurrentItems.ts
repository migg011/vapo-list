import { generateFingerprintString } from "@/services/semantic/fingerprint";
import type { Item } from "@/types";

export const SCORE_WINDOW_30D = 30 * 24 * 60 * 60 * 1000;
export const SCORE_WINDOW_90D = 90 * 24 * 60 * 60 * 1000;
export const SCORE_MULTIPLIER_RECENT = 1.5;
export const SCORE_MULTIPLIER_NORMAL = 1.0;
export const SCORE_MULTIPLIER_STALE = 0.5;
export const TOP_N = 30;

export interface SuggestedItem {
  fingerprint: string;
  name: string;
  categoryId: string;
  score: number;
  qty: number;
  price?: number;
  lastSeen: number;
  occurrences: number;
}

function recencyMultiplier(timestamp: number, now: number): number {
  const age = now - timestamp;
  if (age <= SCORE_WINDOW_30D) return SCORE_MULTIPLIER_RECENT;
  if (age <= SCORE_WINDOW_90D) return SCORE_MULTIPLIER_NORMAL;
  return SCORE_MULTIPLIER_STALE;
}

function modeValue(
  items: Array<{ qty: number; createdAt?: number }>,
): number {
  if (items.length === 0) return 1;
  const freq = new Map<number, { count: number; mostRecent: number }>();
  for (const { qty, createdAt } of items) {
    const entry = freq.get(qty) ?? { count: 0, mostRecent: 0 };
    entry.count++;
    if (createdAt !== undefined && createdAt > entry.mostRecent) {
      entry.mostRecent = createdAt;
    }
    freq.set(qty, entry);
  }
  const sorted = [...freq.entries()].sort((a, b) => {
    if (b[1].count !== a[1].count) return b[1].count - a[1].count;
    return b[1].mostRecent - a[1].mostRecent;
  });
  return sorted[0][0];
}

function medianPrice(prices: (number | undefined)[]): number | undefined {
  const valid = prices.filter((p): p is number => p !== undefined && p > 0);
  if (valid.length === 0) return undefined;
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

export function getRecurrentItems(items: Item[]): SuggestedItem[] {
  if (items.length === 0) return [];

  const now = Date.now();
  const groups = new Map<string, Item[]>();

  for (const item of items) {
    const key = item.canonicalFingerprint ?? generateFingerprintString(item.name);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }

  const scored: SuggestedItem[] = [];

  for (const [fingerprint, group] of groups) {
    const timestamps = group.map((i) => (i.createdAt ?? 0));
    const lastSeen = Math.max(...timestamps);
    const recencyScore = timestamps.reduce(
      (sum, ts) => sum + recencyMultiplier(ts, now),
      0,
    );
    const frequencyScore = Math.log(group.length + 1);
    const score = recencyScore * frequencyScore;

    const qty = modeValue(group.map((i) => ({ qty: i.qty, createdAt: i.createdAt })));

    const prices = group.map((i) => i.price);
    const price = medianPrice(prices);

    const names = group.map((i) => i.name);
    const name = names.reduce((a, b) => (a.length >= b.length ? a : b));

    const newest = group.reduce((a, b) => {
      const at = a.createdAt ?? 0;
      const bt = b.createdAt ?? 0;
      return at >= bt ? a : b;
    });

    scored.push({
      fingerprint,
      name,
      categoryId: newest.categoryId,
      score,
      qty,
      price,
      lastSeen,
      occurrences: group.length,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, TOP_N);
}
