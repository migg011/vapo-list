import { normalizeProductName } from "./normalizer";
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

  const semantic = normalizeProductName(rawName);
  const oldFp = stripAccents(oldResult.toLowerCase())
    .replace(/[^a-z0-9]/g, "");
  const newFp = semantic.fingerprint;
  const newFpNormalized = newFp.replace(/^v\d+__/, "");

  const comparison: ShadowComparison = {
    rawName,
    oldNormalization: oldResult,
    newCanonicalName: semantic.canonicalName,
    oldFingerprint: oldFp,
    newFingerprint: newFp,
    diverges: oldFp !== newFpNormalized,
  };

  shadowLog.push(comparison);
  if (shadowLog.length > MAX_SHADOW_LOG) {
    shadowLog.shift();
  }

  if (comparison.diverges && typeof console !== "undefined") {
    console.debug("[Semantic Shadow] DIVERGENCE:", {
      raw: rawName,
      old: oldResult,
      new: semantic.canonicalName,
      oldFp: oldFp,
      newFp: newFp,
    });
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
