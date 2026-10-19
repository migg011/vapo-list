export interface MetricaSemantica {
  event: string;
  timestamp: number;
  details?: Record<string, unknown>;
}

interface FingerprintCount {
  fingerprint: string;
  count: number;
  lastSeen: number;
}

interface CategoryFallbackCount {
  categoryId: string;
  count: number;
}

const metrics: MetricaSemantica[] = [];
const MAX_METRICS = 500;

const fingerprintCounts = new Map<string, FingerprintCount>();
const categoryFallbackCounts = new Map<string, CategoryFallbackCount>();
const confidenceEscalations = new Map<string, number>();
const lookupTimings: number[] = [];
const MAX_TIMINGS = 200;

let evictions = 0;
let promotionsL2 = 0;
let writesAvoided = 0;
let hydrations = 0;

let geminiCalls = 0;
let geminiTokensEstimated = 0;
let geminiBatchesExecuted = 0;
let geminiBatchTotalItems = 0;
let geminiRetries = 0;
let geminiBreakerOpenings = 0;
let geminiBackoffActivations = 0;
let geminiQuotaThrottles = 0;
let geminiCacheReuse = 0;
let geminiCacheMisses = 0;
let geminiEnrichmentSuccesses = 0;
let geminiInvalidSchemaResponses = 0;
let geminiWritesAvoided = 0;
let geminiWritesSuppressed = 0;
let geminiShadowResults = 0;
let geminiLatencyTotal = 0;
let geminiLatencyCount = 0;

export function registrarMetricaGemini(
  event: string,
  details?: Record<string, unknown>
): void {
  if (event === "gemini:api:success") {
    geminiCalls++;
    if (details?.durationMs && typeof details.durationMs === "number") {
      geminiLatencyTotal += details.durationMs as number;
      geminiLatencyCount++;
    }
    if (details?.itemCount && typeof details.itemCount === "number") {
      geminiTokensEstimated += (details.itemCount as number) * 50;
    }
  }
  if (event === "gemini:batch:executed") {
    geminiBatchesExecuted++;
    if (details?.batchSize && typeof details.batchSize === "number") {
      geminiBatchTotalItems += details.batchSize as number;
    }
  }
  if (event === "gemini:retry") geminiRetries++;
  if (event === "gemini:breaker:opened") geminiBreakerOpenings++;
  if (event === "gemini:backoff:activated") geminiBackoffActivations++;
  if (event === "gemini:quota:throttle") geminiQuotaThrottles++;
  if (event === "gemini:cache:hit") geminiCacheReuse++;
  if (event === "gemini:cache:miss") geminiCacheMisses++;
  if (event === "gemini:enrichment:success") geminiEnrichmentSuccesses++;
  if (event === "gemini:response:invalid_schema") geminiInvalidSchemaResponses++;
  if (event === "gemini:write:avoided") geminiWritesAvoided++;
  if (event === "gemini:write:suppressed") geminiWritesSuppressed++;
  if (event === "gemini:shadow:result") geminiShadowResults++;

  registrarMetricaSemantica(event, details);
}

export function registrarMetricaSemantica(
  event: string,
  details?: Record<string, unknown>
): void {
  metrics.push({ event, timestamp: Date.now(), details });
  if (metrics.length > MAX_METRICS) metrics.shift();

  if (event === "lookup:hit:l1" || event === "lookup:hit:l2" || event === "lookup:miss") {
    if (details?.fingerprint) {
      const fp = details.fingerprint as string;
      const existing = fingerprintCounts.get(fp);
      if (existing) {
        existing.count++;
        existing.lastSeen = Date.now();
      } else {
        fingerprintCounts.set(fp, { fingerprint: fp, count: 1, lastSeen: Date.now() });
      }
    }
  }

  if (event === "lookup:hit:l2") promotionsL2++;
  if (event === "dictionary:evict") evictions++;
  if (event === "firestore:block:throttle") writesAvoided++;
  if (event === "firestore:hydrate") hydrations++;

  if (event === "dictionary:fallback" && details?.categoryId) {
    const cat = details.categoryId as string;
    const existing = categoryFallbackCounts.get(cat);
    if (existing) existing.count++;
    else categoryFallbackCounts.set(cat, { categoryId: cat, count: 1 });
  }

  if (event === "confidence:escalate" && details?.fingerprint) {
    const fp = details.fingerprint as string;
    confidenceEscalations.set(fp, (confidenceEscalations.get(fp) ?? 0) + 1);
  }

  if (event === "lookup:timing" && typeof details?.durationMs === "number") {
    lookupTimings.push(details.durationMs as number);
    if (lookupTimings.length > MAX_TIMINGS) lookupTimings.shift();
  }
}

