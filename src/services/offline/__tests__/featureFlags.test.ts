import { describe, it, expect, beforeEach } from 'vitest';
import {
  isOfflineFeatureEnabled,
  setOfflineFeatureFlag,
  getAllOfflineFlags,
  resetOfflineFlags,
} from '../featureFlags';

describe('featureFlags', () => {
  beforeEach(() => {
    resetOfflineFlags();
  });

  it('flags criticas default true', () => {
    expect(isOfflineFeatureEnabled('ENABLE_OFFLINE_QUEUE')).toBe(true);
    expect(isOfflineFeatureEnabled('ENABLE_REPLAY_SCHEDULER')).toBe(true);
    expect(isOfflineFeatureEnabled('ENABLE_WRITE_COALESCING')).toBe(true);
    expect(isOfflineFeatureEnabled('ENABLE_RECONCILIATION')).toBe(true);
    expect(isOfflineFeatureEnabled('ENABLE_CONNECTION_PROBE')).toBe(true);
  });

  it('ENABLE_WRITE_METRICS default true', () => {
    expect(isOfflineFeatureEnabled('ENABLE_WRITE_METRICS')).toBe(true);
  });

  it('set e get', () => {
    setOfflineFeatureFlag('ENABLE_OFFLINE_QUEUE', true);
    expect(isOfflineFeatureEnabled('ENABLE_OFFLINE_QUEUE')).toBe(true);
  });

  it('flag inexistente retorna false', () => {
    expect(isOfflineFeatureEnabled('NOT_EXISTS')).toBe(false);
  });

  it('getAllOfflineFlags retorna copia', () => {
    const flags = getAllOfflineFlags();
    expect(flags.ENABLE_OFFLINE_QUEUE).toBe(true);
    flags.ENABLE_OFFLINE_QUEUE = true;
    expect(isOfflineFeatureEnabled('ENABLE_OFFLINE_QUEUE')).toBe(true);
  });

  it('reset restaura defaults', () => {
    setOfflineFeatureFlag('ENABLE_OFFLINE_QUEUE', false);
    setOfflineFeatureFlag('ENABLE_WRITE_METRICS', false);
    resetOfflineFlags();
    expect(isOfflineFeatureEnabled('ENABLE_OFFLINE_QUEUE')).toBe(true);
    expect(isOfflineFeatureEnabled('ENABLE_WRITE_METRICS')).toBe(true);
  });
});
