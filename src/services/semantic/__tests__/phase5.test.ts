import { describe, it, expect, beforeEach } from "vitest";
import { stripAccents, removeInvisibleChars, collapseWhitespace, isEAN } from "../textUtils";
import { recordOccurrence, getOccurrenceCount, computeEscalatedConfidence, clearOccurrenceCounts } from "../confidenceEscalation";
import { isEligibleForEnrichment, createEnrichmentItem } from "../enrichment/eligibility";
import { computePriority, computePriorityScore } from "../enrichment/priority";
import { enqueueEnrichment, dequeueEnrichment, completeEnrichment, getQueueSize, clearQueue } from "../enrichment/queue";
import { registerFromRaw, clearDictionary, lookupSemantic } from "../dictionary";
import { getSemanticReport, clearSemanticMetrics } from "../metrics";
import type { SemanticDictionaryEntry } from "../types";

describe("textUtils", () => {
  it("stripAccents removes accents", () => {
    expect(stripAccents("café")).toBe("cafe");
    expect(stripAccents("AÇÃO")).toBe("ACAO");
    expect(stripAccents("açúcar")).toBe("acucar");
  });

  it("stripAccents preserves ASCII", () => {
    expect(stripAccents("hello")).toBe("hello");
    expect(stripAccents("123")).toBe("123");
  });

  it("removeInvisibleChars strips HTML tags", () => {
    expect(removeInvisibleChars("<b>text</b>")).toBe(" text ");
  });

  it("removeInvisibleChars strips tabs", () => {
    expect(removeInvisibleChars("hello\tworld")).toBe("hello world");
  });

  it("collapseWhitespace normalizes spaces", () => {
    expect(collapseWhitespace("  hello   world  ")).toBe("hello world");
  });

  it("isEAN detects EAN codes", () => {
    expect(isEAN("7891025301511")).toBe(true);
    expect(isEAN("12345678")).toBe(true);
    expect(isEAN("abc")).toBe(false);
    expect(isEAN("1234567")).toBe(false);
  });
});

describe("confidenceEscalation", () => {
  beforeEach(() => {
    clearOccurrenceCounts();
  });

  it("first occurrence is low confidence", () => {
    recordOccurrence("fp1");
    const conf = computeEscalatedConfidence("fp1", { level: "low", score: 0.3 }, false);
    expect(conf.level).toBe("low");
    expect(conf.score).toBeGreaterThanOrEqual(0.3);
  });

  it("5 occurrences escalate to medium", () => {
    for (let i = 0; i < 5; i++) recordOccurrence("fp2");
    const conf = computeEscalatedConfidence("fp2", { level: "low", score: 0.3 }, false);
    expect(conf.level).toBe("medium");
    expect(conf.score).toBeGreaterThanOrEqual(0.6);
  });

  it("20 occurrences escalate to high", () => {
    for (let i = 0; i < 20; i++) recordOccurrence("fp3");
    const conf = computeEscalatedConfidence("fp3", { level: "low", score: 0.3 }, false);
    expect(conf.level).toBe("high");
    expect(conf.score).toBeGreaterThanOrEqual(0.9);
  });

  it("reviewed entries are not escalated", () => {
    for (let i = 0; i < 50; i++) recordOccurrence("fp4");
    const conf = computeEscalatedConfidence("fp4", { level: "low", score: 0.3 }, true);
    expect(conf.level).toBe("low");
    expect(conf.score).toBe(0.3);
  });

  it("getOccurrenceCount returns correct count", () => {
    recordOccurrence("fp5");
    recordOccurrence("fp5");
    recordOccurrence("fp5");
    expect(getOccurrenceCount("fp5")).toBe(3);
    expect(getOccurrenceCount("unknown")).toBe(0);
  });

  it("clearOccurrenceCounts resets", () => {
    recordOccurrence("fp6");
    clearOccurrenceCounts();
    expect(getOccurrenceCount("fp6")).toBe(0);
  });
});

