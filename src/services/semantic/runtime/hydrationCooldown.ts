const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_COOLDOWN_ENTRIES = 10_000;
const EVICTION_BATCH = 200;

interface CooldownEntry {
  fingerprint: string;
  hydratedAt: number;
  ttl: number;
}

const cooldownMap = new Map<string, CooldownEntry>();

function evict(): void {
  if (cooldownMap.size <= MAX_COOLDOWN_ENTRIES) return;
  const now = Date.now();
  let evicted = 0;
  for (const [fp, entry] of cooldownMap) {
    if (entry.ttl <= now) {
      cooldownMap.delete(fp);
      evicted++;
      if (evicted >= EVICTION_BATCH) break;
    }
  }
  if (cooldownMap.size > MAX_COOLDOWN_ENTRIES) {
    const sorted = [...cooldownMap.entries()].sort(
      ([, a], [, b]) => a.hydratedAt - b.hydratedAt,
    );
    const toDelete = sorted.slice(0, sorted.length - MAX_COOLDOWN_ENTRIES);
    for (const [fp] of toDelete) cooldownMap.delete(fp);
  }
}

export function recordHydration(fingerprint: string, cooldownMs: number = DEFAULT_COOLDOWN_MS): void {
  if (!fingerprint) return;
  const now = Date.now();
  cooldownMap.set(fingerprint, {
    fingerprint,
    hydratedAt: now,
    ttl: now + cooldownMs,
  });
  evict();
}

export function isInCooldown(fingerprint: string): boolean {
  if (!fingerprint) return false;
  const entry = cooldownMap.get(fingerprint);
  if (!entry) return false;
  if (Date.now() >= entry.ttl) {
    cooldownMap.delete(fingerprint);
    return false;
  }
  return true;
}

export function getCooldownRemainingMs(fingerprint: string): number {
  if (!fingerprint) return 0;
  const entry = cooldownMap.get(fingerprint);
  if (!entry) return 0;
  const remaining = entry.ttl - Date.now();
  if (remaining <= 0) {
    cooldownMap.delete(fingerprint);
    return 0;
  }
  return remaining;
}

export function clearCooldown(fingerprint: string): void {
  cooldownMap.delete(fingerprint);
}

export function clearAllCooldowns(): void {
  cooldownMap.clear();
}

export function getCooldownStats(): { entries: number; maxEntries: number } {
  return { entries: cooldownMap.size, maxEntries: MAX_COOLDOWN_ENTRIES };
}

export function getCooldownPressure(): number {
  return Math.min(1, cooldownMap.size / MAX_COOLDOWN_ENTRIES);
}

export function getAllCooldowns(): Array<{ fingerprint: string; hydratedAt: number; ttl: number }> {
  const now = Date.now();
  const result: Array<{ fingerprint: string; hydratedAt: number; ttl: number }> = [];
  for (const [, entry] of cooldownMap) {
    if (entry.ttl > now) {
      result.push({ fingerprint: entry.fingerprint, hydratedAt: entry.hydratedAt, ttl: entry.ttl });
    }
  }
  return result;
}

export function bulkRestoreCooldowns(entries: Array<{ fingerprint: string; hydratedAt: number; ttl: number }>): void {
  const now = Date.now();
  for (const entry of entries) {
    if (!entry.fingerprint) continue;
    if (entry.ttl > now) {
      cooldownMap.set(entry.fingerprint, { fingerprint: entry.fingerprint, hydratedAt: entry.hydratedAt, ttl: entry.ttl });
    }
  }
}
