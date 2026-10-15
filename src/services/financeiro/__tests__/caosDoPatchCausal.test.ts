/**
 * CHAOS: Causal Consistency — authorityVersion guards contra regressão temporal.
 *
 * Cenários:
 *   1. authorityVersion incrementa em toda mutação
 *   2. Patch stale (version <= current) é descartado
 *   3. versaoBaseEsperada mismatch detecta concorrência
 *   4. onSnapshot com version regression: item stale preserva estado local
 *   5. Múltiplas mutações em sequência: versão cresce monotonicamente
 *   6. Replay após mutação mais nova: patch descartado
 *   7. Duas tabs mutando concorrentemente: última vence
 *   8. offine queue replay com version check
 *   9. eSnapshotObsoletoPorVersao: casos de borda
 *  10. PatchCausal sem item (novo): version = 0
 *  11. criarPatchCausal com diferentes mutationTypes
 *  12. reconciliarPatchCausal: success path integrado
 *
 * NENHUM teste usa timeout. Controle temporal síncrono.
 */

import { describe, it, expect } from 'vitest';
import {
  criarPatchCausal,
  validarPatchCausal,
  eSnapshotObsoletoPorVersao,
  ID_DE_ORIGEM,
} from '../patchCausal';
import { reconciliarPatchCausal } from '../reconciliador';
import type { Item } from '@/types';
import type { PatchCausal } from '../patchCausal';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1', name: 'arroz', categoryId: 'mercado',
    qty: 1, status: 'pending', createdAt: Date.now(),
    price: undefined, totalPrice: undefined,
    authorityVersion: 0,
    ...overrides,
  };
}

function makePatch(overrides: Partial<PatchCausal> = {}): PatchCausal {
  return {
    originId: ID_DE_ORIGEM,
    versaoBaseEsperada: 0,
    authorityVersion: 1,
    carimboDeTempoDaMutacao: Date.now(),
    tipoDeMutacao: 'qty_change',
    fields: {},
    ...overrides,
  };
}

describe('authorityVersion: monotonicidade', () => {
  it('criarPatchCausal com item version 0 → authorityVersion = 1', () => {
    const item = makeItem();
    const patch = criarPatchCausal(item, 'qty_change', { qty: 5 });
    expect(patch.versaoBaseEsperada).toBe(0);
    expect(patch.authorityVersion).toBe(1);
  });

  it('criarPatchCausal com item version 5 → authorityVersion = 6', () => {
    const item = makeItem({ authorityVersion: 5 });
    const patch = criarPatchCausal(item, 'price_change', { price: 10 });
    expect(patch.versaoBaseEsperada).toBe(5);
    expect(patch.authorityVersion).toBe(6);
  });

  it('criarPatchCausal sem item → versaoBaseEsperada = 0', () => {
    const patch = criarPatchCausal(undefined, 'merge_add', { qty: 1 });
    expect(patch.versaoBaseEsperada).toBe(0);
    expect(patch.authorityVersion).toBe(1);
  });

  it('múltiplas mutações em sequência: versão cresce', () => {
    let item = makeItem();
    expect(item.authorityVersion).toBe(0);

    const p1 = criarPatchCausal(item, 'qty_change', { qty: 5 });
    expect(p1.authorityVersion).toBe(1);
    item = { ...item, qty: 5, authorityVersion: 1 };

    const p2 = criarPatchCausal(item, 'price_change', { price: 3 });
    expect(p2.authorityVersion).toBe(2);
    item = { ...item, price: 3, totalPrice: 15, authorityVersion: 2 };

    const p3 = criarPatchCausal(item, 'qty_change', { qty: 10 });
    expect(p3.authorityVersion).toBe(3);
    expect(p3.versaoBaseEsperada).toBe(2);
  });
});

