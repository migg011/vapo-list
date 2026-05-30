import { generateFingerprintString } from '../fingerprint';
import { isFeatureEnabled } from '../featureFlags';
import { deduplicateCandidates } from './dedup';
import { scheduleSemanticHydration, isPendingHydration, markPendingHydration } from './hydration';
import { getL1Entry } from '../dictionary';
import type { SemanticCandidate, StagingResult, ParsedItemWithStatus } from './types';

const MIN_NAME_LENGTH = 2;

export function collectSemanticCandidates(
  parsedNames: Array<{ rawName: string; categoryId: string }>,
): SemanticCandidate[] {
  if (!isFeatureEnabled('ENABLE_SEMANTIC_PIPELINE')) return [];

  const candidates: SemanticCandidate[] = [];
  const now = Date.now();

  for (const { rawName, categoryId } of parsedNames) {
    if (!rawName || rawName.length < MIN_NAME_LENGTH) continue;

    const fingerprint = generateFingerprintString(rawName);
    if (!fingerprint) continue;

    // Guard 1 — Estado Estável: item já registrado no dicionário L1
    if (getL1Entry(fingerprint)) continue;

    // Guard 2 — Job In-Flight: item já na fila de hidratação pendente
    if (isPendingHydration(fingerprint)) continue;
    markPendingHydration(fingerprint);

    candidates.push({
      rawName,
      fingerprint,
      categoryId,
      source: 'manual_parse',
      createdAt: now,
    });
  }

  const deduplicated = deduplicateCandidates(candidates);
  return deduplicated;
}

export function attachSemanticStatus(
  rawName: string,
  _categoryId: string,
): ParsedItemWithStatus['semantic'] {
  if (!isFeatureEnabled('ENABLE_SEMANTIC_PIPELINE')) return undefined;

  const fingerprint = generateFingerprintString(rawName);
  if (!fingerprint) return undefined;

  return {
    status: 'local',
    fingerprint,
    rawName,
    source: 'manual_parse',
  };
}

export async function hydrateAllCandidates(candidates: SemanticCandidate[]): Promise<void> {
  console.log("[HYDRATION ENTRY]", candidates.length);
  if (candidates.length === 0) return;
  if (!isFeatureEnabled('ENABLE_SEMANTIC_PIPELINE')) return;

  const jobs = candidates.map(c => {
    if (c.rawName && c.fingerprint) {
      const expectedFp = generateFingerprintString(c.rawName);
      if (expectedFp !== c.fingerprint) {
        console.warn("[FP MISMATCH]", c.rawName, c.fingerprint, expectedFp);
      }
    }
    return {
      rawName: c.rawName,
      fingerprint: c.fingerprint,
      categoryId: c.categoryId,
      eligibleAt: c.createdAt,
    };
  });

  await scheduleSemanticHydration(jobs);
}
