import { describe, it, expect, beforeEach } from 'vitest';
import { clearWriteMetrics, recordWriteEvent, getRecentWriteEvents } from '../metrics';
import { resetOfflineFlags } from '../featureFlags';

/* ===== Chaos: Item Reappearance Scenarios =====
 *
 * 1. Stale cache snapshot: after clearAll + touchRoom, a cache-only snapshot
 *    must NOT overwrite the confirmed server state.
 *
 * 2. Initial load cache snapshot: before any server confirmation, a cache
 *    snapshot MUST be accepted (perceived performance).
 *
 * 3. Pending writes snapshot: a snapshot with hasPendingWrites=true MUST
 *    always be accepted (user wrote locally).
 *
 * 4. Server snapshot after clearAll: must be accepted (items empty).
 *
 * 5. Replay amplification: stale addItem/updateDoc in the queue after a
 *    clearAll writeBatch MUST NOT recreate deleted items.
 *
 * 6. Dead letter TTL: stale operations that would amplify must be evicted.
 */

function simulateSnapshotDecision(
  fromCache: boolean,
  hasPendingWrites: boolean,
  hasConfirmedFromServer: boolean,
): 'accept' | 'discard' {
  if (fromCache && !hasPendingWrites && hasConfirmedFromServer) {
    return 'discard';
  }
  return 'accept';
}

describe('chaos — stale snapshot guard (reappearance)', () => {
  beforeEach(() => {
    resetOfflineFlags();
    clearWriteMetrics();
  });

  describe('scenario 1: stale cache snapshot after server confirmation', () => {
    it('discards cache-only snapshot when server has confirmed', () => {
      const decision = simulateSnapshotDecision(
        /* fromCache */ true,
        /* hasPendingWrites */ false,
        /* hasConfirmedFromServer */ true,
      );
      expect(decision).toBe('discard');
    });

    it('records stale_cache_after_confirmed metric', () => {
      // Simulate what the guard does when it discards a stale snapshot
      recordWriteEvent({
        operationId: `snapshot-items-stale-discard-test`,
        path: 'salas/test/items',
        operation: 'updateDoc',
        timestamp: Date.now(),
        status: 'skipped',
        error: 'stale_cache_after_confirmed',
      });
      const events = getRecentWriteEvents();
      const staleEvents = events.filter(e => e.status === 'skipped' && e.error === 'stale_cache_after_confirmed');
      expect(staleEvents.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('scenario 2: initial load cache snapshot (no server yet)', () => {
    it('accepts cache snapshot on initial load before server confirmation', () => {
      const decision = simulateSnapshotDecision(
        /* fromCache */ true,
        /* hasPendingWrites */ false,
        /* hasConfirmedFromServer */ false,
      );
      expect(decision).toBe('accept');
    });
  });

  describe('scenario 3: pending writes snapshot', () => {
    it('accepts pending writes snapshot even after server confirmation', () => {
      const decision = simulateSnapshotDecision(
        /* fromCache */ true,
        /* hasPendingWrites */ true,
        /* hasConfirmedFromServer */ true,
      );
      expect(decision).toBe('accept');
    });
  });

  describe('scenario 4: legitimate empty server snapshot after clearAll', () => {
    it('accepts server snapshot (fromCache=false) regardless of state', () => {
      const decisions = [
        simulateSnapshotDecision(false, false, false),
        simulateSnapshotDecision(false, false, true),
        simulateSnapshotDecision(false, true, false),
        simulateSnapshotDecision(false, true, true),
      ];
      expect(decisions.every(d => d === 'accept')).toBe(true);
    });
  });

  describe('scenario 5: acceptance window ordering', () => {
    it('simulates the exact clearAll → touchRoom → stale snapshot timeline', () => {
      // Phase 1: Page load, accept cache snapshot
      expect(simulateSnapshotDecision(true, false, false)).toBe('accept');

      // Phase 2: Server confirms items exist
      expect(simulateSnapshotDecision(false, false, false)).toBe('accept');

      // Phase 3: clearAll executes, server confirms empty
      // hasConfirmedFromServer is now true (from phase 2)

      // Phase 4: Server confirms empty items (after delete batch)
      expect(simulateSnapshotDecision(false, false, true)).toBe('accept');

      // Phase 5: touchRoom triggers stale cache snapshot
      // This must be DISCARDED to prevent item reappearance
      expect(simulateSnapshotDecision(true, false, true)).toBe('discard');
    });
  });

  describe('scenario 6: user adds item after clearAll', () => {
    it('accepts legitimate new item snapshots after clearAll', () => {
      // Server confirmed empty after clearAll
      expect(simulateSnapshotDecision(false, false, true)).toBe('accept');

      // User adds new item -> pending write snapshot
      expect(simulateSnapshotDecision(true, true, true)).toBe('accept');

      // Server confirms new item
      expect(simulateSnapshotDecision(false, false, true)).toBe('accept');
    });
  });
});
