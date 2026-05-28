import { getDictionaryStats } from "./dictionary";
import { getSemanticReport, getGeminiMetrics } from "./metrics";
import { isFeatureEnabled } from "./featureFlags";
import { getCircuitBreakerStats, isCircuitOpen } from "./enrichment/circuitBreaker";
import { getGeminiCacheStats } from "./enrichment/geminiCache";
import { getRpmRemaining } from "./enrichment/rateLimiter";

export interface HealthDiagnostic {
  check: string;
  status: "ok" | "warning" | "critical";
  value: unknown;
  message: string;
}

export function runHealthDiagnostics(): HealthDiagnostic[] {
  const report = getSemanticReport();
  const dictStats = getDictionaryStats();
  const diagnostics: HealthDiagnostic[] = [];

  diagnostics.push({
    check: "L1_CACHE_SIZE",
    status: dictStats.l1Size > dictStats.maxL1 * 0.9 ? "warning" : "ok",
    value: dictStats.l1Size,
    message: `L1 cache: ${dictStats.l1Size}/${dictStats.maxL1} entries`,
  });

  diagnostics.push({
    check: "EVICTION_RATE",
    status: report.evictions > 50 ? "warning" : "ok",
    value: report.evictions,
    message: `${report.evictions} evictions executed`,
  });

  diagnostics.push({
    check: "HIT_RATE",
    status: report.hits + report.misses === 0 ? "ok" : report.hits / (report.hits + report.misses) < 0.3 ? "warning" : "ok",
    value: report.hits / (report.hits + report.misses || 1),
    message: `Hit rate: ${Math.round((report.hits / (report.hits + report.misses || 1)) * 100)}%`,
  });

  diagnostics.push({
    check: "DICTIONARY_GROWTH",
    status: report.dictionaryGrowth > 1000 ? "warning" : "ok",
    value: report.dictionaryGrowth,
    message: `${report.dictionaryGrowth} entries registered`,
  });

  diagnostics.push({
    check: "WRITES_AVOIDED",
    status: report.writesAvoided > 0 ? "ok" : "ok",
    value: report.writesAvoided,
    message: `${report.writesAvoided} writes avoided by throttle`,
  });

  diagnostics.push({
    check: "CONFIDENCE_ESCALATIONS",
    status: "ok",
    value: report.confidenceEscalations,
    message: `${report.confidenceEscalations} automatic escalations`,
  });

  diagnostics.push({
    check: "FEATURE_FLAGS",
    status: isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE") ? "ok" : "ok",
    value: {
      pipeline: isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE"),
      firestore: isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY"),
      hydration: isFeatureEnabled("ENABLE_HYDRATION_ON_BOOT"),
      gemini: isFeatureEnabled("ENABLE_GEMINI_ENRICHMENT"),
    },
    message: `Pipeline: ${isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE") ? "ON" : "OFF"}, Firestore: ${isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY") ? "ON" : "OFF"}, Gemini: ${isFeatureEnabled("ENABLE_GEMINI_ENRICHMENT") ? "ON" : "OFF"}`,
  });

  const geminiEnabled = isFeatureEnabled("ENABLE_GEMINI_ENRICHMENT");
  if (geminiEnabled) {
    const geminiMetrics = getGeminiMetrics();
    const cbStats = getCircuitBreakerStats();
    const cacheStats = getGeminiCacheStats();

    diagnostics.push({
      check: "GEMINI_CIRCUIT_BREAKER",
      status: cbStats.state === "OPEN" ? "critical" : cbStats.state === "HALF_OPEN" ? "warning" : "ok",
      value: cbStats.state,
      message: `Circuit breaker: ${cbStats.state}, failures: ${cbStats.consecutiveFailures}`,
    });

    diagnostics.push({
      check: "GEMINI_RATE_LIMIT",
      status: getRpmRemaining() === 0 ? "warning" : "ok",
      value: getRpmRemaining(),
      message: `RPM remaining: ${getRpmRemaining()}/10`,
    });

    diagnostics.push({
      check: "GEMINI_CACHE",
      status: "ok",
      value: cacheStats.size,
      message: `Cache: ${cacheStats.size}/${cacheStats.maxSize} entries`,
    });

    diagnostics.push({
      check: "GEMINI_SUCCESS_RATE",
      status:
        geminiMetrics.geminiCalls === 0
          ? "ok"
          : geminiMetrics.geminiEnrichmentSuccesses / geminiMetrics.geminiCalls < 0.5
            ? "warning"
            : "ok",
      value:
        geminiMetrics.geminiCalls > 0
          ? geminiMetrics.geminiEnrichmentSuccesses / geminiMetrics.geminiCalls
          : 0,
      message: `Success rate: ${geminiMetrics.geminiCalls > 0 ? Math.round((geminiMetrics.geminiEnrichmentSuccesses / geminiMetrics.geminiCalls) * 100) : 0}%`,
    });
  }

  return diagnostics;
}

export function getHealthSummary(): { healthy: boolean; diagnostics: HealthDiagnostic[] } {
  const diagnostics = runHealthDiagnostics();
  const healthy = diagnostics.every((d) => d.status !== "critical");
  return { healthy, diagnostics };
}
