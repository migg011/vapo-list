import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  createSnapshot,
  validateSnapshot,
  computeChecksum,
  getSchemaVersion,
} from "../persistenceSerializer";
import type { RuntimeSnapshotPayload, SemanticRuntimeSnapshot } from "../persistenceSerializer";
import {
  saveSnapshot,
  loadLatestSnapshot,
  countSnapshots,
  deleteAllSnapshots,
  isIndexedDBAvailable,
  closeDB,
} from "../persistenceStore";
import { evictCooldowns, evictDedupHistory, evictResolvedFingerprints, getEvictionLimits } from "../persistenceEviction";
import { recoverRuntimeState } from "../persistenceRecovery";
import {
  incrementPersistenceMetric,
  recordPersistenceMetric,
  recordPersistenceLatency,
  getPersistenceMetrics,
  clearPersistenceMetrics,
  getPersistenceCounter,
} from "../persistenceMetrics";
import { getPersistenceHealth } from "../persistenceHealth";
import {
  scheduleSnapshot,
  forceSnapshot,
  cancelScheduledSnapshot,
  bootRecovery,
  markStateChanged,
  getPersistenceSchedulerState,
  resetPersistenceScheduler,
} from "../persistenceHydration";

// Runtime state imports for recovery testing
import {
  bulkRestoreCooldowns,
  getAllCooldowns,
  clearAllCooldowns,
} from "../../../runtime/hydrationCooldown";
import {
  bulkRestoreDedupHistory,
  getAllDedupHistory,
  clearDedupHistory,
} from "../../../runtime/hydrationDedup";
import {
  bulkRestoreResolved,
  getAllResolved,
  clearResolvedSet,
} from "../../../runtime/hydrationReplayGuard";
import {
  restoreOverflowWindow,
  getOverflowWindow,
  resetOverflowState,
} from "../../../runtime/hydrationOverflow";
import {
  bulkRestoreCounters,
  getAllCounters,
  clearHydrationMetrics,
} from "../../../runtime/hydrationMetrics";

beforeEach(async () => {
  clearAllCooldowns();
  clearDedupHistory();
  clearResolvedSet();
  resetOverflowState();
  clearHydrationMetrics();
  clearPersistenceMetrics();
  resetPersistenceScheduler();
  await deleteAllSnapshots();
});

afterEach(async () => {
  clearPersistenceMetrics();
  resetPersistenceScheduler();
  await deleteAllSnapshots();
  closeDB();
});

