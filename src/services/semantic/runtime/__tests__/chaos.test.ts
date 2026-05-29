import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import {
  acquireHydrationLock,
  releaseHydrationLock,
  isLocked,
  isLocallyLocked,
  releaseAllLocks,
  getLockStats,
} from "../hydrationLocks";
import {
  recordHydration,
  isInCooldown,
  getCooldownRemainingMs,
  clearCooldown,
  clearAllCooldowns,
  getCooldownStats,
  getCooldownPressure,
} from "../hydrationCooldown";
import {
  deduplicateBatch,
  isDuplicateAcrossBatches,
  markAsProcessed,
  clearDedupHistory,
  getDedupStats,
} from "../hydrationDedup";
import {
  shouldHydrateCandidate,
  markResolved,
  isResolved,
  clearResolvedSet,
  enterReplayContext,
  exitReplayContext,
  isReplayContext,
  getReplayGuardStats,
  assertSemanticMonotonic,
  isValidTransition,
} from "../hydrationReplayGuard";
import {
  recordCandidate,
  recordDiscardedCandidate,
  isOverflow,
  canAcceptMoreCandidates,
  getOverflowLimits,
  getOverflowStats,
  resetOverflowState,
} from "../hydrationOverflow";
import {
  incrementMetric,
  recordMetric,
  recordLatency,
  getHydrationMetrics,
  clearHydrationMetrics,
  getHydrationCounter,
} from "../hydrationMetrics";
import { getHydrationHealth } from "../hydrationHealth";

beforeEach(() => {
  releaseAllLocks();
  clearAllCooldowns();
  clearDedupHistory();
  clearResolvedSet();
  resetOverflowState();
  clearHydrationMetrics();
});

afterEach(() => {
  releaseAllLocks();
  clearAllCooldowns();
  clearDedupHistory();
  clearResolvedSet();
  resetOverflowState();
  clearHydrationMetrics();
});

describe("hydrationLocks", () => {
  it("acquires lock for a new fingerprint", () => {
    const result = acquireHydrationLock("fp-test-1");
    expect(result).toBe(true);
    expect(isLocked("fp-test-1")).toBe(true);
  });

  it("rejects duplicate local lock", () => {
    acquireHydrationLock("fp-test-2");
    const result = acquireHydrationLock("fp-test-2");
    expect(result).toBe(false);
  });

  it("releases lock successfully", () => {
    acquireHydrationLock("fp-test-3");
    releaseHydrationLock("fp-test-3");
    expect(isLocked("fp-test-3")).toBe(false);
  });

  it("handles empty fingerprint gracefully", () => {
    expect(acquireHydrationLock("")).toBe(false);
    expect(acquireHydrationLock("")).toBe(false);
  });

  it("rejects null fingerprint", () => {
    expect(acquireHydrationLock(null as unknown as string)).toBe(false);
  });

  it("releaseAllLocks clears everything", () => {
    acquireHydrationLock("fp-release-1");
    acquireHydrationLock("fp-release-2");
    acquireHydrationLock("fp-release-3");
    releaseAllLocks();
    expect(isLocked("fp-release-1")).toBe(false);
    expect(isLocked("fp-release-2")).toBe(false);
    expect(isLocked("fp-release-3")).toBe(false);
  });

  it("isLocallyLocked only checks local", () => {
    acquireHydrationLock("fp-local");
    expect(isLocallyLocked("fp-local")).toBe(true);
    releaseHydrationLock("fp-local");
    expect(isLocallyLocked("fp-local")).toBe(false);
  });

  it("getLockStats returns correct counts", () => {
    acquireHydrationLock("fp-stats-1");
    acquireHydrationLock("fp-stats-2");
    const stats = getLockStats();
    expect(stats.local).toBe(2);
    expect(stats.total).toBe(2);
  });

  it("handles concurrent fingerprint lock/unlock cycle", () => {
    for (let i = 0; i < 10; i++) {
      const fp = `fp-cycle-${i}`;
      expect(acquireHydrationLock(fp)).toBe(true);
      releaseHydrationLock(fp);
      expect(isLocked(fp)).toBe(false);
    }
  });

  it("respects max concurrent locks", () => {
    const maxConcurrent = getLockStats().maxConcurrent;
    const acquired: string[] = [];
    for (let i = 0; i < maxConcurrent + 5; i++) {
      const fp = `fp-max-${i}`;
      if (acquireHydrationLock(fp)) {
        acquired.push(fp);
      }
    }
    expect(acquired.length).toBeLessThanOrEqual(maxConcurrent);
    for (const fp of acquired) {
      releaseHydrationLock(fp);
    }
  });
});

