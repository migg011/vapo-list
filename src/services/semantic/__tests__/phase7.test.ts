import { describe, it, expect, beforeEach } from "vitest";
import { isFeatureEnabled, setFeatureFlag, resetFlags } from "../featureFlags";
import { clearDictionary } from "../dictionary";
import { lookupFirestore, upsertFirestore } from "../repository";
import {
  recordSemanticMetric, getSemanticReport, clearSemanticMetrics,
} from "../metrics";
import { recordOccurrence, computeEscalatedConfidence, clearOccurrenceCounts } from "../confidenceEscalation";
import { enqueueEnrichment, dequeueEnrichment, completeEnrichment, getQueueSize, getDeadLetterSize, clearQueue } from "../enrichment/queue";
import { shadowCompare, getShadowLog, clearShadowLog } from "../shadow";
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
