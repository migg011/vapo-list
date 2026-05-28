import type { EnrichmentItem, EnrichmentPriority } from "./types";

export function computePriority(item: EnrichmentItem): EnrichmentPriority {
  if (item.occurrences >= 20) return "high";
  if (item.occurrences >= 5) return "medium";
  return "low";
}

export function computePriorityScore(item: EnrichmentItem): number {
  let score = 0;
  score += Math.min(item.occurrences / 20, 1) * 40;
  if (item.confidence.level === "low") score += 30;
  else if (item.confidence.level === "medium") score += 15;
  score += Math.min((Date.now() - item.eligibleAt) / (86400000 * 7), 1) * 20;
  return Math.round(score * 100) / 100;
}
