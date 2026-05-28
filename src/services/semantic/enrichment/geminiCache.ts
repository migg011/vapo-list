import type { GeminiEnrichmentResult } from "./geminiTypes";
import { isFeatureEnabled } from "../featureFlags";

const DEFAULT_TTL_MS = 3_600_000;
const MAX_CACHE_SIZE = 500;

let ttlMs = DEFAULT_TTL_MS;

interface CacheEntry {
  result: GeminiEnrichmentResult;
  cachedAt: number;
  normalizerVersion: string;
}

const cache = new Map<string, CacheEntry>();

export function configureGeminiCache(ttlOverrideMs: number): void {
  ttlMs = ttlOverrideMs;
}

export function getCachedResult(
  fingerprint: string,
  normalizerVersion: string
): GeminiEnrichmentResult | null {
  if (!isFeatureEnabled("ENABLE_GEMINI_CACHE")) return null;

  const entry = cache.get(fingerprint);
  if (!entry) return null;
  if (entry.normalizerVersion !== normalizerVersion) {
    cache.delete(fingerprint);
    return null;
  }
  if (Date.now() - entry.cachedAt > ttlMs) {
    cache.delete(fingerprint);
    return null;
  }
  return entry.result;
}

export function setCachedResult(
  fingerprint: string,
  result: GeminiEnrichmentResult,
  normalizerVersion: string
): void {
  if (!isFeatureEnabled("ENABLE_GEMINI_CACHE")) return;

  if (cache.size >= MAX_CACHE_SIZE) {
    const oldest = cache.entries().next();
    if (oldest.value) {
      cache.delete(oldest.value[0]);
    }
  }

  cache.set(fingerprint, {
    result,
    cachedAt: Date.now(),
    normalizerVersion,
  });
}

export function getGeminiCacheStats(): {
  size: number;
  maxSize: number;
  ttlMs: number;
} {
  return {
    size: cache.size,
    maxSize: MAX_CACHE_SIZE,
    ttlMs,
  };
}

export function clearGeminiCache(): void {
  cache.clear();
}
