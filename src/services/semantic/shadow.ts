import { generateFingerprintString } from "./fingerprint";
import { isFeatureEnabled } from "./featureFlags";
import { stripAccents } from "./textUtils";

export interface ShadowComparison {
  rawName: string;
  oldNormalization: string;
  newCanonicalName: string;
  oldFingerprint: string;
  newFingerprint: string;
  diverges: boolean;
}

const shadowLog: ShadowComparison[] = [];
const MAX_SHADOW_LOG = 200;

export function shadowCompare(rawName: string, oldResult: string): ShadowComparison | null {
  if (!isFeatureEnabled("ENABLE_SHADOW_LOGGING")) return null;

  const newFp = generateFingerprintString(rawName);
  const oldFp = stripAccents(oldResult.toLowerCase())
    .replace(/[^a-z0-9]/g, "");

  const comparison: ShadowComparison = {
    rawName,
    oldNormalization: oldResult,
    newCanonicalName: oldResult,
    oldFingerprint: oldFp,
    newFingerprint: newFp,
    diverges: oldFp !== newFp.replace(/^v\d+__/, ""),
  };

  shadowLog.push(comparison);
  if (shadowLog.length > MAX_SHADOW_LOG) {
    shadowLog.shift();
  }

  return comparison;
}

export function getShadowLog(): readonly ShadowComparison[] {
  return shadowLog;
}

export function getDivergenceRate(): number {
  if (shadowLog.length === 0) return 0;
  const divergent = shadowLog.filter((c) => c.diverges).length;
  return divergent / shadowLog.length;
}

export function clearShadowLog(): void {
  shadowLog.length = 0;
}
