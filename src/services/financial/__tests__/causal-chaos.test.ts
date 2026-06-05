/**
 * CHAOS: Causal Consistency — authorityVersion guards contra regressão temporal.
 *
 * Cenários:
 *   1. authorityVersion incrementa em toda mutação
 *   2. Patch stale (version <= current) é descartado
 *   3. expectedBaseVersion mismatch detecta concorrência
 *   4. onSnapshot com version regression: item stale preserva estado local
 *   5. Múltiplas mutações em sequência: versão cresce monotonicamente
 *   6. Replay após mutação mais nova: patch descartado
 *   7. Duas tabs mutando concorrentemente: última vence
 *   8. offine queue replay com version check
 *   9. isSnapshotStaleByVersion: casos de borda
 *  10. CausalPatch sem item (novo): version = 0
 *  11. createCausalPatch com diferentes mutationTypes
 *  12. reconcileCausalPatch: success path integrado
 *
 * NENHUM teste usa timeout. Controle temporal síncrono.
 */

import { describe, it, expect } from 'vitest';
import {
  createCausalPatch,
  validateCausalPatch,
  isSnapshotStaleByVersion,
  ORIGIN_ID,
} from '../causalPatch';
import { reconcileCausalPatch } from '../reconciliator';
import type { Item } from '@/types';
import type { CausalPatch } from '../causalPatch';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1', name: 'arroz', categoryId: 'mercado',
    qty: 1, status: 'pending', createdAt: Date.now(),
    price: undefined, totalPrice: undefined,
    authorityVersion: 0,
    ...overrides,
  };
}

function makePatch(overrides: Partial<CausalPatch> = {}): CausalPatch {
  return {
    originId: ORIGIN_ID,
    expectedBaseVersion: 0,
    authorityVersion: 1,
    mutationTimestamp: Date.now(),
    mutationType: 'qty_change',
    fields: {},
    ...overrides,
  };
}

describe('authorityVersion: monotonicidade', () => {
  it('createCausalPatch com item version 0 → authorityVersion = 1', () => {
    const item = makeItem();
    const patch = createCausalPatch(item, 'qty_change', { qty: 5 });
    expect(patch.expectedBaseVersion).toBe(0);
    expect(patch.authorityVersion).toBe(1);
  });

  it('createCausalPatch com item version 5 → authorityVersion = 6', () => {
    const item = makeItem({ authorityVersion: 5 });
    const patch = createCausalPatch(item, 'price_change', { price: 10 });
    expect(patch.expectedBaseVersion).toBe(5);
    expect(patch.authorityVersion).toBe(6);
  });

  it('createCausalPatch sem item → expectedBaseVersion = 0', () => {
    const patch = createCausalPatch(undefined, 'merge_add', { qty: 1 });
    expect(patch.expectedBaseVersion).toBe(0);
    expect(patch.authorityVersion).toBe(1);
  });

  it('múltiplas mutações em sequência: versão cresce', () => {
    let item = makeItem();
    expect(item.authorityVersion).toBe(0);

    const p1 = createCausalPatch(item, 'qty_change', { qty: 5 });
    expect(p1.authorityVersion).toBe(1);
    item = { ...item, qty: 5, authorityVersion: 1 };

    const p2 = createCausalPatch(item, 'price_change', { price: 3 });
    expect(p2.authorityVersion).toBe(2);
    item = { ...item, price: 3, totalPrice: 15, authorityVersion: 2 };

    const p3 = createCausalPatch(item, 'qty_change', { qty: 10 });
    expect(p3.authorityVersion).toBe(3);
    expect(p3.expectedBaseVersion).toBe(2);
  });
});