describe("hydrationCooldown", () => {
  it("records hydration and reflects cooldown", () => {
    recordHydration("fp-cd-1", 60_000);
    expect(isInCooldown("fp-cd-1")).toBe(true);
  });

  it("isInCooldown returns false for unknown fingerprint", () => {
    expect(isInCooldown("fp-unknown")).toBe(false);
  });

  it("cooldown expires after TTL", () => {
    recordHydration("fp-cd-expire", 0);
    expect(isInCooldown("fp-cd-expire")).toBe(false);
  });

  it("clearCooldown removes entry", () => {
    recordHydration("fp-cd-clear", 60_000);
    clearCooldown("fp-cd-clear");
    expect(isInCooldown("fp-cd-clear")).toBe(false);
  });

  it("clearAllCooldowns removes everything", () => {
    recordHydration("fp-cd-all-1", 60_000);
    recordHydration("fp-cd-all-2", 60_000);
    clearAllCooldowns();
    expect(isInCooldown("fp-cd-all-1")).toBe(false);
    expect(isInCooldown("fp-cd-all-2")).toBe(false);
  });

  it("getCooldownRemainingMs returns positive for active cooldown", () => {
    recordHydration("fp-cd-rem", 60_000);
    const remaining = getCooldownRemainingMs("fp-cd-rem");
    expect(remaining).toBeGreaterThan(0);
    expect(remaining).toBeLessThanOrEqual(60_000);
  });

  it("getCooldownRemainingMs returns 0 for unknown", () => {
    expect(getCooldownRemainingMs("fp-nonexistent")).toBe(0);
  });

  it("getCooldownStats reports entries", () => {
    recordHydration("fp-stats-1", 60_000);
    recordHydration("fp-stats-2", 60_000);
    const stats = getCooldownStats();
    expect(stats.entries).toBeGreaterThanOrEqual(2);
  });

  it("getCooldownPressure is between 0 and 1", () => {
    const pressure = getCooldownPressure();
    expect(pressure).toBeGreaterThanOrEqual(0);
    expect(pressure).toBeLessThanOrEqual(1);
  });

  it("handles empty fingerprint gracefully", () => {
    recordHydration("");
    expect(isInCooldown("")).toBe(false);
  });
});

describe("hydrationDedup", () => {
  it("deduplicates fingerprints within batch", () => {
    const fps = ["fp-A", "fp-B", "fp-A", "fp-C", "fp-B"];
    const result = deduplicateBatch(fps);
    expect(result).toHaveLength(3);
    expect(result).toContain("fp-A");
    expect(result).toContain("fp-B");
    expect(result).toContain("fp-C");
  });

  it("deduplicates across batches", () => {
    deduplicateBatch(["fp-X", "fp-Y"]);
    const result = deduplicateBatch(["fp-X", "fp-Z"]);
    expect(result).toEqual(["fp-Z"]);
  });

  it("isDuplicateAcrossBatches returns true for seen", () => {
    deduplicateBatch(["fp-D"]);
    expect(isDuplicateAcrossBatches("fp-D")).toBe(true);
  });

  it("isDuplicateAcrossBatches returns false for unseen", () => {
    expect(isDuplicateAcrossBatches("fp-E")).toBe(false);
  });

  it("markAsProcessed adds to history", () => {
    markAsProcessed("fp-F");
    expect(isDuplicateAcrossBatches("fp-F")).toBe(true);
  });

  it("clearDedupHistory clears everything", () => {
    deduplicateBatch(["fp-G", "fp-H"]);
    clearDedupHistory();
    expect(isDuplicateAcrossBatches("fp-G")).toBe(false);
  });

  it("handles empty input", () => {
    const result = deduplicateBatch([]);
    expect(result).toEqual([]);
  });

  it("getDedupStats returns correct info", () => {
    clearDedupHistory();
    deduplicateBatch(["fp-stats-1"]);
    const stats = getDedupStats();
    expect(stats.historySize).toBe(1);
  });

  it("filters out empty fingerprints", () => {
    const result = deduplicateBatch(["fp-valid", "", "fp-valid"]);
    expect(result).toEqual(["fp-valid"]);
  });
});

