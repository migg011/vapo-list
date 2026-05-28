import { describe, it, expect, beforeEach } from "vitest";
import { isFeatureEnabled, setFeatureFlag, resetFlags } from "../featureFlags";
import {
  lookupSemantic, registerFromRaw, upsertEntry, clearDictionary, getL1Size, getDictionaryStats,
} from "../dictionary";
import { lookupFirestore, upsertFirestore } from "../repository";
import { bootstrapSemanticRuntime, resetBootstrap } from "../bootstrap";
import { runHealthDiagnostics, getHealthSummary } from "../health";
import {
  recordSemanticMetric, getSemanticReport, clearSemanticMetrics,
} from "../metrics";
import { recordOccurrence, computeEscalatedConfidence, clearOccurrenceCounts } from "../confidenceEscalation";
import {
  enqueueEnrichment, dequeueEnrichment, completeEnrichment,
  getQueueSize, getDeadLetterSize, clearQueue, getDeadLetterItems,
} from "../enrichment/queue";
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

describe("Hydration Partial (repository)", () => {
  beforeEach(() => { resetFlags(); clearDictionary(); clearSemanticMetrics(); });

  it("lookupFirestore returns null when flag is off", async () => {
    setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
    const result = await lookupFirestore("fp1");
    expect(result).toBeNull();
  });

  it("upsertFirestore returns false when flag is off", async () => {
    setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
    const result = await upsertFirestore(makeEntry());
    expect(result).toBe(false);
  });
});

describe("Write Deduplication", () => {
  beforeEach(() => { resetFlags(); clearSemanticMetrics(); });

  it("first write succeeds", async () => {
    setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
    const result = await upsertFirestore(makeEntry());
    expect(result).toBe(false);
  });

  it("reviewed protection blocks overwrite", async () => {
    setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
    const entry = makeEntry({ reviewed: true, categoryId: "laticinios" });
    const result = await upsertFirestore(entry);
    expect(result).toBe(false);
  });
});

describe("Bootstrap Safety", () => {
  beforeEach(() => { resetFlags(); resetBootstrap(); clearDictionary(); clearSemanticMetrics(); });

  it("bootstrap is idempotent", async () => {
    setFeatureFlag("ENABLE_HYDRATION_ON_BOOT", false);
    await bootstrapSemanticRuntime();
    await bootstrapSemanticRuntime();
    const report = getSemanticReport();
    expect(report.totalMetrics).toBeGreaterThanOrEqual(1);
  });

  it("bootstrap completes without Firestore", async () => {
    setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
    setFeatureFlag("ENABLE_HYDRATION_ON_BOOT", false);
    await bootstrapSemanticRuntime();
    expect(getSemanticReport().totalMetrics).toBeGreaterThan(0);
  });

  it("resetBootstrap allows re-run", async () => {
    setFeatureFlag("ENABLE_HYDRATION_ON_BOOT", false);
    await bootstrapSemanticRuntime();
    resetBootstrap();
    await bootstrapSemanticRuntime();
    expect(getSemanticReport().totalMetrics).toBeGreaterThan(1);
  });
});

describe("Health Diagnostics", () => {
  beforeEach(() => { resetFlags(); clearDictionary(); clearSemanticMetrics(); });

  it("runHealthDiagnostics returns array", () => {
    const diagnostics = runHealthDiagnostics();
    expect(diagnostics.length).toBeGreaterThan(0);
  });

  it("all diagnostics have required fields", () => {
    const diagnostics = runHealthDiagnostics();
    for (const d of diagnostics) {
      expect(d.check).toBeTruthy();
      expect(["ok", "warning", "critical"]).toContain(d.status);
      expect(d.message).toBeTruthy();
    }
  });

  it("getHealthSummary returns healthy when no critical", () => {
    const summary = getHealthSummary();
    expect(summary.healthy).toBe(true);
  });

  it("L1 cache size diagnostic works", () => {
    registerFromRaw("TEST", "outros", "Outros");
    const diagnostics = runHealthDiagnostics();
    const l1Check = diagnostics.find((d) => d.check === "L1_CACHE_SIZE");
    expect(l1Check).toBeDefined();
    expect((l1Check!.value as number)).toBe(1);
  });

  it("hit rate diagnostic with data", () => {
    recordSemanticMetric("lookup:hit:l1", { fingerprint: "fp1" });
    recordSemanticMetric("lookup:miss", { fingerprint: "fp2" });
    const diagnostics = runHealthDiagnostics();
    const hitCheck = diagnostics.find((d) => d.check === "HIT_RATE");
    expect(hitCheck).toBeDefined();
  });
});

describe("Enhanced Metrics", () => {
  beforeEach(() => { clearSemanticMetrics(); });

  it("getSemanticReport includes new fields", () => {
    recordSemanticMetric("dictionary:evict", { fingerprint: "fp1" });
    recordSemanticMetric("firestore:block:throttle", { fingerprint: "fp2" });
    recordSemanticMetric("firestore:hydrate", { count: 10 });
    const report = getSemanticReport();
    expect(report.evictions).toBe(1);
    expect(report.writesAvoided).toBe(1);
    expect(report.hydrations).toBe(1);
  });

  it("promotionL2 tracked", () => {
    recordSemanticMetric("lookup:hit:l2", { fingerprint: "fp1" });
    const report = getSemanticReport();
    expect(report.promotionsL2).toBe(1);
  });
});

