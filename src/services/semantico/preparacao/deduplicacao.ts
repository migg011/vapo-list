import type { CandidatoSemantico } from './tipos';

const SESSION_MS = 30 * 60 * 1000;
const MAX_CANDIDATES_PER_SESSION = 500;

const sessionStart = Date.now();
const seenFingerprints = new Set<string>();
const seenCooldowns = new Map<string, number>();

export function deduplicarCandidatos(
  candidates: CandidatoSemantico[],
  cooldownMs: number = 60_000,
): CandidatoSemantico[] {
  const now = Date.now();
  const result: CandidatoSemantico[] = [];
  const localSeen = new Set<string>();

  for (const c of candidates) {
    if (result.length >= MAX_CANDIDATES_PER_SESSION) break;

    if (sessionStart + SESSION_MS < now) {
      seenFingerprints.clear();
    }

    if (seenFingerprints.has(c.fingerprint)) continue;
    if (localSeen.has(c.fingerprint)) continue;

    const cooldownUntil = seenCooldowns.get(c.fingerprint) ?? 0;
    if (c.createdAt < cooldownUntil) continue;

    localSeen.add(c.fingerprint);
    result.push(c);
  }

  for (const fp of localSeen) {
    seenFingerprints.add(fp);
    seenCooldowns.set(fp, now + cooldownMs);
  }

  return result;
}

export function reiniciarSessaoDeDeduplicacao(): void {
  seenFingerprints.clear();
  seenCooldowns.clear();
}

export function obterEstatisticasDeDeduplicacao(): { seenFingerprints: number; cooldowns: number } {
  return {
    seenFingerprints: seenFingerprints.size,
    cooldowns: seenCooldowns.size,
  };
}