describe("enrichment eligibility", () => {
  it("heuristic entry is eligible", () => {
    const entry: SemanticDictionaryEntry = {
      canonicalFingerprint: "fp1",
      canonicalName: "test",
      displayName: "test",
      categoryId: "outros",
      categoryLabel: "Outros",
      source: "heuristic",
      confidence: { level: "low", score: 0.3 },
      reviewed: false,
      updatedAt: Date.now(),
      normalizerVersion: "1.0.0",
    };
    expect(isEligibleForEnrichment(entry)).toBe(true);
  });

  it("manual entry is not eligible", () => {
    const entry: SemanticDictionaryEntry = {
      canonicalFingerprint: "fp2",
      canonicalName: "test",
      displayName: "test",
      categoryId: "outros",
      categoryLabel: "Outros",
      source: "manual",
      confidence: { level: "high", score: 1.0 },
      reviewed: true,
      updatedAt: Date.now(),
      normalizerVersion: "1.0.0",
    };
    expect(isEligibleForEnrichment(entry)).toBe(false);
  });

  it("high confidence reviewed is not eligible", () => {
    const entry: SemanticDictionaryEntry = {
      canonicalFingerprint: "fp3",
      canonicalName: "test",
      displayName: "test",
      categoryId: "outros",
      categoryLabel: "Outros",
      source: "heuristic",
      confidence: { level: "high", score: 0.95 },
      reviewed: true,
      updatedAt: Date.now(),
      normalizerVersion: "1.0.0",
    };
    expect(isEligibleForEnrichment(entry)).toBe(false);
  });
});

describe("enrichment priority", () => {
  it("high priority for 20+ occurrences", () => {
    const item = { occurrences: 25, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "test", categoryId: "outros", source: "heuristic", status: "pending" as const };
    expect(computePriority(item)).toBe("high");
  });

  it("medium priority for 5+ occurrences", () => {
    const item = { occurrences: 7, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "test", categoryId: "outros", source: "heuristic", status: "pending" as const };
    expect(computePriority(item)).toBe("medium");
  });

  it("low priority for <5 occurrences", () => {
    const item = { occurrences: 2, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "test", categoryId: "outros", source: "heuristic", status: "pending" as const };
    expect(computePriority(item)).toBe("low");
  });
});

describe("enrichment queue", () => {
  beforeEach(() => {
    clearQueue();
  });

  it("enqueue and dequeue", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enqueueEnrichment(item);
    expect(getQueueSize()).toBe(1);
    const job = dequeueEnrichment();
    expect(job).not.toBeNull();
    expect(job!.item.fingerprint).toBe("fp1");
  });

  it("deduplicates by fingerprint", () => {
    const item1 = { fingerprint: "fp1", rawName: "test1", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 3, eligibleAt: Date.now(), status: "pending" as const };
    const item2 = { fingerprint: "fp1", rawName: "test2", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enqueueEnrichment(item1);
    enqueueEnrichment(item2);
    expect(getQueueSize()).toBe(1);
  });

  it("completeEnrichment marks as completed", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enqueueEnrichment(item);
    dequeueEnrichment();
    completeEnrichment("fp1", true);
    expect(getQueueSize()).toBe(0);
  });
});

describe("metrics enhanced", () => {
  beforeEach(() => {
    clearSemanticMetrics();
  });

  it("getSemanticReport returns correct counts", async () => {
    registerFromRaw("TEST1", "outros", "Outros");
    registerFromRaw("TEST2", "mercearia", "Mercearia");
    await lookupSemantic("TEST1");
    await lookupSemantic("UNKNOWN");
    const report = getSemanticReport();
    expect(report.hits).toBe(1);
    expect(report.misses).toBe(1);
  });

  it("top fingerprints are tracked", async () => {
    registerFromRaw("TEST1", "outros", "Outros");
    registerFromRaw("TEST2", "outros", "Outros");
    await lookupSemantic("TEST1");
    await lookupSemantic("TEST2");
    await lookupSemantic("TEST1");
    const report = getSemanticReport();
    expect(report.topFingerprints.length).toBeGreaterThan(0);
  });
});