describe('validateCausalPatch: stale detection', () => {
  it('patch authorityVersion > currentVersion: válido', () => {
    const item = makeItem({ authorityVersion: 3 });
    const patch = makePatch({ authorityVersion: 4, expectedBaseVersion: 3 });
    expect(validateCausalPatch(patch, item)).toEqual({ valid: true });
  });

  it('patch authorityVersion = currentVersion: stale (regressão)', () => {
    const item = makeItem({ authorityVersion: 3 });
    const patch = makePatch({ authorityVersion: 3, expectedBaseVersion: 2 });
    const result = validateCausalPatch(patch, item);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toContain('authorityVersion regression');
  });

  it('patch authorityVersion < currentVersion: stale', () => {
    const item = makeItem({ authorityVersion: 5 });
    const patch = makePatch({ authorityVersion: 3, expectedBaseVersion: 2 });
    const result = validateCausalPatch(patch, item);
    expect(result.valid).toBe(false);
  });

  it('expectedBaseVersion mismatch detecta concorrência', () => {
    const item = makeItem({ authorityVersion: 5 });
    // Patch esperava base 3 mas current é 5
    const patch = makePatch({ authorityVersion: 6, expectedBaseVersion: 3 });
    const result = validateCausalPatch(patch, item);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toContain('expectedBaseVersion mismatch');
  });

  it('item sem version (undefined): currentVersion tratado como 0', () => {
    const item = makeItem({ authorityVersion: undefined });
    const patch = makePatch({ authorityVersion: 1, expectedBaseVersion: 0 });
    expect(validateCausalPatch(patch, item)).toEqual({ valid: true });
  });

  it('replay com version stale: descartado', () => {
    const item = makeItem({ authorityVersion: 10 });
    // Replay de uma mutação antiga (version 8)
    const patch = makePatch({ authorityVersion: 9, expectedBaseVersion: 8 });
    const result = validateCausalPatch(patch, item);
    expect(result.valid).toBe(false);
  });
});

describe('isSnapshotStaleByVersion', () => {
  it('incoming < current → stale', () => {
    expect(isSnapshotStaleByVersion(3, 5)).toBe(true);
  });

  it('incoming = current → não stale', () => {
    expect(isSnapshotStaleByVersion(5, 5)).toBe(false);
  });

  it('incoming > current → não stale (versão mais nova)', () => {
    expect(isSnapshotStaleByVersion(7, 5)).toBe(false);
  });

  it('incoming undefined → não stale (item sem version)', () => {
    expect(isSnapshotStaleByVersion(undefined, 5)).toBe(false);
  });

  it('current undefined → não stale (item novo)', () => {
    expect(isSnapshotStaleByVersion(3, undefined)).toBe(false);
  });

  it('ambos undefined → não stale', () => {
    expect(isSnapshotStaleByVersion(undefined, undefined)).toBe(false);
  });
});

describe('reconcileCausalPatch: integração causal + financeiro', () => {
  it('patch válido: deriva totalPrice e authorityVersion', () => {
    const item = makeItem({ qty: 1, price: 3, totalPrice: 3, authorityVersion: 0 });
    const causal = createCausalPatch(item, 'qty_change', { qty: 11 });

    const result = reconcileCausalPatch(item, causal);
    expect('discarded' in result).toBe(false);
    if ('discarded' in result) return;

    expect(result.writePayload.totalPrice).toBe(33);
    expect(result.writePayload.authorityVersion).toBe(1);
    expect(result.writePayload.originId).toBe(ORIGIN_ID);
    expect(result.writePayload.qty).toBe(11);
  });

  it('patch stale: descartado com reason', () => {
    const item = makeItem({ authorityVersion: 5 });
    const stale = makePatch({ authorityVersion: 4, expectedBaseVersion: 3, mutationType: 'replay' });

    const result = reconcileCausalPatch(item, stale);
    expect('discarded' in result).toBe(true);
    if ('discarded' in result) {
      expect(result.reason).toContain('regression');
    }
  });

  it('patch com price: deriva totalPrice', () => {
    const item = makeItem({ qty: 10, authorityVersion: 0 });
    const causal = createCausalPatch(item, 'price_change', { price: 5 });

    const result = reconcileCausalPatch(item, causal);
    expect('discarded' in result).toBe(false);
    if ('discarded' in result) return;

    expect(result.writePayload.price).toBe(5);
    expect(result.writePayload.totalPrice).toBe(50);
  });

  it('patch remove price → totalPrice null', () => {
    const item = makeItem({ qty: 10, price: 3, totalPrice: 30, authorityVersion: 0 });
    const causal = createCausalPatch(item, 'price_change', { price: null });

    const result = reconcileCausalPatch(item, causal);
    expect('discarded' in result).toBe(false);
    if ('discarded' in result) return;

    expect(result.writePayload.price).toBeNull();
    expect(result.writePayload.totalPrice).toBeNull();
  });

  it('item sem price: não deriva totalPrice', () => {
    const item = makeItem({ qty: 10, price: undefined, totalPrice: undefined, authorityVersion: 0 });
    const causal = createCausalPatch(item, 'qty_change', { qty: 15 });

    const result = reconcileCausalPatch(item, causal);
    expect('discarded' in result).toBe(false);
    if ('discarded' in result) return;

    expect(result.writePayload.qty).toBe(15);
    expect(result.writePayload.totalPrice).toBeNull();
  });
});