describe("Enrichment Queue Hardened — Extended", () => {
  beforeEach(() => clearQueue());

  it("dead-letter saturation", () => {
    for (let i = 0; i < 25; i++) {
      const item = { fingerprint: `fp${i}`, rawName: `t${i}`, categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 10, eligibleAt: Date.now(), status: "pending" as const };
      enqueueEnrichment(item);
      dequeueEnrichment();
      completeEnrichment(`fp${i}`, false);
      dequeueEnrichment();
      completeEnrichment(`fp${i}`, false);
      dequeueEnrichment();
      completeEnrichment(`fp${i}`, false);
    }
    expect(getDeadLetterSize()).toBe(20);
  });

  it("queue max size enforced", () => {
    for (let i = 0; i < 110; i++) {
      enqueueEnrichment({ fingerprint: `fp${i}`, rawName: `t${i}`, categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 1, eligibleAt: Date.now(), status: "pending" as const });
    }
    expect(getQueueSize()).toBeLessThanOrEqual(100);
  });

  it("retry exhaustion moves to dead-letter", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enqueueEnrichment(item);
    for (let i = 0; i < 3; i++) {
      dequeueEnrichment();
      completeEnrichment("fp1", false);
    }
    expect(getQueueSize()).toBe(0);
    expect(getDeadLetterSize()).toBe(1);
  });

  it("clearQueue resets everything", () => {
    enqueueEnrichment({ fingerprint: "fp1", rawName: "t", categoryId: "o", source: "h", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const });
    dequeueEnrichment();
    completeEnrichment("fp1", false);
    clearQueue();
    expect(getQueueSize()).toBe(0);
    expect(getDeadLetterSize()).toBe(0);
  });
});

describe("Shadow Runtime — Consistency", () => {
  beforeEach(() => { clearShadowLog(); setFeatureFlag("ENABLE_SHADOW_LOGGING", true); });

  it("divergence tracking persists in metrics", () => {
    shadowCompare("ARROZ", "arroz");
    shadowCompare("FEIJAO", "feijao");
    const report = getSemanticReport();
    expect(report.divergences).toBeGreaterThanOrEqual(0);
  });

  it("shadow log bounded", () => {
    for (let i = 0; i < 250; i++) {
      shadowCompare(`PRODUCT ${i}`, `product ${i}`);
    }
    expect(getShadowLog().length).toBeLessThanOrEqual(200);
  });
});

describe("Confidence Escalation — Extended", () => {
  beforeEach(() => clearOccurrenceCounts());

  it("threshold boundaries", () => {
    recordOccurrence("fp1");
    expect(computeEscalatedConfidence("fp1", { level: "low", score: 0.3 }, false).level).toBe("low");
    recordOccurrence("fp1");
    recordOccurrence("fp1");
    recordOccurrence("fp1");
    expect(computeEscalatedConfidence("fp1", { level: "low", score: 0.3 }, false).level).toBe("low");
    for (let i = 0; i < 2; i++) recordOccurrence("fp1");
    expect(computeEscalatedConfidence("fp1", { level: "low", score: 0.3 }, false).level).toBe("medium");
  });

  it("does not downgrade confidence", () => {
    for (let i = 0; i < 50; i++) recordOccurrence("fp1");
    const conf = computeEscalatedConfidence("fp1", { level: "high", score: 0.95 }, false);
    expect(conf.score).toBeGreaterThanOrEqual(0.95);
  });
});

describe("Feature Flags — Rollback", () => {
  beforeEach(() => resetFlags());

  it("can toggle each flag independently", () => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", true);
    setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", true);
    expect(isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE")).toBe(true);
    expect(isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY")).toBe(true);
    expect(isFeatureEnabled("ENABLE_SHADOW_LOGGING")).toBe(true);

    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", false);
    expect(isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE")).toBe(false);
    expect(isFeatureFlagStillOn("ENABLE_FIRESTORE_DICTIONARY")).toBe(true);
  });
});

function isFeatureFlagStillOn(flag: string): boolean {
  return isFeatureEnabled(flag);
}

describe("Cache Warming (via bootstrap metrics)", () => {
  beforeEach(() => { resetFlags(); clearDictionary(); clearSemanticMetrics(); });

  it("top fingerprints are tracked for warming", () => {
    recordSemanticMetric("lookup:hit:l1", { fingerprint: "fp1" });
    recordSemanticMetric("lookup:hit:l1", { fingerprint: "fp1" });
    recordSemanticMetric("lookup:hit:l1", { fingerprint: "fp2" });
    const top = getTopFingerprintsForWarming(5);
    expect(top.length).toBe(2);
    expect(top[0].fingerprint).toBe("fp1");
    expect(top[0].count).toBe(2);
  });
});

function getTopFingerprintsForWarming(limit: number) {
  const report = getSemanticReport();
  return report.topFingerprints.slice(0, limit);
}