describe('validarPatchCausal: stale detection', () => {
  it('patch authorityVersion > versaoAtual: válido', () => {
    const item = makeItem({ authorityVersion: 3 });
    const patch = makePatch({ authorityVersion: 4, versaoBaseEsperada: 3 });
    expect(validarPatchCausal(patch, item)).toEqual({ valid: true });
  });

  it('patch authorityVersion = versaoAtual: stale (regressão)', () => {
    const item = makeItem({ authorityVersion: 3 });
    const patch = makePatch({ authorityVersion: 3, versaoBaseEsperada: 2 });
    const result = validarPatchCausal(patch, item);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.motivo).toContain('authorityVersion regression');
  });

  it('patch authorityVersion < versaoAtual: stale', () => {
    const item = makeItem({ authorityVersion: 5 });
    const patch = makePatch({ authorityVersion: 3, versaoBaseEsperada: 2 });
    const result = validarPatchCausal(patch, item);
    expect(result.valid).toBe(false);
  });

  it('versaoBaseEsperada mismatch detecta concorrência', () => {
    const item = makeItem({ authorityVersion: 5 });
    // Patch esperava base 3 mas current é 5
    const patch = makePatch({ authorityVersion: 6, versaoBaseEsperada: 3 });
    const result = validarPatchCausal(patch, item);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.motivo).toContain('versaoBaseEsperada mismatch');
  });

  it('item sem version (undefined): versaoAtual tratado como 0', () => {
    const item = makeItem({ authorityVersion: undefined });
    const patch = makePatch({ authorityVersion: 1, versaoBaseEsperada: 0 });
    expect(validarPatchCausal(patch, item)).toEqual({ valid: true });
  });

  it('replay com version stale: descartado', () => {
    const item = makeItem({ authorityVersion: 10 });
    // Replay de uma mutação antiga (version 8)
    const patch = makePatch({ authorityVersion: 9, versaoBaseEsperada: 8 });
    const result = validarPatchCausal(patch, item);
    expect(result.valid).toBe(false);
  });
});

describe('eSnapshotObsoletoPorVersao', () => {
  it('incoming < current → stale', () => {
    expect(eSnapshotObsoletoPorVersao(3, 5)).toBe(true);
  });

  it('incoming = current → não stale', () => {
    expect(eSnapshotObsoletoPorVersao(5, 5)).toBe(false);
  });

  it('incoming > current → não stale (versão mais nova)', () => {
    expect(eSnapshotObsoletoPorVersao(7, 5)).toBe(false);
  });

  it('incoming undefined → não stale (item sem version)', () => {
    expect(eSnapshotObsoletoPorVersao(undefined, 5)).toBe(false);
  });

  it('current undefined → não stale (item novo)', () => {
    expect(eSnapshotObsoletoPorVersao(3, undefined)).toBe(false);
  });

  it('ambos undefined → não stale', () => {
    expect(eSnapshotObsoletoPorVersao(undefined, undefined)).toBe(false);
  });
});

describe('reconciliarPatchCausal: integração causal + financeiro', () => {
  it('patch válido: deriva totalPrice e authorityVersion', () => {
    const item = makeItem({ qty: 1, price: 3, totalPrice: 3, authorityVersion: 0 });
    const causal = criarPatchCausal(item, 'qty_change', { qty: 11 });

    const result = reconciliarPatchCausal(item, causal);
    expect('descartado' in result).toBe(false);
    if ('descartado' in result) return;

    expect(result.payloadDeEscrita.totalPrice).toBe(33);
    expect(result.payloadDeEscrita.authorityVersion).toBe(1);
    expect(result.payloadDeEscrita.originId).toBe(ID_DE_ORIGEM);
    expect(result.payloadDeEscrita.qty).toBe(11);
  });

  it('patch stale: descartado com motivo', () => {
    const item = makeItem({ authorityVersion: 5 });
    const stale = makePatch({ authorityVersion: 4, versaoBaseEsperada: 3, tipoDeMutacao: 'replay' });

    const result = reconciliarPatchCausal(item, stale);
    expect('descartado' in result).toBe(true);
    if ('descartado' in result) {
      expect(result.motivo).toContain('regression');
    }
  });

  it('patch com price: deriva totalPrice', () => {
    const item = makeItem({ qty: 10, authorityVersion: 0 });
    const causal = criarPatchCausal(item, 'price_change', { price: 5 });

    const result = reconciliarPatchCausal(item, causal);
    expect('descartado' in result).toBe(false);
    if ('descartado' in result) return;

    expect(result.payloadDeEscrita.price).toBe(5);
    expect(result.payloadDeEscrita.totalPrice).toBe(50);
  });

  it('patch remove price → totalPrice null', () => {
    const item = makeItem({ qty: 10, price: 3, totalPrice: 30, authorityVersion: 0 });
    const causal = criarPatchCausal(item, 'price_change', { price: null });

    const result = reconciliarPatchCausal(item, causal);
    expect('descartado' in result).toBe(false);
    if ('descartado' in result) return;

    expect(result.payloadDeEscrita.price).toBeNull();
    expect(result.payloadDeEscrita.totalPrice).toBeNull();
  });

  it('item sem price: não deriva totalPrice', () => {
    const item = makeItem({ qty: 10, price: undefined, totalPrice: undefined, authorityVersion: 0 });
    const causal = criarPatchCausal(item, 'qty_change', { qty: 15 });

    const result = reconciliarPatchCausal(item, causal);
    expect('descartado' in result).toBe(false);
    if ('descartado' in result) return;

    expect(result.payloadDeEscrita.qty).toBe(15);
    expect(result.payloadDeEscrita.totalPrice).toBeNull();
  });
});

