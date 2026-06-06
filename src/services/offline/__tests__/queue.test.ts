import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getNextRetryDelay } from '../queue';
import { computeIntegrityHash } from '../integrity';

describe('computeIntegrityHash', () => {
  it('produz hash deterministico independente da ordem das chaves', async () => {
    const a = { name: 'Arroz', qty: 5, price: 10.5 };
    const b = { price: 10.5, qty: 5, name: 'Arroz' };
    const h1 = await computeIntegrityHash(a, 'id-1', '/path', 1);
    const h2 = await computeIntegrityHash(b, 'id-1', '/path', 1);
    expect(h1).toBe(h2);
  });

  it('hash diferente para dados diferentes', async () => {
    const a = await computeIntegrityHash({ name: 'Arroz' }, 'id-1', '/path', 1);
    const b = await computeIntegrityHash({ name: 'Feijao' }, 'id-1', '/path', 1);
    expect(a).not.toBe(b);
  });

  it('hash diferente para operationId diferente', async () => {
    const a = await computeIntegrityHash({ name: 'Arroz' }, 'id-1', '/path', 1);
    const b = await computeIntegrityHash({ name: 'Arroz' }, 'id-2', '/path', 1);
    expect(a).not.toBe(b);
  });

  it('hash diferente para authorityVersion diferente', async () => {
    const a = await computeIntegrityHash({ name: 'Arroz' }, 'id-1', '/path', 1);
    const b = await computeIntegrityHash({ name: 'Arroz' }, 'id-1', '/path', 2);
    expect(a).not.toBe(b);
  });

  it('hash deterministico para objetos aninhados com chaves em ordem diferente', async () => {
    const nestedA = { outer: { z: 1, a: 2, inner: { qty: 5, name: 'Leite' } }, id: 'x' };
    const nestedB = { id: 'x', outer: { inner: { name: 'Leite', qty: 5 }, a: 2, z: 1 } };
    const h1 = await computeIntegrityHash(nestedA, 'id-1', '/path', 1);
    const h2 = await computeIntegrityHash(nestedB, 'id-1', '/path', 1);
    expect(h1).toBe(h2);
  });

  it('hash deterministico para arrays', async () => {
    const arrA = await computeIntegrityHash([1, 2, { b: 2, a: 1 }], 'id-1', '/path', 0);
    const arrB = await computeIntegrityHash([1, 2, { a: 1, b: 2 }], 'id-1', '/path', 0);
    expect(arrA).toBe(arrB);
  });
});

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