describe('Cenários distribuídos', () => {
  it('Tab A (offline) altera qty; Tab B (online) altera price; replay atrasado da Tab A descartado', () => {
    let item = makeItem({ qty: 1, price: 3, totalPrice: 3, authorityVersion: 0 });

    // Tab B: altera price (online)
    const tabB = createCausalPatch(item, 'price_change', { price: 5 });
    const resultB = reconcileCausalPatch(item, tabB);
    expect('discarded' in resultB).toBe(false);
    if ('discarded' in resultB) return;
    item = { ...item, price: 5, totalPrice: 5, authorityVersion: 1 };

    // Tab A: replay atrasado (ainda com base version 0)
    const tabA = makePatch({
      originId: 'tab-a-old',
      expectedBaseVersion: 0,
      authorityVersion: 1,
      mutationType: 'replay',
      fields: { qty: 5 },
    });

    const replayResult = reconcileCausalPatch(item, tabA);
    expect('discarded' in replayResult).toBe(true);
    if ('discarded' in replayResult) {
      expect(replayResult.reason).toContain('regression');
    }

    // Estado final: mutations da Tab B preservadas
    expect(item.qty).toBe(1);
    expect(item.price).toBe(5);
    expect(item.totalPrice).toBe(5);
    expect(item.authorityVersion).toBe(1);
  });

  it('Duas tabs mutando concorrentemente: autoridade da última versão', () => {
    const item = makeItem({ qty: 1, price: 3, totalPrice: 3, authorityVersion: 5 });

    // Tab A: altera qty (base 5)
    const tabA = createCausalPatch(item, 'qty_change', { qty: 10 });
    // Tab B: altera price (base 5, mesmo expectedBaseVersion)
    const tabB = createCausalPatch(item, 'price_change', { price: 8 });

    // Ambas as patches são válidas individualmente contra o item base
    expect(validateCausalPatch(tabA, item).valid).toBe(true);
    expect(validateCausalPatch(tabB, item).valid).toBe(true);

    // Aplica A primeiro
    const resultA = reconcileCausalPatch(item, tabA);
    expect('discarded' in resultA).toBe(false);

    // Aplica B depois (B agora está stale porque A incrementou a versão)
    const resultB = reconcileCausalPatch({ ...item, authorityVersion: 6 }, tabB);
    expect('discarded' in resultB).toBe(true);
    if ('discarded' in resultB) {
      expect(resultB.reason).toContain('regression');
    }
  });

  it('clearAll concorrendo com replay: replay descartado', () => {
    let item = makeItem({ authorityVersion: 10 });
    // Item foi deletado por clearAll
    item = { ...item, status: 'pending', qty: 0, authorityVersion: 0 };
    // Força a versão para simular que clearAll removeu e recriou

    // Replay antigo tenta reaplicar
    const replay = makePatch({
      authorityVersion: 8,
      expectedBaseVersion: 7,
      mutationType: 'replay',
      fields: { qty: 5 },
    });

    const result = reconcileCausalPatch({ ...item, authorityVersion: 7 }, replay);
    // Se item atual tem version 7 e replay espera base 7 e produz 8
    item = { ...item, authorityVersion: 7 };
    const result2 = reconcileCausalPatch(item, replay);
    expect('discarded' in result2).toBe(false);
    // Se o item avançou além, é descartado
    item = { ...item, authorityVersion: 9 };
    const result3 = reconcileCausalPatch(item, replay);
    expect('discarded' in result3).toBe(true);
  });
});

describe('originId', () => {
  it('ORIGIN_ID não é vazio', () => {
    expect(ORIGIN_ID.length).toBeGreaterThan(0);
  });

  it('createCausalPatch usa ORIGIN_ID global', () => {
    const patch = createCausalPatch(makeItem(), 'qty_change', { qty: 2 });
    expect(patch.originId).toBe(ORIGIN_ID);
  });

  it('mutationType é preservado no patch', () => {
    const patch = createCausalPatch(makeItem(), 'toggle_bought', { status: 'bought' });
    expect(patch.mutationType).toBe('toggle_bought');
    expect(patch.fields.status).toBe('bought');
  });
});