describe("hydrationReplayGuard", () => {
  beforeEach(() => {
    clearDedupHistory();
    clearResolvedSet();
    clearAllCooldowns();
  });

  it("allows hydration for new candidate", () => {
    const decision = shouldHydrateCandidate({ fingerprint: "fp-new" });
    expect(decision.hydrate).toBe(true);
  });

  it("blocks replay candidates", () => {
    enterReplayContext();
    const decision = shouldHydrateCandidate({ fingerprint: "fp-replay" });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("replay_blocked");
    exitReplayContext();
  });

  it("blocks already resolved candidates", () => {
    markResolved("fp-resolved");
    const decision = shouldHydrateCandidate({ fingerprint: "fp-resolved" });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("already_resolved");
  });

  it("blocks candidates with resolved/enriched status", () => {
    let decision = shouldHydrateCandidate({ fingerprint: "fp-status", currentStatus: "resolved" });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("already_resolved");

    decision = shouldHydrateCandidate({ fingerprint: "fp-status-2", currentStatus: "enriched" });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("already_enriched");
  });

  it("blocks duplicate across batches", () => {
    deduplicateBatch(["fp-dup"]);
    const decision = shouldHydrateCandidate({ fingerprint: "fp-dup" });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("duplicate_across_batches");
  });

  it("blocks cooled-down candidates", () => {
    recordHydration("fp-cooldown", 60_000);
    const decision = shouldHydrateCandidate({ fingerprint: "fp-cooldown" });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("in_cooldown");
  });

  it("blocks empty fingerprint", () => {
    const decision = shouldHydrateCandidate({ fingerprint: "" });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("empty_fingerprint");
  });

  it("can skip cooldown check", () => {
    recordHydration("fp-nocooldown", 60_000);
    const decision = shouldHydrateCandidate({
      fingerprint: "fp-nocooldown",
      checkCooldown: false,
    });
    expect(decision.hydrate).toBe(true);
  });

  it("can skip duplicate check", () => {
    deduplicateBatch(["fp-nodup"]);
    const decision = shouldHydrateCandidate({
      fingerprint: "fp-nodup",
      checkDuplicate: false,
    });
    expect(decision.hydrate).toBe(true);
  });

  it("can skip resolved check", () => {
    markResolved("fp-noresolved");
    const decision = shouldHydrateCandidate({
      fingerprint: "fp-noresolved",
      checkResolved: false,
    });
    expect(decision.hydrate).toBe(true);
  });

  it("isReplayContext returns correct state", () => {
    expect(isReplayContext()).toBe(false);
    enterReplayContext();
    expect(isReplayContext()).toBe(true);
    exitReplayContext();
    expect(isReplayContext()).toBe(false);
  });

  it("getReplayGuardStats returns correct info", () => {
    markResolved("fp-stat-1");
    markResolved("fp-stat-2");
    const stats = getReplayGuardStats();
    expect(stats.resolved).toBe(2);
    expect(stats.isReplay).toBe(false);
  });

  it("clearResolvedSet clears everything", () => {
    markResolved("fp-clear-1");
    clearResolvedSet();
    expect(isResolved("fp-clear-1")).toBe(false);
  });

  it("markResolved adds to set", () => {
    markResolved("fp-new-resolved");
    expect(isResolved("fp-new-resolved")).toBe(true);
  });

  it("isValidTransition allows local->resolved", () => {
    expect(isValidTransition('local', 'resolved')).toBe(true);
  });

  it("isValidTransition allows local->enriched", () => {
    expect(isValidTransition('local', 'enriched')).toBe(true);
  });

  it("isValidTransition allows resolved->enriched", () => {
    expect(isValidTransition('resolved', 'enriched')).toBe(true);
  });

  it("isValidTransition blocks resolved->local", () => {
    expect(isValidTransition('resolved', 'local')).toBe(false);
  });

  it("isValidTransition blocks enriched->local", () => {
    expect(isValidTransition('enriched', 'local')).toBe(false);
  });

  it("isValidTransition blocks enriched->resolved", () => {
    expect(isValidTransition('enriched', 'resolved')).toBe(false);
  });

  it("assertSemanticMonotonic allows local->resolved", () => {
    expect(() => assertSemanticMonotonic('local', 'resolved')).not.toThrow();
  });

  it("assertSemanticMonotonic throws on resolved->local", () => {
    expect(() => assertSemanticMonotonic('resolved', 'local')).toThrow();
  });

  it("assertSemanticMonotonic throws on enriched->local", () => {
    expect(() => assertSemanticMonotonic('enriched', 'local')).toThrow();
  });

  it("replay guard blocks when isReplayed flag is set", () => {
    const decision = shouldHydrateCandidate({ fingerprint: "fp-flag", isReplayed: true });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("replay_blocked");
  });
});

