const MAX_HISTORY = 10_000;
const EVICTION_BATCH = 200;

interface DedupEntry {
  fingerprint: string;
  lastSeen: number;
}

const history = new Map<string, DedupEntry>();

export function deduplicateBatch(
  fingerprints: string[],
): string[] {
  const localSeen = new Set<string>();
  const result: string[] = [];

  for (const fp of fingerprints) {
    if (!fp) continue;
    if (localSeen.has(fp)) continue;
    if (history.has(fp)) continue;

    localSeen.add(fp);
    result.push(fp);
  }

  const now = Date.now();
  for (const fp of localSeen) {
    history.set(fp, { fingerprint: fp, lastSeen: now });
  }

  if (history.size > MAX_HISTORY) {
    const sorted = [...history.entries()].sort(
      ([, a], [, b]) => a.lastSeen - b.lastSeen,
    );
    const toDelete = sorted.slice(0, sorted.length - MAX_HISTORY);
    for (const [fp] of toDelete) history.delete(fp);
  }

  return result;
}

export function isDuplicateAcrossBatches(fingerprint: string): boolean {
  return history.has(fingerprint);
}

export function markAsProcessed(fingerprint: string): void {
  history.set(fingerprint, { fingerprint, lastSeen: Date.now() });
}

export function clearDedupHistory(): void {
  history.clear();
}

export function getDedupHistorySize(): number {
  return history.size;
}

export function getDedupStats(): { historySize: number; maxHistory: number } {
  return { historySize: history.size, maxHistory: MAX_HISTORY };
}

export function getAllDedupHistory(): Array<{ fingerprint: string; lastSeen: number }> {
  return [...history.values()].map(e => ({ fingerprint: e.fingerprint, lastSeen: e.lastSeen }));
}

export function bulkRestoreDedupHistory(entries: Array<{ fingerprint: string; lastSeen: number }>): void {
  for (const entry of entries) {
    if (!entry.fingerprint) continue;
    history.set(entry.fingerprint, { fingerprint: entry.fingerprint, lastSeen: entry.lastSeen });
  }
}
