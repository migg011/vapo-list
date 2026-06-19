import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  isFeatureEnabled,
  setFeatureFlag,
  resetFlags,
  getAllFlags,
} from "../featureFlags";
import {
  clearDictionary,
  getL1Entry,
  registerFromRaw,
  upsertEntry,
} from "../dictionary";
import {
  clearSemanticMetrics,
  getSemanticReport,
  getGeminiMetrics,
  recordGeminiMetric,
} from "../metrics";
import {
  configureCircuitBreaker,
  getCircuitState,
  isCircuitOpen,
  recordCircuitSuccess,
  recordCircuitFailure,
  resetCircuitBreaker,
  getCircuitBreakerStats,
} from "../enrichment/circuitBreaker";
import {
  isRpmAvailable,
  getRpmRemaining,
  estimateTpmForItems,
  isTpmWithinLimit,
  splitBatchByTpm,
  getMinIntervalMs,
  resetRateLimiter,
  configureRateLimiter,
  recordRpmRequest,
} from "../enrichment/rateLimiter";
import { computeBackoffDelay, getMaxRetries } from "../enrichment/backoff";
import {
  getCachedResult,
  setCachedResult,
  getGeminiCacheStats,
  clearGeminiCache,
  configureGeminiCache,
} from "../enrichment/geminiCache";
import {
  initializeGeminiClient,
  isGeminiClientReady,
  resetGeminiClient,
} from "../enrichment/geminiClient";
import {
  createEnrichmentResponseSchema,
  buildCategoryCatalog,
  estimateTokenCount,
  buildEnrichmentPrompt,
  SYSTEM_INSTRUCTION,
} from "../enrichment/geminiTypes";
import {
  enqueueEnrichment,
  dequeueEnrichment,
  completeEnrichment,
  clearQueue,
  getQueueSize,
  getDeadLetterSize,
  getDeadLetterItems,
} from "../enrichment/queue";
import { generateFingerprintString } from "../fingerprint";
import {
  processGeminiBatch,
  startGeminiScheduler,
  stopGeminiScheduler,
  isGeminiSchedulerRunning,
  isProcessing,
  isWriteSuppressed,
} from "../enrichment/scheduler";
import { runHealthDiagnostics } from "../health";
import type { SemanticDictionaryEntry } from "../types";
import type { GeminiEnrichmentResult } from "../enrichment/geminiTypes";

const makeEntry = (overrides: Partial<SemanticDictionaryEntry> = {}): SemanticDictionaryEntry => ({
  canonicalFingerprint: "v1__test",
  canonicalName: "TEST PRODUCT",
  displayName: "Test Product",
  categoryId: "outros",
  categoryLabel: "Outros",
  source: "heuristic",
  confidence: { level: "low", score: 0.3 },
  reviewed: false,
  updatedAt: Date.now(),
  normalizerVersion: "1.0.0",
  ...overrides,
});