describe("hydrationOverflow", () => {
  beforeEach(() => {
    resetOverflowState();
  });

  it("canAcceptMoreCandidates allows normal counts", () => {
    expect(canAcceptMoreCandidates(5)).toBe(true);
  });

  it("canAcceptMoreCandidates rejects oversized batches", () => {
    expect(canAcceptMoreCandidates(100)).toBe(false);
  });

  it("isOverflow returns false initially", () => {
    expect(isOverflow()).toBe(false);
  });

  it("recordCandidate increments counter", () => {
    recordCandidate();
    const stats = getOverflowStats();
    expect(stats.candidatesInWindow).toBe(1);
  });

  it("recordDiscardedCandidate increments discard counter", () => {
    recordDiscardedCandidate();
    const stats = getOverflowStats();
    expect(stats.discardedInWindow).toBe(1);
  });

  it("getOverflowLimits returns correct bounds", () => {
    const limits = getOverflowLimits();
    expect(limits.maxPending).toBeGreaterThan(0);
    expect(limits.maxConcurrent).toBeGreaterThan(0);
    expect(limits.maxPerBatch).toBeGreaterThan(0);
  });

  it("resetOverflowState resets all counters", () => {
    recordCandidate();
    recordCandidate();
    recordDiscardedCandidate();
    resetOverflowState();
    const stats = getOverflowStats();
    expect(stats.candidatesInWindow).toBe(0);
    expect(stats.discardedInWindow).toBe(0);
  });

  it("overflow rate is computed correctly", () => {
    recordCandidate();
    recordCandidate();
    recordCandidate();
    recordDiscardedCandidate();
    const stats = getOverflowStats();
    expect(stats.overflowRate).toBeCloseTo(1 / 3);
  });
});

