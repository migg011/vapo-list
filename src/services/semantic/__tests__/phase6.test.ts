import { describe, it, expect, beforeEach } from "vitest";
import {
  isFeatureEnabled, setFeatureFlag, resetFlags, getAllFlags,
} from "../featureFlags";
import {
  lookupSemantic, registerFromRaw, upsertEntry, clearDictionary, getL1Size, getDictionaryStats,
} from "../dictionary";
import {
  recordSemanticMetric, getSemanticReport, clearSemanticMetrics,
} from "../metrics";
import { recordOccurrence, computeEscalatedConfidence, clearOccurrenceCounts } from "../confidenceEscalation";
import {
  enqueueEnrichment, dequeueEnrichment, completeEnrichment,
  getQueueSize, getDeadLetterSize, clearQueue,
} from "../enrichment/queue";
import { isEligibleForEnrichment, createEnrichmentItem } from "../enrichment/eligibility";
import { computePriority, computePriorityScore } from "../enrichment/priority";
import { stripAccents, removeInvisibleChars, collapseWhitespace, isEAN } from "../textUtils";
import { shadowCompare, getShadowLog, clearShadowLog, getDivergenceRate } from "../shadow";
import type { SemanticDictionaryEntry } from "../types";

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

describe("Feature Flags — Granular", () => {
  beforeEach(() => resetFlags());

  it("has all expected flags", () => {
    const flags = getAllFlags();
    expect(flags).toHaveProperty("ENABLE_SEMANTIC_PIPELINE");
    expect(flags).toHaveProperty("ENABLE_SHADOW_LOGGING");
    expect(flags).toHaveProperty("ENABLE_FIRESTORE_DICTIONARY");
    expect(flags).toHaveProperty("ENABLE_HYDRATION_ON_BOOT");
    expect(flags).toHaveProperty("ENABLE_ENRICHMENT_QUEUE");
    expect(flags).toHaveProperty("ENABLE_REVISION_HISTORY");
    expect(flags).toHaveProperty("ENABLE_RUNTIME_METRICS");
    expect(flags).toHaveProperty("ENABLE_CONFIDENCE_ESCALATION");
  });

  it("resetFlags restores defaults", () => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", true);
    setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", true);
    resetFlags();
    expect(isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE")).toBe(false);
    expect(isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")).toBe(false);
  });

  it("unknown flag returns false", () => {
    expect(isFeatureEnabled("UNKNOWN")).toBe(false);
  });
});

describe("L1/L2 Dictionary", () => {
  beforeEach(() => { clearDictionary(); clearSemanticMetrics(); });

  it("registerFromRaw creates L1 entry", () => {
    registerFromRaw("TEST", "outros", "Outros");
    expect(getL1Size()).toBe(1);
  });

  it("lookupSemantic hits L1", async () => {
    registerFromRaw("TEST", "outros", "Outros");
    const result = await lookupSemantic("TEST");
    expect(result.hit).toBe(true);
    expect(result.fingerprint).toBeTruthy();
  });

  it("lookupSemantic misses unknown product", async () => {
    const result = await lookupSemantic("UNKNOWN PRODUCT");
    expect(result.hit).toBe(false);
  });

  it("upsertEntry respects reviewed protection", () => {
    const reviewed = makeEntry({ reviewed: true, categoryId: "laticinios" });
    upsertEntry(reviewed);
    const attempt = makeEntry({ canonicalFingerprint: "v1__test", categoryId: "mercearia", source: "heuristic" });
    const result = upsertEntry(attempt);
    expect(result.categoryId).toBe("laticinios");
  });

  it("upsertEntry respects manual protection", () => {
    const manual = makeEntry({ source: "manual", categoryId: "laticinios" });
    upsertEntry(manual);
    const attempt = makeEntry({ canonicalFingerprint: "v1__test", categoryId: "mercearia", source: "heuristic" });
    const result = upsertEntry(attempt);
    expect(result.categoryId).toBe("laticinios");
  });

  it("L1 eviction works", () => {
    for (let i = 0; i < 510; i++) {
      registerFromRaw(`PRODUCT_${i}`, "outros", "Outros");
    }
    expect(getL1Size()).toBeLessThanOrEqual(500);
  });

  it("getDictionaryStats returns correct info", () => {
    registerFromRaw("TEST", "outros", "Outros");
    const stats = getDictionaryStats();
    expect(stats.l1Size).toBe(1);
    expect(stats.maxL1).toBe(500);
  });

  it("clearDictionary empties L1", () => {
    registerFromRaw("TEST", "outros", "Outros");
    clearDictionary();
    expect(getL1Size()).toBe(0);
  });
});

describe("Metrics Enhanced", () => {
  beforeEach(() => { clearSemanticMetrics(); });

  it("getSemanticReport returns complete report", () => {
    recordSemanticMetric("lookup:hit:l1", { fingerprint: "fp1" });
    recordSemanticMetric("lookup:miss", { fingerprint: "fp2" });
    recordSemanticMetric("shadow:divergence");
    recordSemanticMetric("dictionary:register", { fingerprint: "fp3" });
    recordSemanticMetric("confidence:escalate", { fingerprint: "fp1" });

    const report = getSemanticReport();
    expect(report.hits).toBe(1);
    expect(report.misses).toBe(1);
    expect(report.divergences).toBe(1);
    expect(report.dictionaryGrowth).toBe(1);
    expect(report.confidenceEscalations).toBe(1);
  });

  it("getL1HitRate works", () => {
    recordSemanticMetric("lookup:hit:l1", { fingerprint: "fp1" });
    recordSemanticMetric("lookup:miss", { fingerprint: "fp2" });
    expect(getSemanticReport().l1Hits).toBe(1);
  });
});

describe("Confidence Escalation", () => {
  beforeEach(() => clearOccurrenceCounts());

  it("escalates with occurrences", () => {
    for (let i = 0; i < 5; i++) recordOccurrence("fp1");
    const conf = computeEscalatedConfidence("fp1", { level: "low", score: 0.3 }, false);
    expect(conf.level).toBe("medium");
    expect(conf.score).toBeGreaterThanOrEqual(0.6);
  });

  it("does not escalate reviewed", () => {
    for (let i = 0; i < 50; i++) recordOccurrence("fp2");
    const conf = computeEscalatedConfidence("fp2", { level: "low", score: 0.3 }, true);
    expect(conf.level).toBe("low");
  });
});

describe("Enrichment Queue Hardened", () => {
  beforeEach(() => clearQueue());

  it("enqueue + dequeue works", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enqueueEnrichment(item);
    expect(getQueueSize()).toBe(1);
    const job = dequeueEnrichment();
    expect(job).not.toBeNull();
    expect(job!.item.fingerprint).toBe("fp1");
  });

  it("deduplicates by fingerprint", () => {
    const item1 = { fingerprint: "fp1", rawName: "t1", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 3, eligibleAt: Date.now(), status: "pending" as const };
    const item2 = { fingerprint: "fp1", rawName: "t2", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enqueueEnrichment(item1);
    enqueueEnrichment(item2);
    expect(getQueueSize()).toBe(1);
  });

  it("dead-letter after max retries", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enqueueEnrichment(item);
    dequeueEnrichment();
    completeEnrichment("fp1", false);
    dequeueEnrichment();
    completeEnrichment("fp1", false);
    dequeueEnrichment();
    completeEnrichment("fp1", false);
    expect(getQueueSize()).toBe(0);
    expect(getDeadLetterSize()).toBe(1);
  });

  it("cooldown prevents rapid enqueue", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enqueueEnrichment(item);
    dequeueEnrichment();
    completeEnrichment("fp1", false);
    const result = enqueueEnrichment(item);
    expect(result).toBe(false);
  });
});

