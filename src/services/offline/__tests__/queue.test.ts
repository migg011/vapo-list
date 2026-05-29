import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getNextRetryDelay } from '../queue';

describe('queue', () => {
  describe('getNextRetryDelay', () => {
    it('aumenta exponencialmente com jitter', () => {
      const attempts = [0, 1, 2, 3];
      const delays = attempts.map(getNextRetryDelay);
      for (let i = 1; i < delays.length; i++) {
        expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1] * 0.5);
      }
    });

    it('nao ultrapassa max 60000ms', () => {
      for (let i = 0; i < 10; i++) {
        const delay = getNextRetryDelay(10);
        expect(delay).toBeLessThanOrEqual(60000);
      }
    });

    it('retorna valor positivo', () => {
      const delay = getNextRetryDelay(1);
      expect(delay).toBeGreaterThan(0);
    });
  });
});