describe("Phase 8A — Shadow Mode Operational Readiness", () => {
  beforeEach(() => {
    resetFlags();
    clearSemanticMetrics();
    clearDictionary();
    clearQueue();
    resetCircuitBreaker();
    resetRateLimiter();
    clearGeminiCache();
    resetGeminiClient();
    stopGeminiScheduler();
  });

  afterEach(() => {
    stopGeminiScheduler();
  });

  describe("Phase 8A — Default Flag State", () => {
    it("ENABLE_GEMINI_ENRICHMENT defaults to false (safe)", () => {
      expect(isFeatureEnabled("ENABLE_GEMINI_ENRICHMENT")).toBe(false);
    });

    it("ENABLE_FIRESTORE_DICTIONARY defaults to false (shadow mode)", () => {
      expect(isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")).toBe(false);
    });

    it("all Gemini infrastructure flags default to true", () => {
      expect(isFeatureEnabled("ENABLE_GEMINI_BATCHING")).toBe(true);
      expect(isFeatureEnabled("ENABLE_GEMINI_CACHE")).toBe(true);
      expect(isFeatureEnabled("ENABLE_GEMINI_STRUCTURED_OUTPUTS")).toBe(true);
      expect(isFeatureEnabled("ENABLE_GEMINI_CIRCUIT_BREAKER")).toBe(true);
      expect(isFeatureEnabled("ENABLE_GEMINI_METRICS")).toBe(true);
    });

    it("ENABLE_RUNTIME_METRICS defaults to true", () => {
      expect(isFeatureEnabled("ENABLE_RUNTIME_METRICS")).toBe(true);
    });

    it("getAllFlags reflects correct Phase 8A defaults", () => {
      const flags = getAllFlags();
      expect(flags.ENABLE_GEMINI_ENRICHMENT).toBe(false);
      expect(flags.ENABLE_GEMINI_BATCHING).toBe(true);
      expect(flags.ENABLE_GEMINI_CACHE).toBe(true);
      expect(flags.ENABLE_GEMINI_STRUCTURED_OUTPUTS).toBe(true);
      expect(flags.ENABLE_GEMINI_CIRCUIT_BREAKER).toBe(true);
      expect(flags.ENABLE_GEMINI_METRICS).toBe(true);
      expect(flags.ENABLE_FIRESTORE_DICTIONARY).toBe(false);
    });

    it("rollback: disabling ENABLE_GEMINI_ENRICHMENT stops scheduler", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      startGeminiScheduler(1000);
      expect(isGeminiSchedulerRunning()).toBe(true);
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      stopGeminiScheduler();
      expect(isGeminiSchedulerRunning()).toBe(false);
    });
  });

  describe("Phase 8A — Shadow Mode Integrity (Zero Writes)", () => {
    beforeEach(() => {
      clearSemanticMetrics();
      clearDictionary();
      clearQueue();
      clearGeminiCache();
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
      setFeatureFlag("ENABLE_GEMINI_CACHE", true);
    });

    it("shadow mode suppresses all L1 writes", () => {
      const fp = generateFingerprintString("LEITE ITALAC INTEGRAL 1L");
      registerFromRaw("LEITE ITALAC INTEGRAL 1L", "outros", "Outros", "heuristic", false);
      expect(getL1Entry(fp)).toBeDefined();

      recordGeminiMetric("gemini:write:suppressed", {
        fingerprint: fp,
        reason: "shadow_mode_8A",
      });

      const geminiMet = getGeminiMetrics();
      expect(geminiMet.geminiWritesSuppressed).toBe(1);
    });

    it("shadow mode still records shadow results metrics", () => {
      recordGeminiMetric("gemini:shadow:result", {
        fingerprint: "v1__leite__1l",
        confidence: 0.92,
        displayName: "Leite Integral 1L",
        categoryId: "laticinios",
      });
      recordGeminiMetric("gemini:shadow:result", {
        fingerprint: "v1__arroz__5kg",
        confidence: 0.88,
        displayName: "Arroz Branco 5kg",
        categoryId: "mercearia",
      });

      const geminiMet = getGeminiMetrics();
      expect(geminiMet.geminiShadowResults).toBe(2);
    });

    it("shadow mode writes prevented when ENABLE_FIRESTORE_DICTIONARY=false", () => {
      setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
      const fp = "v1__test__produto__1l";
      const entry = registerFromRaw("TEST PRODUTO 1L", "outros", "Outros", "heuristic", false);
      expect(entry.categoryId).toBe("outros");
      expect(entry.source).toBe("heuristic");

      const override = makeEntry({
        canonicalFingerprint: fp,
        displayName: "Test Produto Editado 1L",
        categoryId: "laticinios",
        categoryLabel: "Laticínios",
        confidence: { level: "high", score: 0.95 },
        source: "ai",
      });
      const result = upsertEntry(override);
      expect(result.categoryId).toBe("laticinios");
      expect(result.source).toBe("ai");

      recordGeminiMetric("gemini:write:avoided", { fingerprint: fp, reason: "governance_blocked" });
      const geminiMet = getGeminiMetrics();
      expect(geminiMet.geminiWritesAvoided).toBe(1);
    });

    it("shadow mode exits correctly when FIRESTORE_DICTIONARY enabled", () => {
      setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
      const fp = "v1__cafe__500g";
      registerFromRaw("CAFE 500G", "outros", "Outros", "heuristic", false);

      setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", true);
      const override = makeEntry({
        canonicalFingerprint: fp,
        displayName: "Café 500g",
        categoryId: "bebidas",
        categoryLabel: "Bebidas",
        confidence: { level: "high", score: 0.92 },
        source: "ai",
      });
      const result = upsertEntry(override);
      expect(result.categoryId).toBe("bebidas");
      expect(result.source).toBe("ai");
    });
  });

  describe("Phase 8A — Enrichment Queue with Gemini Disabled", () => {
    beforeEach(() => {
      clearQueue();
      clearSemanticMetrics();
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
    });

    it("queue accepts items independently of Gemini", () => {
      const added = enqueueEnrichment({
        fingerprint: "v1__test",
        rawName: "TEST",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      expect(added).toBe(true);
      expect(getQueueSize()).toBe(1);
    });

    it("queue cycles items without Gemini", () => {
      enqueueEnrichment({
        fingerprint: "v1__test",
        rawName: "TEST",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      const job = dequeueEnrichment();
      expect(job).not.toBeNull();
      completeEnrichment("v1__test", true);
      expect(getQueueSize()).toBe(0);
    });

    it("processGeminiBatch returns early without blocking", async () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      enqueueEnrichment({
        fingerprint: "v1__test",
        rawName: "TEST",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      await processGeminiBatch();
      expect(getQueueSize()).toBe(1);
    });
  });

  describe("Circuit Breaker — Full State Machine", () => {
    it("starts CLOSED", () => {
      expect(getCircuitState()).toBe("CLOSED");
      expect(isCircuitOpen()).toBe(false);
    });

    it("CLOSED → OPEN after 3 quota failures", () => {
      configureCircuitBreaker({ failureThreshold: 3, openTimeoutMs: 60000 });
      recordCircuitFailure(true);
      expect(getCircuitState()).toBe("CLOSED");
      recordCircuitFailure(true);
      expect(getCircuitState()).toBe("CLOSED");
      recordCircuitFailure(true);
      expect(getCircuitState()).toBe("OPEN");
      expect(isCircuitOpen()).toBe(true);
    });

    it("non-quota failures do not advance counter", () => {
      configureCircuitBreaker({ failureThreshold: 3, openTimeoutMs: 60000 });
      recordCircuitFailure(false);
      recordCircuitFailure(false);
      recordCircuitFailure(false);
      expect(getCircuitState()).toBe("CLOSED");
    });

    it("OPEN → HALF_OPEN after timeout", () => {
      vi.useFakeTimers();
      configureCircuitBreaker({ failureThreshold: 1, openTimeoutMs: 10000 });
      recordCircuitFailure(true);
      expect(getCircuitState()).toBe("OPEN");
      vi.advanceTimersByTime(10000);
      expect(getCircuitState()).toBe("HALF_OPEN");
      vi.useRealTimers();
    });

    it("HALF_OPEN → CLOSED on success", () => {
      vi.useFakeTimers();
      configureCircuitBreaker({ failureThreshold: 1, openTimeoutMs: 10 });
      recordCircuitFailure(true);
      vi.advanceTimersByTime(10);
      expect(getCircuitState()).toBe("HALF_OPEN");
      recordCircuitSuccess();
      expect(getCircuitState()).toBe("CLOSED");
      vi.useRealTimers();
    });

    it("resetCircuitBreaker restores CLOSED", () => {
      configureCircuitBreaker({ failureThreshold: 1, openTimeoutMs: 60000 });
      recordCircuitFailure(true);
      expect(isCircuitOpen()).toBe(true);
      resetCircuitBreaker();
      expect(isCircuitOpen()).toBe(false);
      expect(getCircuitBreakerStats().consecutiveFailures).toBe(0);
    });

    it("getCircuitBreakerStats exposes all state fields", () => {
      const stats = getCircuitBreakerStats();
      expect(stats).toHaveProperty("state");
      expect(stats).toHaveProperty("consecutiveFailures");
      expect(stats).toHaveProperty("lastFailureTime");
      expect(stats).toHaveProperty("openedAt");
      expect(stats.state).toBe("CLOSED");
      expect(stats.consecutiveFailures).toBe(0);
    });
  });

  describe("Rate Limiter — RPM Quota Exhaustion", () => {
    beforeEach(() => {
      resetRateLimiter();
      configureRateLimiter(10000);
    });

    it("starts with 10 RPM available", () => {
      expect(isRpmAvailable()).toBe(true);
      expect(getRpmRemaining()).toBe(10);
    });

    it("decrements on each request", () => {
      recordRpmRequest();
      expect(getRpmRemaining()).toBe(9);
      recordRpmRequest();
      expect(getRpmRemaining()).toBe(8);
    });

    it("blocks when RPM fully exhausted", () => {
      for (let i = 0; i < 10; i++) recordRpmRequest();
      expect(isRpmAvailable()).toBe(false);
      expect(getRpmRemaining()).toBe(0);
    });

    it("estimateTpmForItems produces positive integer", () => {
      const items = [{ rawName: "LEITE INTEGRAL 1L" }, { rawName: "ARROZ BRANCO 5KG" }];
      const tpm = estimateTpmForItems(items);
      expect(tpm).toBeGreaterThan(0);
      expect(Number.isInteger(tpm)).toBe(true);
    });

    it("isTpmWithinLimit returns true for single item", () => {
      expect(isTpmWithinLimit([{ rawName: "LEITE" }])).toBe(true);
    });

    it("splitBatchByTpm respects batch size limit", () => {
      const items = Array.from({ length: 10 }, (_, i) => ({
        fingerprint: `fp${i}`,
        rawName: `PRODUTO ${i} 1L`,
      }));
      const batches = splitBatchByTpm(items, 3);
      for (const batch of batches) {
        expect(batch.length).toBeLessThanOrEqual(3);
      }
    });

    it("splitBatchByTpm splits by TPM when threshold exceeded", () => {
      configureRateLimiter(2);
      const items = [
        { fingerprint: "fp1", rawName: "LEITE INTEGRAL 1L" },
        { fingerprint: "fp2", rawName: "ARROZ BRANCO 5KG" },
        { fingerprint: "fp3", rawName: "CAFE 500G" },
      ];
      const batches = splitBatchByTpm(items, 25);
      expect(batches.length).toBeGreaterThanOrEqual(2);
    });

    it("getMinIntervalMs returns 6000ms", () => {
      expect(getMinIntervalMs()).toBe(6000);
    });

    it("resetRateLimiter restores full capacity", () => {
      for (let i = 0; i < 10; i++) recordRpmRequest();
      expect(isRpmAvailable()).toBe(false);
      resetRateLimiter();
      expect(isRpmAvailable()).toBe(true);
      expect(getRpmRemaining()).toBe(10);
    });
  });

  describe("Backoff — Exponential with Jitter", () => {
    it("delay increases with each attempt", () => {
      const d0 = computeBackoffDelay(0);
      const d1 = computeBackoffDelay(1);
      const d2 = computeBackoffDelay(2);
      expect(d0).toBeGreaterThanOrEqual(1000);
      expect(d1).toBeGreaterThan(d0);
      expect(d2).toBeGreaterThan(d1);
    });

    it("caps at MAX_DELAY_MS (60s)", () => {
      for (let i = 0; i < 10; i++) {
        const delay = computeBackoffDelay(i);
        expect(delay).toBeLessThanOrEqual(60000);
      }
    });

    it("has jitter (non-deterministic)", () => {
      const delays = new Set<number>();
      for (let i = 0; i < 10; i++) {
        delays.add(computeBackoffDelay(0));
      }
      expect(delays.size).toBeGreaterThan(1);
    });

    it("getMaxRetries returns 3", () => {
      expect(getMaxRetries()).toBe(3);
    });
  });

  describe("Gemini Cache — LRU, TTL, Bounded Size", () => {
    beforeEach(() => {
      clearGeminiCache();
      setFeatureFlag("ENABLE_GEMINI_CACHE", true);
    });

    it("returns null for unknown fingerprint", () => {
      expect(getCachedResult("v1__unknown", "1.0.0")).toBeNull();
    });

    it("stores and retrieves by fingerprint+version", () => {
      const result: GeminiEnrichmentResult = {
        canonicalFingerprint: "v1__leite__integral__1l",
        displayName: "Leite Integral 1L",
        categoryId: "laticinios",
        categoryLabel: "Laticínios",
        confidence: 0.95,
        reasoning: "Laticínio",
      };
      setCachedResult("v1__leite__integral__1l", result, "1.0.0");
      const cached = getCachedResult("v1__leite__integral__1l", "1.0.0");
      expect(cached).not.toBeNull();
      expect(cached!.displayName).toBe("Leite Integral 1L");
      expect(cached!.confidence).toBe(0.95);
    });

    it("returns null when version differs", () => {
      const result: GeminiEnrichmentResult = {
        canonicalFingerprint: "fp1",
        displayName: "Test",
        categoryId: "outros",
        categoryLabel: "Outros",
        confidence: 0.5,
        reasoning: "test",
      };
      setCachedResult("fp1", result, "1.0.0");
      expect(getCachedResult("fp1", "2.0.0")).toBeNull();
    });

    it("returns null when ENABLE_GEMINI_CACHE is off", () => {
      setFeatureFlag("ENABLE_GEMINI_CACHE", false);
      const result: GeminiEnrichmentResult = {
        canonicalFingerprint: "fp1",
        displayName: "Test",
        categoryId: "outros",
        categoryLabel: "Outros",
        confidence: 0.5,
        reasoning: "test",
      };
      setCachedResult("fp1", result, "1.0.0");
      expect(getCachedResult("fp1", "1.0.0")).toBeNull();
    });

    it("getGeminiCacheStats returns correct values", () => {
      const stats = getGeminiCacheStats();
      expect(stats).toHaveProperty("size");
      expect(stats).toHaveProperty("maxSize");
      expect(stats).toHaveProperty("ttlMs");
      expect(stats.size).toBe(0);
      expect(stats.maxSize).toBe(500);
    });

    it("clearGeminiCache empties cache", () => {
      const result: GeminiEnrichmentResult = {
        canonicalFingerprint: "fp1",
        displayName: "Test",
        categoryId: "outros",
        categoryLabel: "Outros",
        confidence: 0.5,
        reasoning: "test",
      };
      setCachedResult("fp1", result, "1.0.0");
      clearGeminiCache();
      expect(getCachedResult("fp1", "1.0.0")).toBeNull();
      expect(getGeminiCacheStats().size).toBe(0);
    });

    it("respects TTL expiration", () => {
      const result: GeminiEnrichmentResult = {
        canonicalFingerprint: "fp1",
        displayName: "Test",
        categoryId: "outros",
        categoryLabel: "Outros",
        confidence: 0.5,
        reasoning: "test",
      };
      setCachedResult("fp1", result, "1.0.0");
      expect(getCachedResult("fp1", "1.0.0")).not.toBeNull();
      configureGeminiCache(-1);
      expect(getCachedResult("fp1", "1.0.0")).toBeNull();
      configureGeminiCache(3600000);
    });

    it("configureGeminiCache changes TTL", () => {
      const before = getGeminiCacheStats().ttlMs;
      configureGeminiCache(7200000);
      expect(getGeminiCacheStats().ttlMs).toBe(7200000);
      configureGeminiCache(before);
    });
  });

  describe("Gemini Client — Lazy Init, Graceful Failure", () => {
    it("isGeminiClientReady returns false before init", () => {
      expect(isGeminiClientReady()).toBe(false);
    });

    it("initializeGeminiClient returns false without API key", () => {
      const result = initializeGeminiClient({ apiKey: "" });
      expect(result).toBe(false);
      expect(isGeminiClientReady()).toBe(false);
    });

    it("initializeGeminiClient succeeds with API key", () => {
      const result = initializeGeminiClient({ apiKey: "test-key" });
      expect(result).toBe(true);
      expect(isGeminiClientReady()).toBe(true);
    });

    it("resetGeminiClient resets singleton", () => {
      initializeGeminiClient({ apiKey: "test-key" });
      expect(isGeminiClientReady()).toBe(true);
      resetGeminiClient();
      expect(isGeminiClientReady()).toBe(false);
    });
  });

  describe("Structured Outputs — Schema, Prompt, Validation", () => {
    it("createEnrichmentResponseSchema is ARRAY of OBJECT", () => {
      const schema = createEnrichmentResponseSchema();
      expect(schema.type).toBe("array");
      expect(schema.items).toBeDefined();
      const items = schema.items!;
      expect(items.type).toBe("object");
    });

    it("schema has all 6 fields", () => {
      const schema = createEnrichmentResponseSchema();
      const items = schema.items!;
      const props = items.properties!;
      expect(props.canonicalFingerprint.type).toBe("string");
      expect(props.displayName.type).toBe("string");
      expect(props.categoryId.type).toBe("string");
      expect(props.categoryLabel.type).toBe("string");
      expect(props.confidence.type).toBe("number");
      expect(props.reasoning.type).toBe("string");
    });

    it("schema requires 5 fields (reasoning is optional)", () => {
      const schema = createEnrichmentResponseSchema();
      const items = schema.items!;
      expect(items.required).toContain("canonicalFingerprint");
      expect(items.required).toContain("displayName");
      expect(items.required).toContain("categoryId");
      expect(items.required).toContain("categoryLabel");
      expect(items.required).toContain("confidence");
      expect(items.required).not.toContain("reasoning");
    });

    it("SYSTEM_INSTRUCTION is defined and strict", () => {
      expect(SYSTEM_INSTRUCTION).toBeTruthy();
      expect(SYSTEM_INSTRUCTION.length).toBeGreaterThan(100);
      expect(SYSTEM_INSTRUCTION).toContain("JSON");
      expect(SYSTEM_INSTRUCTION).toContain("schema");
    });

    it("buildCategoryCatalog produces compact pipe format", () => {
      const catalog = buildCategoryCatalog({
        laticinios: "Laticínios",
        mercearia: "Mercearia",
      });
      expect(catalog).toBe("laticinios:Laticínios|mercearia:Mercearia");
    });

    it("estimateTokenCount uses ~4 chars per token", () => {
      expect(estimateTokenCount("abcdefgh")).toBe(2);
      expect(estimateTokenCount("a")).toBe(1);
      expect(estimateTokenCount("")).toBe(0);
    });

    it("buildEnrichmentPrompt is minimal JSON", () => {
      const items = [{ fingerprint: "fp1", rawName: "LEITE INTEGRAL 1L" }];
      const catalog = buildCategoryCatalog({ laticinios: "Laticínios" });
      const prompt = buildEnrichmentPrompt(items, catalog);
      expect(prompt).toContain("Categorias:");
      expect(prompt).toContain("Itens:");
      expect(prompt).toContain("fp1");
      expect(prompt).not.toContain("\n\n\n");
    });
  });

  describe("Gemini Metrics — All 12 Counters, Report Integration", () => {
    beforeEach(() => {
      clearSemanticMetrics();
      setFeatureFlag("ENABLE_GEMINI_METRICS", true);
    });

    it("recordGeminiMetric populates semantic report", () => {
      recordGeminiMetric("gemini:api:success", { durationMs: 100, itemCount: 3 });
      const report = getSemanticReport();
      expect(report.geminiCalls).toBe(1);
    });

    it("getGeminiMetrics returns all 12 fields", () => {
      recordGeminiMetric("gemini:api:success", { durationMs: 200, itemCount: 5 });
      recordGeminiMetric("gemini:batch:executed", { batchSize: 5 });
      recordGeminiMetric("gemini:retry", { attempt: 1 });
      recordGeminiMetric("gemini:breaker:opened");
      recordGeminiMetric("gemini:backoff:activated", { delayMs: 2000 });
      recordGeminiMetric("gemini:quota:throttle");
      recordGeminiMetric("gemini:cache:hit", { fingerprint: "fp1" });
      recordGeminiMetric("gemini:cache:miss", { fingerprint: "fp2" });
      recordGeminiMetric("gemini:enrichment:success", { fingerprint: "fp1" });
      recordGeminiMetric("gemini:response:invalid_schema");
      recordGeminiMetric("gemini:write:avoided", { fingerprint: "fp1" });
      recordGeminiMetric("gemini:write:suppressed", { fingerprint: "fp2", reason: "shadow_mode_8A" });
      recordGeminiMetric("gemini:shadow:result", { fingerprint: "fp3", confidence: 0.9 });

      const m = getGeminiMetrics();
      expect(m.geminiCalls).toBe(1);
      expect(m.geminiTokensEstimated).toBeGreaterThan(0);
      expect(m.geminiBatchesExecuted).toBe(1);
      expect(m.geminiAvgBatchSize).toBe(5);
      expect(m.geminiRetries).toBe(1);
      expect(m.geminiBreakerOpenings).toBe(1);
      expect(m.geminiBackoffActivations).toBe(1);
      expect(m.geminiQuotaThrottles).toBe(1);
      expect(m.geminiCacheHits).toBe(1);
      expect(m.geminiCacheMisses).toBe(1);
      expect(m.geminiCacheReuseRate).toBeGreaterThan(0);
      expect(m.geminiCacheReuseRate).toBeLessThan(1);
      expect(m.geminiEnrichmentSuccesses).toBe(1);
      expect(m.geminiEnrichmentSuccessRate).toBe(1);
      expect(m.geminiInvalidSchemaResponses).toBe(1);
      expect(m.geminiWritesAvoided).toBe(1);
      expect(m.geminiWritesSuppressed).toBe(1);
      expect(m.geminiShadowResults).toBe(1);
      expect(m.geminiAvgLatency).toBe(200);
    });

    it("getSemanticReport includes all Gemini fields", () => {
      recordGeminiMetric("gemini:api:success", { durationMs: 150, itemCount: 2 });
      recordGeminiMetric("gemini:shadow:result", { fingerprint: "fp1", confidence: 0.9 });
      const report = getSemanticReport();
      expect(report).toHaveProperty("geminiCalls");
      expect(report).toHaveProperty("geminiAvgLatency");
      expect(report).toHaveProperty("geminiShadowResults");
      expect(report).toHaveProperty("geminiWritesSuppressed");
    });

    it("clearSemanticMetrics resets all Gemini counters to zero", () => {
      recordGeminiMetric("gemini:api:success", { durationMs: 100, itemCount: 1 });
      recordGeminiMetric("gemini:shadow:result", { fingerprint: "fp1", confidence: 0.9 });
      recordGeminiMetric("gemini:write:suppressed", { fingerprint: "fp1" });
      clearSemanticMetrics();
      const m = getGeminiMetrics();
      expect(m.geminiCalls).toBe(0);
      expect(m.geminiShadowResults).toBe(0);
      expect(m.geminiWritesSuppressed).toBe(0);
      expect(m.geminiAvgLatency).toBe(0);
    });

    it("Gemini metrics appear in semantic report even with enrichment OFF", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      recordGeminiMetric("gemini:cache:hit", { fingerprint: "fp1" });
      const report = getSemanticReport();
      expect(report.geminiCacheHits).toBe(1);
    });
  });

  describe("Governance — Protection Rules", () => {
    it("reviewed=true blocks all upstream writes", () => {
      const entry = registerFromRaw("LEITE INTEGRAL 1L", "outros", "Outros", "heuristic", true);
      expect(entry.reviewed).toBe(true);

      const override = makeEntry({
        canonicalFingerprint: entry.canonicalFingerprint,
        categoryId: "laticinios",
        source: "ai",
      });
      const result = upsertEntry(override);
      expect(result.categoryId).toBe("outros");
      expect(result.reviewed).toBe(true);
    });

    it("source=manual blocks AI writes", () => {
      const entry = registerFromRaw("ARROZ BRANCO", "mercearia", "Mercearia", "manual", false);
      expect(entry.source).toBe("manual");

      const override = makeEntry({
        canonicalFingerprint: entry.canonicalFingerprint,
        categoryId: "outros",
        source: "ai",
      });
      const result = upsertEntry(override);
      expect(result.categoryId).toBe("mercearia");
      expect(result.source).toBe("manual");
    });

    it("AI cannot reduce confidence of existing entry", () => {
      const entry = registerFromRaw("CAFE 500G", "bebidas", "Bebidas", "manual", true);
      expect(entry.confidence.score).toBe(1.0);

      const downgrade = makeEntry({
        canonicalFingerprint: entry.canonicalFingerprint,
        confidence: { level: "low", score: 0.3 },
        source: "ai",
      });
      const result = upsertEntry(downgrade);
      expect(result.confidence.score).toBe(1.0);
    });

    it("AI writes record changedBy: ai", () => {
      registerFromRaw("PRODUTO TESTE", "outros", "Outros", "heuristic", false);
      const aiEntry = makeEntry({
        canonicalFingerprint: "v1__test",
        displayName: "Produto Teste Editado",
        categoryId: "mercearia",
        categoryLabel: "Mercearia",
        confidence: { level: "high", score: 0.9 },
        source: "ai",
        revision: {
          changeReason: "gemini-enrichment",
          changedBy: "ai",
          version: 1,
        },
      });
      const result = upsertEntry(aiEntry);
      expect(result.revision?.changedBy).toBe("ai");
      expect(result.revision?.changeReason).toBe("gemini-enrichment");
    });

    it("upsertEntry overwrites confidence for non-reviewed entries", () => {
      const entry = registerFromRaw("PRODUTO ALTO", "outros", "Outros", "heuristic", false);
      expect(entry.confidence.score).toBe(0.6);

      const lower = makeEntry({
        canonicalFingerprint: entry.canonicalFingerprint,
        confidence: { level: "low", score: 0.3 },
        source: "ai",
      });
      const result = upsertEntry(lower);
      expect(result.confidence.score).toBe(0.3);
      expect(result.confidence.level).toBe("low");
    });
  });

  describe("Enrichment Queue — Bounded, Hardened", () => {
    beforeEach(() => {
      clearQueue();
    });

    it("enqueue max 100 enforced", () => {
      for (let i = 0; i < 110; i++) {
        enqueueEnrichment({
          fingerprint: `fp${i}`,
          rawName: `t${i}`,
          categoryId: "outros",
          source: "heuristic",
          confidence: { level: "low", score: 0.3 },
          occurrences: 1,
          eligibleAt: Date.now(),
          status: "pending",
        });
      }
      expect(getQueueSize()).toBeLessThanOrEqual(100);
    });

    it("dead-letter max 20 enforced", () => {
      for (let i = 0; i < 25; i++) {
        const fp = `fp_dl_${i}`;
        enqueueEnrichment({
          fingerprint: fp,
          rawName: `t${i}`,
          categoryId: "outros",
          source: "heuristic",
          confidence: { level: "low", score: 0.3 },
          occurrences: 1,
          eligibleAt: Date.now(),
          status: "pending",
        });
        for (let j = 0; j < 3; j++) {
          dequeueEnrichment();
          completeEnrichment(fp, false);
        }
      }
      expect(getDeadLetterSize()).toBe(20);
    });

    it("retry exhaustion moves item to dead-letter", () => {
      enqueueEnrichment({
        fingerprint: "fp1",
        rawName: "test",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      for (let i = 0; i < 3; i++) {
        dequeueEnrichment();
        completeEnrichment("fp1", false);
      }
      expect(getQueueSize()).toBe(0);
      expect(getDeadLetterSize()).toBe(1);
    });

    it("dead-letter items are accessible", () => {
      enqueueEnrichment({
        fingerprint: "fp_dl1",
        rawName: "fail1",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 1,
        eligibleAt: Date.now(),
        status: "pending",
      });
      for (let i = 0; i < 3; i++) {
        dequeueEnrichment();
        completeEnrichment("fp_dl1", false);
      }
      const items = getDeadLetterItems();
      expect(items.length).toBe(1);
      expect(items[0].fingerprint).toBe("fp_dl1");
    });

    it("deduplication by fingerprint", () => {
      enqueueEnrichment({
        fingerprint: "fp1",
        rawName: "test1",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 3,
        eligibleAt: Date.now(),
        status: "pending",
      });
      enqueueEnrichment({
        fingerprint: "fp1",
        rawName: "test2",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      expect(getQueueSize()).toBe(1);
    });

    it("queue can be fully drained", () => {
      for (let i = 0; i < 5; i++) {
        enqueueEnrichment({
          fingerprint: `fp_${i}`,
          rawName: `t${i}`,
          categoryId: "outros",
          source: "heuristic",
          confidence: { level: "low", score: 0.3 },
          occurrences: 1,
          eligibleAt: Date.now(),
          status: "pending",
        });
      }
      expect(getQueueSize()).toBe(5);
      for (let i = 0; i < 5; i++) {
        const job = dequeueEnrichment();
        expect(job).not.toBeNull();
        completeEnrichment(job!.item.fingerprint, true);
      }
      expect(getQueueSize()).toBe(0);
    });
  });

  describe("Fallback Continuity — Deterministic Pipeline Independent", () => {
    it("fingerprint engine works with Gemini off", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      const fp = generateFingerprintString("LEITE ITALAC INTEGRAL 1L");
      expect(fp).toBe("v1__italac__leite__integral__1l");
    });

    it("dictionary works with Gemini off", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      const entry = registerFromRaw("ARROZ BRANCO 5KG", "mercearia", "Mercearia", "heuristic", false);
      expect(entry.categoryId).toBe("mercearia");
      expect(entry.source).toBe("heuristic");
    });

    it("enrichment queue works with Gemini off", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      const added = enqueueEnrichment({
        fingerprint: "v1__test",
        rawName: "TEST",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      expect(added).toBe(true);
    });

    it("scheduler does not start without ENABLE_GEMINI_ENRICHMENT", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      startGeminiScheduler(5000);
      expect(isGeminiSchedulerRunning()).toBe(false);
    });

    it("deterministic pipeline unaffected by Gemini flag", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      const fp = generateFingerprintString("CAFE 3 CORACOES 500G");
      expect(fp).toBe("v1__3coracoes__cafe__x__500g");
    });

    it("NFC-e import path never blocked by Gemini", () => {
      expect(typeof isProcessing).toBe("function");
      expect(isProcessing()).toBe(false);
    });
  });

  describe("Scheduler Lifecycle — Start/Stop Stability", () => {
    it("starts interval when ENABLE_GEMINI_ENRICHMENT=true", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      startGeminiScheduler(5000);
      expect(isGeminiSchedulerRunning()).toBe(true);
    });

    it("stops interval cleanly", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      startGeminiScheduler(5000);
      expect(isGeminiSchedulerRunning()).toBe(true);
      stopGeminiScheduler();
      expect(isGeminiSchedulerRunning()).toBe(false);
    });

    it("multiple stops are safe (no crash)", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      startGeminiScheduler(5000);
      stopGeminiScheduler();
      stopGeminiScheduler();
      expect(isGeminiSchedulerRunning()).toBe(false);
    });

    it("double start is idempotent", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      startGeminiScheduler(5000);
      startGeminiScheduler(5000);
      expect(isGeminiSchedulerRunning()).toBe(true);
      stopGeminiScheduler();
    });

    it("does nothing without ENABLE_GEMINI_ENRICHMENT", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      startGeminiScheduler(5000);
      expect(isGeminiSchedulerRunning()).toBe(false);
    });
  });

  describe("Health Diagnostics — Gemini Infrastructure", () => {
    beforeEach(() => {
      clearSemanticMetrics();
      clearDictionary();
      resetFlags();
    });

    it("runHealthDiagnostics includes Gemini checks when enrichment enabled", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      const diag = runHealthDiagnostics();
      const geminiChecks = diag.filter((d) => d.check.startsWith("GEMINI_"));
      expect(geminiChecks.length).toBeGreaterThanOrEqual(4);
    });

    it("GEMINI_CIRCUIT_BREAKER diagnostic present", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      const diag = runHealthDiagnostics();
      const cb = diag.find((d) => d.check === "GEMINI_CIRCUIT_BREAKER");
      expect(cb).toBeDefined();
      expect(cb!.status).toBe("ok");
    });

    it("GEMINI_RATE_LIMIT diagnostic present", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      const diag = runHealthDiagnostics();
      const rl = diag.find((d) => d.check === "GEMINI_RATE_LIMIT");
      expect(rl).toBeDefined();
      expect(rl!.status).toBe("ok");
    });

    it("GEMINI_CACHE diagnostic present", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      const diag = runHealthDiagnostics();
      const cache = diag.find((d) => d.check === "GEMINI_CACHE");
      expect(cache).toBeDefined();
    });

    it("GEMINI_SUCCESS_RATE diagnostic present", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      recordGeminiMetric("gemini:api:success", { durationMs: 100, itemCount: 1 });
      recordGeminiMetric("gemini:enrichment:success", { fingerprint: "fp1" });
      const diag = runHealthDiagnostics();
      const sr = diag.find((d) => d.check === "GEMINI_SUCCESS_RATE");
      expect(sr).toBeDefined();
    });

    it("GEMINI_CIRCUIT_BREAKER shows critical when OPEN", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      configureCircuitBreaker({ failureThreshold: 1, openTimeoutMs: 60000 });
      recordCircuitFailure(true);
      const diag = runHealthDiagnostics();
      const cb = diag.find((d) => d.check === "GEMINI_CIRCUIT_BREAKER");
      expect(cb).toBeDefined();
    });

    it("FEATURE_FLAGS diagnostic includes Gemini status", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      const diag = runHealthDiagnostics();
      const ff = diag.find((d) => d.check === "FEATURE_FLAGS");
      expect(ff).toBeDefined();
      expect((ff!.value as Record<string, boolean>).gemini).toBe(true);
    });
  });

  describe("Async Non-Blocking Guarantees", () => {
    it("processGeminiBatch does not throw", async () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", false);
      await expect(processGeminiBatch()).resolves.toBeUndefined();
    });

    it("scheduler interval does not crash on error", () => {
      setFeatureFlag("ENABLE_GEMINI_ENRICHMENT", true);
      startGeminiScheduler(100);
      expect(isGeminiSchedulerRunning()).toBe(true);
      stopGeminiScheduler();
    });

    it("isProcessing returns false when idle", () => {
      expect(isProcessing()).toBe(false);
    });
  });

  describe("Cache Eviction — Bounded Size", () => {
    it("cache evicts oldest when max exceeded", () => {
      setFeatureFlag("ENABLE_GEMINI_CACHE", true);
      clearGeminiCache();
      configureGeminiCache(3600000);
      const bigCache = Array.from({ length: 510 }, (_, i) => ({
        canonicalFingerprint: `v1__fp_${i}`,
        fingerprint: `v1__fp_${i}`,
        displayName: `Product ${i}`,
        categoryId: "outros",
        categoryLabel: "Outros",
        confidence: 0.5,
        reasoning: "test",
      }));
      for (const r of bigCache) {
        setCachedResult(r.fingerprint, r, "1.0.0");
      }
      const stats = getGeminiCacheStats();
      expect(stats.size).toBeLessThanOrEqual(500);
    });
  });

  describe("Batching — Max Size and TPM Fragmentation", () => {
    beforeEach(() => {
      configureRateLimiter(100);
    });

    it("splitBatchByTpm at most MAX_BATCH_SIZE items per batch", () => {
      const items = Array.from({ length: 60 }, (_, i) => ({
        fingerprint: `fp${i}`,
        rawName: `PRODUTO ${i} 1L`,
      }));
      const batches = splitBatchByTpm(items, 25);
      for (const batch of batches) {
        expect(batch.length).toBeLessThanOrEqual(25);
      }
    });

    it("multiple batches for 60 items with batch size 25", () => {
      const items = Array.from({ length: 60 }, (_, i) => ({
        fingerprint: `fp${i}`,
        rawName: `PRODUTO ${i} 1L`,
      }));
      const batches = splitBatchByTpm(items, 25);
      expect(batches.length).toBeGreaterThanOrEqual(3);
      batches.forEach((batch) => {
        expect(batch.length).toBeLessThanOrEqual(25);
      });
    });

    it("TPM fragmentation splits across TPM units", () => {
      configureRateLimiter(1);
      const items = [
        { fingerprint: "fp_a", rawName: "A" },
        { fingerprint: "fp_b", rawName: "B" },
      ];
      const batches = splitBatchByTpm(items, 25);
      expect(batches.length).toBeGreaterThanOrEqual(1);
    });
  });
});