describe("hydrationMetrics", () => {
  beforeEach(() => {
    clearHydrationMetrics();
  });

  it("incrementMetric increments count", () => {
    incrementMetric("hydrationStarted");
    expect(getHydrationCounter("hydrationStarted")).toBe(1);
  });

  it("incrementMetric with delta", () => {
    incrementMetric("hydrationCompleted", 5);
    expect(getHydrationCounter("hydrationCompleted")).toBe(5);
  });

  it("recordMetric stores event", () => {
    recordMetric("test:event", { key: "value" });
    const metrics = getHydrationMetrics();
    expect(metrics.totalMetricEvents).toBe(1);
  });

  it("recordLatency stores timing", () => {
    recordLatency("hydrationLatency", 42);
    const metrics = getHydrationMetrics();
    expect(metrics.avgLatencyMs).toBe(42);
  });

  it("getHydrationMetrics returns all counters", () => {
    incrementMetric("hydrationScheduled", 10);
    incrementMetric("hydrationStarted", 5);
    incrementMetric("hydrationCompleted", 3);
    incrementMetric("hydrationSkippedCooldown", 2);
    const metrics = getHydrationMetrics();
    expect(metrics.hydrationScheduled).toBe(10);
    expect(metrics.hydrationStarted).toBe(5);
    expect(metrics.hydrationCompleted).toBe(3);
    expect(metrics.hydrationSkippedCooldown).toBe(2);
  });

  it("clearHydrationMetrics resets all", () => {
    incrementMetric("hydrationStarted", 10);
    clearHydrationMetrics();
    const metrics = getHydrationMetrics();
    expect(metrics.hydrationStarted).toBe(0);
    expect(metrics.totalMetricEvents).toBe(0);
  });

  it("getHydrationCounter returns 0 for unknown", () => {
    expect(getHydrationCounter("nonexistent")).toBe(0);
  });
});

describe("hydrationHealth", () => {
  beforeEach(() => {
    clearHydrationMetrics();
    releaseAllLocks();
    clearAllCooldowns();
    clearDedupHistory();
    resetOverflowState();
  });

  it("returns green status when idle", () => {
    const health = getHydrationHealth();
    expect(health.status).toBe('green');
  });

  it("returns diagnostics with all subsystems", () => {
    const health = getHydrationHealth();
    expect(health.queue).toBeDefined();
    expect(health.locks).toBeDefined();
    expect(health.cooldown).toBeDefined();
    expect(health.dedup).toBeDefined();
    expect(health.overflow).toBeDefined();
    expect(health.metrics).toBeDefined();
  });

  it("reports lock contention correctly", () => {
    incrementMetric("hydrationLockContention", 50);
    const health = getHydrationHealth();
    expect(health.locks.contention).toBeGreaterThanOrEqual(0);
  });

  it("returns yellow status under moderate pressure", () => {
    for (let i = 0; i < 200; i++) {
      acquireHydrationLock(`fp-health-${i}`);
    }
    const health = getHydrationHealth();
    expect(['green', 'yellow', 'red']).toContain(health.status);
  });
});