export function obterTaxaDeAcertoSemantico(): number {
  const hits = metrics.filter((m) => m.event.startsWith("lookup:hit")).length;
  const total = metrics.filter((m) => m.event.startsWith("lookup:")).length;
  return total === 0 ? 0 : hits / total;
}

export function obterTaxaDeErroSemantico(): number { return 1 - obterTaxaDeAcertoSemantico(); }

export function obterTaxaDeAcertoDaCamada1(): number {
  const l1Hits = metrics.filter((m) => m.event === "lookup:hit:l1").length;
  const total = metrics.filter((m) => m.event.startsWith("lookup:")).length;
  return total === 0 ? 0 : l1Hits / total;
}

export function obterContagemDeDivergencias(): number {
  return metrics.filter((m) => m.event === "shadow:divergence").length;
}

export function obterFingerprintsPrincipais(limit = 10): FingerprintCount[] {
  return Array.from(fingerprintCounts.values()).sort((a, b) => b.count - a.count).slice(0, limit);
}

export function obterCategoriasDeReservaPrincipais(limit = 5): CategoryFallbackCount[] {
  return Array.from(categoryFallbackCounts.values()).sort((a, b) => b.count - a.count).slice(0, limit);
}

export function obterContagemDeEscaladasDeConfianca(): number { return confidenceEscalations.size; }

export function obterTempoMedioDeBusca(): number {
  if (lookupTimings.length === 0) return 0;
  return lookupTimings.reduce((a, b) => a + b, 0) / lookupTimings.length;
}

export function obterCrescimentoDoDicionario(): number {
  return metrics.filter((m) => m.event === "dictionary:register").length;
}

export function obterMetricasGemini() {
  return {
    geminiCalls,
    geminiTokensEstimated,
    geminiBatchesExecuted,
    geminiAvgBatchSize: geminiBatchesExecuted > 0 ? geminiBatchTotalItems / geminiBatchesExecuted : 0,
    geminiRetries,
    geminiBreakerOpenings,
    geminiBackoffActivations,
    geminiQuotaThrottles,
    geminiCacheHits: geminiCacheReuse,
    geminiCacheMisses,
    geminiCacheReuseRate: (geminiCacheReuse + geminiCacheMisses) > 0
      ? geminiCacheReuse / (geminiCacheReuse + geminiCacheMisses)
      : 0,
    geminiEnrichmentSuccesses,
    geminiEnrichmentSuccessRate: geminiCalls > 0 ? geminiEnrichmentSuccesses / geminiCalls : 0,
    geminiInvalidSchemaResponses,
    geminiWritesAvoided,
    geminiWritesSuppressed,
    geminiShadowResults,
    geminiAvgLatency: geminiLatencyCount > 0 ? geminiLatencyTotal / geminiLatencyCount : 0,
  };
}

export function obterRelatorioSemantico() {
  const hits = metrics.filter((m) => m.event.startsWith("lookup:hit")).length;
  const misses = metrics.filter((m) => m.event === "lookup:miss").length;
  const l1Hits = metrics.filter((m) => m.event === "lookup:hit:l1").length;
  return {
    totalMetrics: metrics.length,
    hits,
    misses,
    l1Hits,
    divergences: obterContagemDeDivergencias(),
    avgTiming: obterTempoMedioDeBusca(),
    dictionaryGrowth: obterCrescimentoDoDicionario(),
    confidenceEscalations: obterContagemDeEscaladasDeConfianca(),
    topFingerprints: obterFingerprintsPrincipais(),
    topFallbacks: obterCategoriasDeReservaPrincipais(),
    evictions,
    promotionsL2,
    writesAvoided,
    hydrations,
    ...obterMetricasGemini(),
  };
}

export function limparMetricasSemanticas(): void {
  metrics.length = 0;
  fingerprintCounts.clear();
  categoryFallbackCounts.clear();
  confidenceEscalations.clear();
  lookupTimings.length = 0;
  evictions = 0;
  promotionsL2 = 0;
  writesAvoided = 0;
  hydrations = 0;
  geminiCalls = 0;
  geminiTokensEstimated = 0;
  geminiBatchesExecuted = 0;
  geminiBatchTotalItems = 0;
  geminiRetries = 0;
  geminiBreakerOpenings = 0;
  geminiBackoffActivations = 0;
  geminiQuotaThrottles = 0;
  geminiCacheReuse = 0;
  geminiCacheMisses = 0;
  geminiEnrichmentSuccesses = 0;
  geminiInvalidSchemaResponses = 0;
  geminiWritesAvoided = 0;
  geminiWritesSuppressed = 0;
  geminiShadowResults = 0;
  geminiLatencyTotal = 0;
  geminiLatencyCount = 0;
}