describe("Shadow Comparison", () => {
  beforeEach(() => { clearShadowLog(); setFeatureFlag("ENABLE_SHADOW_LOGGING", true); });

  it("records comparisons", () => {
    shadowCompare("A", "a");
    expect(getShadowLog()).toHaveLength(1);
  });

  it("disabled returns null", () => {
    setFeatureFlag("ENABLE_SHADOW_LOGGING", false);
    expect(shadowCompare("A", "a")).toBeNull();
  });

  it("divergence rate works", () => {
    shadowCompare("A", "a");
    shadowCompare("B", "b");
    expect(getDivergenceRate()).toBeGreaterThanOrEqual(0);
  });
});

describe("textUtils", () => {
  it("stripAccents", () => {
    expect(stripAccents("café")).toBe("cafe");
    expect(stripAccents("AÇÃO")).toBe("ACAO");
  });

  it("removeInvisibleChars", () => {
    expect(removeInvisibleChars("<b>x</b>")).toBe(" x ");
    expect(removeInvisibleChars("a\tb")).toBe("a b");
  });

  it("collapseWhitespace", () => {
    expect(collapseWhitespace("  a  b  ")).toBe("a b");
  });

  it("isEAN", () => {
    expect(isEAN("7891025301511")).toBe(true);
    expect(isEAN("abc")).toBe(false);
  });
});

describe("Enrichment Eligibility", () => {
  it("heuristic is eligible", () => {
    expect(isEligibleForEnrichment(makeEntry())).toBe(true);
  });

  it("manual is not eligible", () => {
    expect(isEligibleForEnrichment(makeEntry({ source: "manual", reviewed: true }))).toBe(false);
  });

  it("high confidence reviewed is not eligible", () => {
    expect(isEligibleForEnrichment(makeEntry({ confidence: { level: "high", score: 0.95 }, reviewed: true }))).toBe(false);
  });
});

describe("Enrichment Priority", () => {
  it("high for 20+ occurrences", () => {
    const item = { occurrences: 25, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "t", categoryId: "o", source: "h", status: "pending" as const };
    expect(computePriority(item)).toBe("high");
  });

  it("medium for 5+ occurrences", () => {
    const item = { occurrences: 7, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "t", categoryId: "o", source: "h", status: "pending" as const };
    expect(computePriority(item)).toBe("medium");
  });
});