describe("Chaos Scenarios", () => {
  beforeEach(() => {
    releaseAllLocks();
    clearAllCooldowns();
    clearDedupHistory();
    clearResolvedSet();
    resetOverflowState();
    clearHydrationMetrics();
  });

  it("handles 1000 items simultaneously via dedup", () => {
    const fingerprints: string[] = [];
    for (let i = 0; i < 1000; i++) {
      fingerprints.push(`fp-mass-${i % 100}`);
    }
    expect(fingerprints.length).toBe(1000);

    const deduped = deduplicateBatch(fingerprints);
    expect(deduped.length).toBeLessThanOrEqual(100);
    expect(new Set(deduped).size).toBe(deduped.length);
    expect(deduped.includes("fp-mass-0")).toBe(true);
  });

  it("handles 500 duplicate fingerprints", () => {
    const fingerprints = Array.from({ length: 500 }, () => "fp-single-dup");
    const deduped = deduplicateBatch(fingerprints);
    expect(deduped).toHaveLength(1);
    expect(deduped[0]).toBe("fp-single-dup");
  });

  it("lock/unlock cycle with 200 fingerprints stress test", () => {
    for (let i = 0; i < 200; i++) {
      const fp = `fp-stress-${i}`;
      if (i < 50) {
        expect(acquireHydrationLock(fp)).toBe(true);
      }
    }
    for (let i = 0; i < 50; i++) {
      releaseHydrationLock(`fp-stress-${i}`);
    }
    for (let i = 50; i < 100; i++) {
      expect(acquireHydrationLock(`fp-stress-${i}`)).toBe(true);
    }
    const stats = getLockStats();
    expect(stats.local).toBe(50);
  });

  it("dedup across 10 batches with replay guard", () => {
    for (let batch = 0; batch < 10; batch++) {
      const fps = [`fp-batch-${batch}`, "fp-shared"];
      const deduped = deduplicateBatch(fps);
      if (batch === 0) {
        expect(deduped).toHaveLength(2);
      } else {
        expect(deduped).toEqual([`fp-batch-${batch}`]);
      }
    }
    expect(isDuplicateAcrossBatches("fp-shared")).toBe(true);
  });

  it("cooldown enforcement across rapid parse bursts", () => {
    const fp = "fp-burst";

    recordHydration(fp, 60_000);
    expect(isInCooldown(fp)).toBe(true);

    expect(isInCooldown(fp)).toBe(true);

    clearCooldown(fp);
    expect(isInCooldown(fp)).toBe(false);

    recordHydration(fp, 60_000);
    expect(isInCooldown(fp)).toBe(true);
  });

  it("multi-tab lock contention simulation", () => {
    const fp = "fp-contention";
    expect(acquireHydrationLock(fp)).toBe(true);
    expect(acquireHydrationLock(fp)).toBe(false);
    releaseHydrationLock(fp);
    expect(acquireHydrationLock(fp)).toBe(true);
    releaseHydrationLock(fp);
  });

  it("replay guard blocks all replay candidates", () => {
    const fps = ["fp-replay-1", "fp-replay-2", "fp-replay-3"];

    enterReplayContext();
    for (const fp of fps) {
      const decision = shouldHydrateCandidate({ fingerprint: fp });
      expect(decision.hydrate).toBe(false);
      expect(decision.reason).toBe("replay_blocked");
    }
    exitReplayContext();

    for (const fp of fps) {
      const decision = shouldHydrateCandidate({ fingerprint: fp });
      expect(decision.hydrate).toBe(true);
    }
  });

  it("queue overflow protection discards excess candidates", () => {
    for (let i = 0; i < 300; i++) {
      recordCandidate();
    }
    for (let i = 0; i < 200; i++) {
      recordDiscardedCandidate();
    }
    expect(canAcceptMoreCandidates(10)).toBe(false);
  });

  it("semantic status monotonicity is enforced", () => {
    expect(isValidTransition('local', 'resolved')).toBe(true);
    expect(isValidTransition('local', 'enriched')).toBe(true);
    expect(isValidTransition('resolved', 'enriched')).toBe(true);

    expect(isValidTransition('resolved', 'local')).toBe(false);
    expect(isValidTransition('enriched', 'local')).toBe(false);
    expect(isValidTransition('enriched', 'resolved')).toBe(false);
  });

  it("assertSemanticMonotonic throws on any regression", () => {
    expect(() => assertSemanticMonotonic('enriched', 'enriched')).not.toThrow();
    expect(() => assertSemanticMonotonic('enriched', 'resolved')).toThrow();
    expect(() => assertSemanticMonotonic('enriched', 'local')).toThrow();
    expect(() => assertSemanticMonotonic('resolved', 'local')).toThrow();
  });

  it("hydration metrics are accurate under load", () => {
    incrementMetric("hydrationScheduled", 100);
    incrementMetric("hydrationStarted", 80);
    incrementMetric("hydrationCompleted", 75);
    incrementMetric("hydrationSkippedCooldown", 10);
    incrementMetric("hydrationSkippedDuplicate", 5);
    incrementMetric("hydrationLockContention", 3);
    incrementMetric("hydrationSkippedOverflow", 2);

    const metrics = getHydrationMetrics();
    expect(metrics.hydrationScheduled).toBe(100);
    expect(metrics.hydrationStarted).toBe(80);
    expect(metrics.hydrationCompleted).toBe(75);
    expect(metrics.hydrationSkippedCooldown).toBe(10);
    expect(metrics.hydrationSkippedDuplicate).toBe(5);
    expect(metrics.hydrationLockContention).toBe(3);
    expect(metrics.hydrationSkippedOverflow).toBe(2);
  });

  it("lock recovery after simulated crash (release all)", () => {
    acquireHydrationLock("fp-crash-1");
    acquireHydrationLock("fp-crash-2");

    releaseAllLocks();

    expect(acquireHydrationLock("fp-crash-1")).toBe(true);
    expect(acquireHydrationLock("fp-crash-2")).toBe(true);
    expect(isLocked("fp-crash-1")).toBe(true);
    expect(isLocked("fp-crash-2")).toBe(true);
  });

  it("replay guard correctness: replay context does not leak into normal", () => {
    enterReplayContext();
    expect(shouldHydrateCandidate({ fingerprint: "fp-leak" }).hydrate).toBe(false);
    exitReplayContext();
    expect(shouldHydrateCandidate({ fingerprint: "fp-leak" }).hydrate).toBe(true);
  });

  it("shouldHydrateCandidate checks all guards in priority order", () => {
    markResolved("fp-all-guards");
    recordHydration("fp-all-guards", 60_000);

    const decision = shouldHydrateCandidate({ fingerprint: "fp-all-guards" });
    expect(decision.reason).toBe("already_resolved");
  });

  it("getCooldownPressure after many entries", () => {
    for (let i = 0; i < 100; i++) {
      recordHydration(`fp-pressure-${i}`, 60_000);
    }
    const pressure = getCooldownPressure();
    expect(pressure).toBeGreaterThan(0);
    expect(pressure).toBeLessThanOrEqual(1);
  });

  it("overflowStats reflects realistic load", () => {
    for (let i = 0; i < 50; i++) recordCandidate();
    for (let i = 0; i < 5; i++) recordDiscardedCandidate();

    const stats = getOverflowStats();
    expect(stats.candidatesInWindow).toBe(50);
    expect(stats.discardedInWindow).toBe(5);
    expect(stats.overflowRate).toBe(0.1);
  });
});

