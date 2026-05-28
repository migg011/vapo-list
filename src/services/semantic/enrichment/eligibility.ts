import type { SemanticDictionaryEntry } from "../types";
import type { EnrichmentItem } from "./types";

export function isEligibleForEnrichment(entry: SemanticDictionaryEntry): boolean {
  if (entry.reviewed) return false;
  if (entry.source === "manual") return false;
  if (entry.confidence.level === "high" && entry.confidence.score >= 0.9) return false;
  return true;
}

export function createEnrichmentItem(
  entry: SemanticDictionaryEntry,
  occurrences: number
): EnrichmentItem {
  return {
    fingerprint: entry.canonicalFingerprint,
    rawName: entry.canonicalName,
    categoryId: entry.categoryId,
    source: entry.source,
    confidence: entry.confidence,
    occurrences,
    eligibleAt: Date.now(),
    status: "pending",
  };
}