describe('Cenários distribuídos', () => {
  it('Tab A (offline) altera qty; Tab B (online) altera price; replay atrasado da Tab A descartado', () => {
    let item = makeItem({ qty: 1, price: 3, totalPrice: 3, authorityVersion: 0 });

    // Tab B: altera price (online)
    const tabB = criarPatchCausal(item, 'price_change', { price: 5 });
    const resultB = reconciliarPatchCausal(item, tabB);
    expect('descartado' in resultB).toBe(false);
    if ('descartado' in resultB) return;
    item = { ...item, price: 5, totalPrice: 5, authorityVersion: 1 };

    // Tab A: replay atrasado (ainda com base version 0)
    const tabA = makePatch({
      originId: 'tab-a-old',
      versaoBaseEsperada: 0,
      authorityVersion: 1,
      tipoDeMutacao: 'replay',
      fields: { qty: 5 },
    });

    const replayResult = reconciliarPatchCausal(item, tabA);
    expect('descartado' in replayResult).toBe(true);
    if ('descartado' in replayResult) {
      expect(replayResult.motivo).toContain('regression');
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
    const tabA = criarPatchCausal(item, 'qty_change', { qty: 10 });
    // Tab B: altera price (base 5, mesmo versaoBaseEsperada)
    const tabB = criarPatchCausal(item, 'price_change', { price: 8 });

    // Ambas as patches são válidas individualmente contra o item base
    expect(validarPatchCausal(tabA, item).valid).toBe(true);
    expect(validarPatchCausal(tabB, item).valid).toBe(true);

    // Aplica A primeiro
    const resultA = reconciliarPatchCausal(item, tabA);
    expect('descartado' in resultA).toBe(false);

    // Aplica B depois (B agora está stale porque A incrementou a versão)
    const resultB = reconciliarPatchCausal({ ...item, authorityVersion: 6 }, tabB);
    expect('descartado' in resultB).toBe(true);
    if ('descartado' in resultB) {
      expect(resultB.motivo).toContain('regression');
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
      versaoBaseEsperada: 7,
      tipoDeMutacao: 'replay',
      fields: { qty: 5 },
    });

    reconciliarPatchCausal({ ...item, authorityVersion: 7 }, replay);
    // Se item atual tem version 7 e replay espera base 7 e produz 8
    item = { ...item, authorityVersion: 7 };
    const result2 = reconciliarPatchCausal(item, replay);
    expect('descartado' in result2).toBe(false);
    // Se o item avançou além, é descartado
    item = { ...item, authorityVersion: 9 };
    const result3 = reconciliarPatchCausal(item, replay);
    expect('descartado' in result3).toBe(true);
  });
});

describe('originId', () => {
  it('ID_DE_ORIGEM não é vazio', () => {
    expect(ID_DE_ORIGEM.length).toBeGreaterThan(0);
  });

  it('criarPatchCausal usa ID_DE_ORIGEM global', () => {
    const patch = criarPatchCausal(makeItem(), 'qty_change', { qty: 2 });
    expect(patch.originId).toBe(ID_DE_ORIGEM);
  });

  it('tipoDeMutacao é preservado no patch', () => {
    const patch = criarPatchCausal(makeItem(), 'toggle_bought', { status: 'bought' });
    expect(patch.tipoDeMutacao).toBe('toggle_bought');
    expect(patch.fields.status).toBe('bought');
  });
});