describe("persistenceSerializer", () => {
  it("creates valid snapshot", () => {
    const snapshot = createSnapshot(
      [{ fingerprint: "fp1", hydratedAt: 1000, ttl: 100000 }],
      ["fp-resolved"],
      [{ fingerprint: "fp-dedup", lastSeen: 2000 }],
      { startTime: 1000, candidateCount: 5, discardedCount: 1 },
      {
        hydrationScheduled: 10,
        hydrationStarted: 5,
        hydrationCompleted: 3,
        hydrationSkippedCooldown: 2,
        hydrationSkippedDuplicate: 1,
        hydrationSkippedReplay: 0,
        hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0,
        hydrationLockContention: 0,
        hydrationBatchSize: 1,
        hydrationActiveWorkers: 0,
        hydrationCooldownHits: 2,
      },
    );
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.checksum).toMatch(/^cs_/);
    expect(snapshot.createdAt).toBeGreaterThan(0);
    expect(snapshot.data.cooldowns).toHaveLength(1);
    expect(snapshot.data.resolvedFingerprints).toHaveLength(1);
    expect(snapshot.data.dedupHistory).toHaveLength(1);
  });

  it("computeChecksum is deterministic", () => {
    const data: RuntimeSnapshotPayload = {
      cooldowns: [{ fingerprint: "fp", hydratedAt: 1, ttl: 2 }],
      resolvedFingerprints: ["r1"],
      dedupHistory: [{ fingerprint: "d1", lastSeen: 3 }],
      overflow: { startTime: 0, candidateCount: 0, discardedCount: 0 },
      metrics: {
        hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
        hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
        hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0, hydrationLockContention: 0,
        hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
      },
    };
    const c1 = computeChecksum(data);
    const c2 = computeChecksum(data);
    expect(c1).toBe(c2);
  });

  it("validateSnapshot accepts valid snapshot", () => {
    const snapshot = createSnapshot([], [], [], { startTime: 0, candidateCount: 0, discardedCount: 0 }, {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    const result = validateSnapshot(snapshot);
    expect(result.valid).toBe(true);
    expect(result.parsed).toBeDefined();
  });

  it("validateSnapshot rejects null", () => {
    const result = validateSnapshot(null);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("not_an_object");
  });

  it("validateSnapshot rejects wrong schema version", () => {
    const s = createSnapshot([], [], [], { startTime: 0, candidateCount: 0, discardedCount: 0 }, {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    const bad = { ...s, schemaVersion: 0 };
    const result = validateSnapshot(bad);
    expect(result.valid).toBe(false);
  });

  it("validateSnapshot rejects checksum mismatch", () => {
    const s = createSnapshot([], [], [], { startTime: 0, candidateCount: 0, discardedCount: 0 }, {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    const tampered = { ...s, checksum: "cs_tampered" };
    const result = validateSnapshot(tampered);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("checksum_mismatch");
  });

  it("getSchemaVersion returns current version", () => {
    expect(getSchemaVersion()).toBe(1);
  });
});

describe("persistenceStore (IndexedDB)", () => {
  it("isIndexedDBAvailable returns true in test env", async () => {
    const available = await isIndexedDBAvailable();
    expect(available).toBe(true);
  });

  it("saveSnapshot and loadLatestSnapshot round-trips", async () => {
    const s1 = createSnapshot(
      [{ fingerprint: "fp-store", hydratedAt: 100, ttl: 99999 }],
      ["resolved-1"],
      [{ fingerprint: "dedup-1", lastSeen: 200 }],
      { startTime: 50, candidateCount: 3, discardedCount: 0 },
      {
        hydrationScheduled: 5, hydrationStarted: 3, hydrationCompleted: 2,
        hydrationSkippedCooldown: 1, hydrationSkippedDuplicate: 0,
        hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0, hydrationLockContention: 0,
        hydrationBatchSize: 1, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
      },
    );
    await saveSnapshot(s1);
    const loaded = await loadLatestSnapshot();
    expect(loaded).not.toBeNull();
    expect(loaded!.checksum).toBe(s1.checksum);
    const parsed = JSON.parse(loaded!.data);
    expect(parsed.cooldowns[0].fingerprint).toBe("fp-store");
    expect(parsed.resolvedFingerprints[0]).toBe("resolved-1");
  });

  it("countSnapshots returns correct count", async () => {
    expect(await countSnapshots()).toBe(0);
    for (let i = 0; i < 3; i++) {
      await saveSnapshot(createSnapshot([], [], [], { startTime: i, candidateCount: 0, discardedCount: 0 }, {
        hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
        hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
        hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0, hydrationLockContention: 0,
        hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
      }));
    }
    expect(await countSnapshots()).toBe(3);
  });

  it("truncates to MAX_SNAPSHOTS", async () => {
    for (let i = 0; i < 10; i++) {
      await saveSnapshot(createSnapshot([], [], [], { startTime: i, candidateCount: 0, discardedCount: 0 }, {
        hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
        hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
        hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0, hydrationLockContention: 0,
        hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
      }));
    }
    expect(await countSnapshots()).toBeLessThanOrEqual(5);
  });

  it("loadLatestSnapshot returns null when empty", async () => {
    const loaded = await loadLatestSnapshot();
    expect(loaded).toBeNull();
  });

  it("deleteAllSnapshots clears everything", async () => {
    await saveSnapshot(createSnapshot([], [], [], { startTime: 0, candidateCount: 0, discardedCount: 0 }, {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    }));
    await deleteAllSnapshots();
    expect(await countSnapshots()).toBe(0);
  });
});

describe("persistenceEviction", () => {
  it("evictCooldowns removes expired entries", () => {
    const entries = [
      { fingerprint: "expired", hydratedAt: 0, ttl: 1 },
      { fingerprint: "valid", hydratedAt: 100, ttl: Date.now() + 100000 },
    ];
    const result = evictCooldowns(entries);
    expect(result).toHaveLength(1);
    expect(result[0].fingerprint).toBe("valid");
  });

  it("evictCooldowns truncates oversized list", () => {
    const entries = Array.from({ length: 15000 }, (_, i) => ({
      fingerprint: `fp-${i}`,
      hydratedAt: i,
      ttl: Date.now() + 100000,
    }));
    const result = evictCooldowns(entries);
    expect(result.length).toBeLessThanOrEqual(10000);
  });

  it("evictDedupHistory truncates by LRU", () => {
    const entries = Array.from({ length: 12000 }, (_, i) => ({
      fingerprint: `dedup-${i}`,
      lastSeen: i,
    }));
    const result = evictDedupHistory(entries);
    expect(result.length).toBeLessThanOrEqual(10000);
    expect(result[0].fingerprint).toBe("dedup-2000");
  });

  it("evictResolvedFingerprints truncates", () => {
    const fps = Array.from({ length: 12000 }, (_, i) => `resolved-${i}`);
    const result = evictResolvedFingerprints(fps);
    expect(result.length).toBeLessThanOrEqual(10000);
  });

  it("getEvictionLimits returns bounds", () => {
    const limits = getEvictionLimits();
    expect(limits.maxCooldowns).toBeGreaterThan(0);
    expect(limits.maxDedup).toBeGreaterThan(0);
    expect(limits.maxResolved).toBeGreaterThan(0);
  });
});

describe("persistenceMetrics", () => {
  beforeEach(() => clearPersistenceMetrics());

  it("incrementPersistenceMetric works", () => {
    incrementPersistenceMetric("persistenceWrites");
    expect(getPersistenceCounter("persistenceWrites")).toBe(1);
  });

  it("recordPersistenceMetric stores event", () => {
    recordPersistenceMetric("test:event", { key: "val" });
    const m = getPersistenceMetrics();
    expect(m.totalPersistenceEvents).toBe(1);
  });

  it("recordPersistenceLatency stores timing", () => {
    recordPersistenceLatency("persistenceSnapshotLatency", 50);
    const m = getPersistenceMetrics();
    expect(m.avgLatencyMs).toBe(50);
  });

  it("getPersistenceMetrics returns all counters", () => {
    incrementPersistenceMetric("persistenceWrites", 10);
    incrementPersistenceMetric("persistenceReads", 5);
    incrementPersistenceMetric("persistenceFailures", 1);
    const m = getPersistenceMetrics();
    expect(m.persistenceWrites).toBe(10);
    expect(m.persistenceReads).toBe(5);
    expect(m.persistenceFailures).toBe(1);
  });

  it("clearPersistenceMetrics resets", () => {
    incrementPersistenceMetric("persistenceWrites", 10);
    clearPersistenceMetrics();
    expect(getPersistenceCounter("persistenceWrites")).toBe(0);
  });
});

describe("persistenceHealth", () => {
  beforeEach(async () => {
    clearPersistenceMetrics();
    await deleteAllSnapshots();
  });

  it("returns green when idle", async () => {
    const health = await getPersistenceHealth();
    expect(health.status).toBe("green");
  });

  it("detects storage availability", async () => {
    const health = await getPersistenceHealth();
    expect(health.storage.available).toBe(true);
  });

  it("detects failure rate", async () => {
    incrementPersistenceMetric("persistenceFailures", 50);
    incrementPersistenceMetric("persistenceWrites", 100);
    const health = await getPersistenceHealth();
    expect(health.writes.failureRate).toBe(0.5);
  });

  it("detects corruption", async () => {
    incrementPersistenceMetric("persistenceCorruptionDetected", 5);
    const health = await getPersistenceHealth();
    expect(health.recovery.corruptionDetected).toBe(5);
  });
});

describe("persistenceRecovery", () => {
  beforeEach(async () => {
    clearAllCooldowns();
    clearDedupHistory();
    clearResolvedSet();
    resetOverflowState();
    clearHydrationMetrics();
    clearPersistenceMetrics();
    await deleteAllSnapshots();
  });

  it("returns recovered:true when no snapshot exists", async () => {
    const result = await recoverRuntimeState();
    expect(result.recovered).toBe(true);
    expect(result.cooldownsRestored).toBe(0);
  });

  it("restores cooldowns from snapshot", async () => {
    const snapshot = createSnapshot(
      [{ fingerprint: "fp-recovered", hydratedAt: 1000, ttl: Date.now() + 100000 }],
      [],
      [],
      { startTime: 0, candidateCount: 0, discardedCount: 0 },
      {
        hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
        hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
        hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0, hydrationLockContention: 0,
        hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
      },
    );
    await saveSnapshot(snapshot);
    const result = await recoverRuntimeState();
    expect(result.recovered).toBe(true);
    expect(result.cooldownsRestored).toBe(1);
    const cooldowns = getAllCooldowns();
    expect(cooldowns).toHaveLength(1);
    expect(cooldowns[0].fingerprint).toBe("fp-recovered");
  });

  it("restores resolved fingerprints", async () => {
    const snapshot = createSnapshot(
      [],
      ["resolved-a", "resolved-b"],
      [],
      { startTime: 0, candidateCount: 0, discardedCount: 0 },
      {
        hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
        hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
        hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0, hydrationLockContention: 0,
        hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
      },
    );
    await saveSnapshot(snapshot);
    const result = await recoverRuntimeState();
    expect(result.resolvedRestored).toBe(2);
    const resolved = getAllResolved();
    expect(resolved).toContain("resolved-a");
    expect(resolved).toContain("resolved-b");
  });

  it("restores dedup history", async () => {
    const snapshot = createSnapshot(
      [],
      [],
      [{ fingerprint: "dedup-old", lastSeen: 100 }],
      { startTime: 0, candidateCount: 0, discardedCount: 0 },
      {
        hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
        hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
        hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0, hydrationLockContention: 0,
        hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
      },
    );
    await saveSnapshot(snapshot);
    const result = await recoverRuntimeState();
    expect(result.dedupRestored).toBe(1);
    const history = getAllDedupHistory();
    expect(history).toHaveLength(1);
  });

  it("restores overflow window", async () => {
    const snapshot = createSnapshot(
      [], [], [],
      { startTime: 5000, candidateCount: 42, discardedCount: 7 },
      {
        hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
        hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
        hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
        hydrationQueueOverflow: 0, hydrationLockContention: 0,
        hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
      },
    );
    await saveSnapshot(snapshot);
    const result = await recoverRuntimeState();
    expect(result.overflowRestored).toBe(true);
    const overflow = getOverflowWindow();
    expect(overflow.candidateCount).toBe(42);
    expect(overflow.discardedCount).toBe(7);
  });

  it("restores metrics counters", async () => {
    const snapshot = createSnapshot(
      [], [], [],
      { startTime: 0, candidateCount: 0, discardedCount: 0 },
      {
        hydrationScheduled: 100,
        hydrationStarted: 80,
        hydrationCompleted: 75,
        hydrationSkippedCooldown: 10,
        hydrationSkippedDuplicate: 5,
        hydrationSkippedReplay: 0,
        hydrationSkippedOverflow: 2,
        hydrationQueueOverflow: 1,
        hydrationLockContention: 3,
        hydrationBatchSize: 20,
        hydrationActiveWorkers: 0,
        hydrationCooldownHits: 10,
      },
    );
    await saveSnapshot(snapshot);
    const result = await recoverRuntimeState();
    expect(result.metricsRestored).toBeGreaterThan(0);
    const counters = getAllCounters();
    expect(counters.hydrationScheduled).toBe(100);
    expect(counters.hydrationStarted).toBe(80);
    expect(counters.hydrationCompleted).toBe(75);
  });

  it("discards corrupted snapshot", async () => {
    const snapshot = createSnapshot([], [], [], { startTime: 0, candidateCount: 0, discardedCount: 0 }, {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    await saveSnapshot({ ...snapshot, checksum: "cs_tampered" });
    const result = await recoverRuntimeState();
    expect(result.recovered).toBe(false);
    expect(result.corruptionDetected).toBe(true);
  });
});

describe("Chaos: Crash/Restart Scenarios", () => {
  beforeEach(async () => {
    clearAllCooldowns();
    clearDedupHistory();
    clearResolvedSet();
    resetOverflowState();
    clearHydrationMetrics();
    clearPersistenceMetrics();
    resetPersistenceScheduler();
    await deleteAllSnapshots();
  });

  it("cooldown persists across restart (save + restore)", async () => {
    bulkRestoreCooldowns([{ fingerprint: "fp-1", hydratedAt: 1000, ttl: Date.now() + 100000 }]);

    const cooldowns = getAllCooldowns();
    const snapshot = createSnapshot(cooldowns, [], [], getOverflowWindow(), {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    await saveSnapshot(snapshot);

    // Simulate restart
    clearAllCooldowns();
    expect(getAllCooldowns()).toHaveLength(0);

    // Recover
    const result = await recoverRuntimeState();
    expect(result.cooldownsRestored).toBe(1);
    expect(result.recovered).toBe(true);

    const restored = getAllCooldowns();
    expect(restored).toHaveLength(1);
    expect(restored[0].fingerprint).toBe("fp-1");
  });

  it("dedup history persists across restart", async () => {
    bulkRestoreDedupHistory([{ fingerprint: "dedup-fp", lastSeen: Date.now() }]);
    const history = getAllDedupHistory();
    const snapshot = createSnapshot([], [], history, getOverflowWindow(), {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    await saveSnapshot(snapshot);

    clearDedupHistory();
    expect(getAllDedupHistory()).toHaveLength(0);

    const result = await recoverRuntimeState();
    expect(result.dedupRestored).toBe(1);

    const restored = getAllDedupHistory();
    expect(restored).toHaveLength(1);
    expect(restored[0].fingerprint).toBe("dedup-fp");
  });

  it("resolved fingerprints persist across restart", async () => {
    bulkRestoreResolved(["resolved-fp-1", "resolved-fp-2"]);
    const resolved = getAllResolved();
    const snapshot = createSnapshot([], resolved, [], getOverflowWindow(), {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    await saveSnapshot(snapshot);

    clearResolvedSet();
    expect(getAllResolved()).toHaveLength(0);

    const result = await recoverRuntimeState();
    expect(result.resolvedRestored).toBe(2);

    const restored = getAllResolved();
    expect(restored).toContain("resolved-fp-1");
    expect(restored).toContain("resolved-fp-2");
  });

  it("replay guard persistence prevents rehydration across restart", async () => {
    bulkRestoreResolved(["fp-never-hydrate-again"]);
    const resolved = getAllResolved();

    const snapshot = createSnapshot([], resolved, [], getOverflowWindow(), {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    await saveSnapshot(snapshot);
    clearResolvedSet();

    const result = await recoverRuntimeState();
    expect(result.resolvedRestored).toBe(1);

    const { shouldHydrateCandidate } = await import("../../../runtime/hydrationReplayGuard");
    const decision = shouldHydrateCandidate({ fingerprint: "fp-never-hydrate-again" });
    expect(decision.hydrate).toBe(false);
    expect(decision.reason).toBe("already_resolved");
  });

  it("overflow state persists across restart", async () => {
    restoreOverflowWindow({ startTime: 100, candidateCount: 30, discardedCount: 5 });
    const overflow = getOverflowWindow();
    const snapshot = createSnapshot([], [], [], overflow, {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    await saveSnapshot(snapshot);
    resetOverflowState();
    expect(getOverflowWindow().candidateCount).toBe(0);

    const result = await recoverRuntimeState();
    expect(result.overflowRestored).toBe(true);

    const restored = getOverflowWindow();
    expect(restored.candidateCount).toBe(30);
    expect(restored.discardedCount).toBe(5);
  });

  it("metrics persist across restart", async () => {
    bulkRestoreCounters({
      hydrationScheduled: 42,
      hydrationStarted: 30,
      hydrationCompleted: 28,
    });
    const counters = getAllCounters();
    const snapshot = createSnapshot([], [], [], getOverflowWindow(), {
      hydrationScheduled: counters.hydrationScheduled ?? 0,
      hydrationStarted: counters.hydrationStarted ?? 0,
      hydrationCompleted: counters.hydrationCompleted ?? 0,
      hydrationSkippedCooldown: 0,
      hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0,
      hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0,
      hydrationLockContention: 0,
      hydrationBatchSize: 0,
      hydrationActiveWorkers: 0,
      hydrationCooldownHits: 0,
    });
    await saveSnapshot(snapshot);
    clearHydrationMetrics();

    const result = await recoverRuntimeState();
    expect(result.metricsRestored).toBeGreaterThan(0);

    const restored = getAllCounters();
    expect(restored.hydrationScheduled).toBe(42);
    expect(restored.hydrationStarted).toBe(30);
  });

  it("bootRecovery performs full recovery sequence", async () => {
    bulkRestoreCooldowns([{ fingerprint: "fp-boot", hydratedAt: 100, ttl: Date.now() + 50000 }]);
    const cooldowns = getAllCooldowns();
    const snapshot = createSnapshot(cooldowns, ["resolved-boot"], [], getOverflowWindow(), {
      hydrationScheduled: 7, hydrationStarted: 5, hydrationCompleted: 4,
      hydrationSkippedCooldown: 1, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 1, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    await saveSnapshot(snapshot);
    clearAllCooldowns();
    clearResolvedSet();
    clearHydrationMetrics();

    const result = await bootRecovery();
    expect(result.recovered).toBe(true);
    expect(result.cooldownsRestored).toBe(1);
    expect(result.resolvedRestored).toBe(1);
    expect(result.metricsRestored).toBeGreaterThan(0);
  });

  it("scheduleSnapshot and forceSnapshot work end-to-end", async () => {
    bulkRestoreCooldowns([{ fingerprint: "fp-schedule", hydratedAt: 1, ttl: Date.now() + 60000 }]);
    markStateChanged();

    scheduleSnapshot();
    expect(getPersistenceSchedulerState().hasPendingTimer).toBe(true);

    await forceSnapshot();
    expect(getPersistenceSchedulerState().pendingWrites).toBe(0);

    const loaded = await loadLatestSnapshot();
    expect(loaded).not.toBeNull();
    const parsed = JSON.parse(loaded!.data);
    expect(parsed.cooldowns[0].fingerprint).toBe("fp-schedule");
  });

  it("cancelScheduledSnapshot stops pending write", () => {
    scheduleSnapshot();
    expect(getPersistenceSchedulerState().hasPendingTimer).toBe(true);
    cancelScheduledSnapshot();
    expect(getPersistenceSchedulerState().hasPendingTimer).toBe(false);
  });

  it("recovery does not block when IndexedDB is unavailable", async () => {
    closeDB();
    const result = await recoverRuntimeState();
    expect(result).toBeDefined();
  });

  it("persistence scheduler does not write unchanged state", async () => {
    markStateChanged();
    await forceSnapshot();
    const firstCount = await countSnapshots();

    // No changes — should skip
    await forceSnapshot();
    const secondCount = await countSnapshots();
    expect(secondCount).toBe(firstCount);
  });

  it("bulk recovery of 5000 fingerprints works", async () => {
    const fps = Array.from({ length: 5000 }, (_, i) => `fp-mass-${i}`);
    const cooldowns = fps.map((fp, i) => ({
      fingerprint: fp,
      hydratedAt: i,
      ttl: Date.now() + 100000,
    }));
    const snapshot = createSnapshot(cooldowns, fps.slice(0, 3000), fps.map(fp => ({ fingerprint: fp, lastSeen: Date.now() })), getOverflowWindow(), {
      hydrationScheduled: 5000, hydrationStarted: 4000, hydrationCompleted: 3500,
      hydrationSkippedCooldown: 500, hydrationSkippedDuplicate: 300,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 200,
      hydrationQueueOverflow: 100, hydrationLockContention: 50,
      hydrationBatchSize: 25, hydrationActiveWorkers: 0, hydrationCooldownHits: 500,
    });
    await saveSnapshot(snapshot);
    clearAllCooldowns();
    clearResolvedSet();
    clearDedupHistory();
    clearHydrationMetrics();

    const result = await recoverRuntimeState();
    expect(result.recovered).toBe(true);
    expect(result.cooldownsRestored).toBe(5000);
    expect(result.resolvedRestored).toBe(3000);
    expect(result.dedupRestored).toBe(5000);
    expect(result.metricsRestored).toBeGreaterThan(0);
  });
});

describe("Persistence Integration with Runtime", () => {
  beforeEach(async () => {
    clearAllCooldowns();
    clearDedupHistory();
    clearResolvedSet();
    resetOverflowState();
    clearHydrationMetrics();
    clearPersistenceMetrics();
    await deleteAllSnapshots();
  });

  it("runtime continues without persistence", async () => {
    closeDB();
    const { bulkRestoreCooldowns: restore } = await import("../../../runtime/hydrationCooldown");
    restore([{ fingerprint: "fp-no-db", hydratedAt: 1, ttl: Date.now() + 50000 }]);
    const cooldowns = getAllCooldowns();
    expect(cooldowns).toHaveLength(1);
    expect(cooldowns[0].fingerprint).toBe("fp-no-db");
  });

  it("persistence failure never breaks runtime state", async () => {
    bulkRestoreCooldowns([{ fingerprint: "fp-resilient", hydratedAt: 1, ttl: Date.now() + 50000 }]);

    // Force a failure by passing invalid data
    try {
      await saveSnapshot(null as unknown as Parameters<typeof saveSnapshot>[0]);
    } catch {
      // expected
    }

    const cooldowns = getAllCooldowns();
    expect(cooldowns).toHaveLength(1);
    expect(cooldowns[0].fingerprint).toBe("fp-resilient");
  });

  it("corruption never breaks hydration runtime", async () => {
    bulkRestoreCooldowns([{ fingerprint: "fp-corruption", hydratedAt: 1, ttl: Date.now() + 50000 }]);
    const cooldowns = getAllCooldowns();

    const snapshot = createSnapshot(cooldowns, [], [], getOverflowWindow(), {
      hydrationScheduled: 0, hydrationStarted: 0, hydrationCompleted: 0,
      hydrationSkippedCooldown: 0, hydrationSkippedDuplicate: 0,
      hydrationSkippedReplay: 0, hydrationSkippedOverflow: 0,
      hydrationQueueOverflow: 0, hydrationLockContention: 0,
      hydrationBatchSize: 0, hydrationActiveWorkers: 0, hydrationCooldownHits: 0,
    });
    await saveSnapshot({ ...snapshot, checksum: "cs_corrupted" });
    clearAllCooldowns();

    const result = await recoverRuntimeState();
    expect(result.corruptionDetected).toBe(true);

    bulkRestoreCooldowns([{ fingerprint: "fp-still-works", hydratedAt: 1, ttl: Date.now() + 50000 }]);
    const after = getAllCooldowns();
    expect(after).toHaveLength(1);
    expect(after[0].fingerprint).toBe("fp-still-works");
  });

  it("parser stays synchronous — zero await in critical path", async () => {
    const { parseList } = await import("@/lib/parseSimpleList");
    const { items } = parseList("tomate\nleite\narroz");
    expect(items).toHaveLength(3);
    expect(items[0].name).toBe("tomate");
  });
});