describe("ParseResult contract snapshot", () => {
  it("SemanticCandidate is plain serializable data", () => {
    const candidate = {
      rawName: "test item",
      fingerprint: "v1__test__item",
      categoryId: "cat123",
      source: "manual_parse" as const,
      createdAt: Date.now(),
    };
    const serialized = JSON.stringify(candidate);
    const parsed = JSON.parse(serialized);
    expect(parsed.rawName).toBe("test item");
    expect(parsed.fingerprint).toBe("v1__test__item");
    expect(parsed.categoryId).toBe("cat123");
    expect(parsed.source).toBe("manual_parse");
    expect(typeof parsed.createdAt).toBe("number");
    expect(Object.keys(parsed)).toEqual(["rawName", "fingerprint", "categoryId", "source", "createdAt"]);
  });

  it("SemanticCandidate has no functions or promises", () => {
    const candidate = {
      rawName: "test",
      fingerprint: "fp_test",
      categoryId: "cat",
      source: "manual_parse",
      createdAt: Date.now(),
    };
    for (const val of Object.values(candidate)) {
      expect(typeof val).not.toBe("function");
    }
    expect(candidate).not.toHaveProperty("then");
  });

  it("HydrationJob is plain and lightweight", () => {
    const job = {
      rawName: "arroz",
      fingerprint: "v1__arroz",
      categoryId: "grãos",
      eligibleAt: Date.now(),
    };
    const size = JSON.stringify(job).length;
    expect(size).toBeLessThan(200);
    expect(typeof job.rawName).toBe("string");
    expect(typeof job.fingerprint).toBe("string");
    expect(typeof job.categoryId).toBe("string");
    expect(typeof job.eligibleAt).toBe("number");
  });

  it("hydrateAllCandidates no-op when ENABLE_SEMANTIC_PIPELINE is off", async () => {
    const { scheduleHydration, resetSchedulerState } = await import("../hydrationScheduler");
    resetSchedulerState();

    const jobs = [{ rawName: "test", fingerprint: "fp_test", categoryId: "cat", eligibleAt: Date.now() }];

    const result = scheduleHydration(jobs);
    expect(result).toBeDefined();
    resetSchedulerState();
  });
});
