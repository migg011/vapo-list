import type { SemanticStatus } from '../staging/types';
import { isInCooldown } from './hydrationCooldown';
import { isDuplicateAcrossBatches } from './hydrationDedup';

const MAX_RESOLVED = 10_000;
const resolvedFingerprints = new Set<string>();

let _isReplayContext = false;

export function enterReplayContext(): void {
  _isReplayContext = true;
}

export function exitReplayContext(): void {
  _isReplayContext = false;
}

export function isReplayContext(): boolean {
  return _isReplayContext;
}

export function markResolved(fingerprint: string): void {
  if (!fingerprint) return;
  resolvedFingerprints.add(fingerprint);
  if (resolvedFingerprints.size > MAX_RESOLVED) {
    const first = resolvedFingerprints.values().next().value;
    if (first) resolvedFingerprints.delete(first);
  }
}

export function isResolved(fingerprint: string): boolean {
  return resolvedFingerprints.has(fingerprint);
}

export function clearResolvedSet(): void {
  resolvedFingerprints.clear();
}

export function getReplayGuardStats(): { resolved: number; maxResolved: number; isReplay: boolean } {
  return {
    resolved: resolvedFingerprints.size,
    maxResolved: MAX_RESOLVED,
    isReplay: _isReplayContext,
  };
}

export interface ShouldHydrateOptions {
  fingerprint: string;
  currentStatus?: SemanticStatus;
  isReplayed?: boolean;
  checkCooldown?: boolean;
  checkDuplicate?: boolean;
  checkResolved?: boolean;
}

export function shouldHydrateCandidate(options: ShouldHydrateOptions): {
  hydrate: boolean;
  reason?: string;
} {
  const {
    fingerprint,
    currentStatus,
    isReplayed: isReplayedOverride,
    checkCooldown = true,
    checkDuplicate = true,
    checkResolved = true,
  } = options;

  if (!fingerprint) {
    return { hydrate: false, reason: 'empty_fingerprint' };
  }

  if (isReplayedOverride ?? _isReplayContext) {
    return { hydrate: false, reason: 'replay_blocked' };
  }

  if (checkResolved && resolvedFingerprints.has(fingerprint)) {
    return { hydrate: false, reason: 'already_resolved' };
  }

  if (currentStatus === 'resolved' || currentStatus === 'enriched') {
    return { hydrate: false, reason: `already_${currentStatus}` };
  }

  if (checkDuplicate && isDuplicateAcrossBatches(fingerprint)) {
    return { hydrate: false, reason: 'duplicate_across_batches' };
  }

  if (checkCooldown && isInCooldown(fingerprint)) {
    return { hydrate: false, reason: 'in_cooldown' };
  }

  return { hydrate: true };
}

export function assertSemanticMonotonic(from: SemanticStatus | undefined, to: SemanticStatus): void {
  if (!from) return;
  if (from === 'enriched' && to !== 'enriched') {
    throw new Error(`Semantic status regression: cannot go from ${from} to ${to}`);
  }
  if (from === 'resolved' && to === 'local') {
    throw new Error(`Semantic status regression: cannot go from ${from} to ${to}`);
  }
}

export function isValidTransition(from: SemanticStatus | undefined, to: SemanticStatus): boolean {
  if (!from) return true;
  if (from === 'local') return to === 'resolved' || to === 'enriched';
  if (from === 'resolved') return to === 'enriched';
  return false;
}

export function getAllResolved(): string[] {
  return [...resolvedFingerprints];
}

export function bulkRestoreResolved(fingerprints: string[]): void {
  for (const fp of fingerprints) {
    if (fp) resolvedFingerprints.add(fp);
  }
  if (resolvedFingerprints.size > MAX_RESOLVED) {
    const sorted = [...resolvedFingerprints];
    const toDelete = sorted.slice(0, sorted.length - MAX_RESOLVED);
    for (const fp of toDelete) resolvedFingerprints.delete(fp);
  }
}
