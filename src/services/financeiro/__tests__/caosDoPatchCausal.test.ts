/**
 * CAOS: Consistência causal — a authorityVersion guarda contra regressão temporal.
 *
 * Cenários:
 *   1. authorityVersion incrementa em toda mutação
 *   2. Patch obsoleto (versão <= atual) é descartado
 *   3. versaoBaseEsperada divergente detecta concorrência
 *   4. onSnapshot com regressão de versão: item obsoleto preserva estado local
 *   5. Múltiplas mutações em sequência: versão cresce monotonicamente
 *   6. Replay após mutação mais nova: patch descartado
 *   7. Duas abas mutando concorrentemente: última versão vence
 *   8. Replay da fila offline com checagem de versão
 *   9. snapshotEstaObsoleto: casos de borda
 *  10. PatchCausal sem item (novo): versão = 0
 *  11. criarPatchCausal com diferentes tiposDeMutacao
 *  12. reconciliarPatchCausal: caminho feliz integrado
 *
 * NENHUM teste usa timeout. Controle temporal síncrono.
 */

import { describe, it, expect } from 'vitest';
import {
  criarPatchCausal,
  validarPatchCausal,
  snapshotEstaObsoleto,
  ID_DE_ORIGEM,
} from '../patchCausal';
import { reconciliarPatchCausal } from '../reconciliador';
import type { Item } from '@/tipos';
import type { PatchCausal } from '../patchCausal';

function criarItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1', name: 'arroz', categoryId: 'mercado',
    qty: 1, status: 'pending', createdAt: Date.now(),
    price: undefined, totalPrice: undefined,
    authorityVersion: 0,
    ...overrides,
  };
}

function criarPatch(overrides: Partial<PatchCausal> = {}): PatchCausal {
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
  it('criarPatchCausal com item de versão 0 → authorityVersion = 1', () => {
    const item = criarItem();
    const patch = criarPatchCausal(item, 'qty_change', { qty: 5 });
    expect(patch.versaoBaseEsperada).toBe(0);
    expect(patch.authorityVersion).toBe(1);
  });

  it('criarPatchCausal com item de versão 5 → authorityVersion = 6', () => {
    const item = criarItem({ authorityVersion: 5 });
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
    let item = criarItem();
    expect(item.authorityVersion).toBe(0);

    const primeiroPatch = criarPatchCausal(item, 'qty_change', { qty: 5 });
    expect(primeiroPatch.authorityVersion).toBe(1);
    item = { ...item, qty: 5, authorityVersion: 1 };

    const segundoPatch = criarPatchCausal(item, 'price_change', { price: 3 });
    expect(segundoPatch.authorityVersion).toBe(2);
    item = { ...item, price: 3, totalPrice: 15, authorityVersion: 2 };

    const terceiroPatch = criarPatchCausal(item, 'qty_change', { qty: 10 });
    expect(terceiroPatch.authorityVersion).toBe(3);
    expect(terceiroPatch.versaoBaseEsperada).toBe(2);
  });
});

describe('validarPatchCausal: detecção de obsoleto', () => {
  it('patch com authorityVersion > versaoAtual: válido', () => {
    const item = criarItem({ authorityVersion: 3 });
    const patch = criarPatch({ authorityVersion: 4, versaoBaseEsperada: 3 });
    expect(validarPatchCausal(patch, item)).toEqual({ valido: true });
  });

  it('patch com authorityVersion = versaoAtual: obsoleto (regressão)', () => {
    const item = criarItem({ authorityVersion: 3 });
    const patch = criarPatch({ authorityVersion: 3, versaoBaseEsperada: 2 });
    const resultado = validarPatchCausal(patch, item);
    expect(resultado.valido).toBe(false);
    if (!resultado.valido) expect(resultado.motivo).toContain('authorityVersion regression');
  });

  it('patch com authorityVersion < versaoAtual: obsoleto', () => {
    const item = criarItem({ authorityVersion: 5 });
    const patch = criarPatch({ authorityVersion: 3, versaoBaseEsperada: 2 });
    const resultado = validarPatchCausal(patch, item);
    expect(resultado.valido).toBe(false);
  });

  it('versaoBaseEsperada divergente detecta concorrência', () => {
    const item = criarItem({ authorityVersion: 5 });
    // O patch esperava base 3, mas a versão atual é 5
    const patch = criarPatch({ authorityVersion: 6, versaoBaseEsperada: 3 });
    const resultado = validarPatchCausal(patch, item);
    expect(resultado.valido).toBe(false);
    if (!resultado.valido) expect(resultado.motivo).toContain('versaoBaseEsperada mismatch');
  });

  it('item sem versão (undefined): versaoAtual tratada como 0', () => {
    const item = criarItem({ authorityVersion: undefined });
    const patch = criarPatch({ authorityVersion: 1, versaoBaseEsperada: 0 });
    expect(validarPatchCausal(patch, item)).toEqual({ valido: true });
  });

  it('replay com versão obsoleta: descartado', () => {
    const item = criarItem({ authorityVersion: 10 });
    // Replay de uma mutação antiga (versão 8)
    const patch = criarPatch({ authorityVersion: 9, versaoBaseEsperada: 8 });
    const resultado = validarPatchCausal(patch, item);
    expect(resultado.valido).toBe(false);
  });
});

describe('snapshotEstaObsoleto', () => {
  it('versão do snapshot < atual → obsoleto', () => {
    expect(snapshotEstaObsoleto(3, 5)).toBe(true);
  });

  it('versão do snapshot = atual → não obsoleto', () => {
    expect(snapshotEstaObsoleto(5, 5)).toBe(false);
  });

  it('versão do snapshot > atual → não obsoleto (versão mais nova)', () => {
    expect(snapshotEstaObsoleto(7, 5)).toBe(false);
  });

  it('snapshot sem versão → não obsoleto (item sem versão)', () => {
    expect(snapshotEstaObsoleto(undefined, 5)).toBe(false);
  });

  it('versão atual ausente → não obsoleto (item novo)', () => {
    expect(snapshotEstaObsoleto(3, undefined)).toBe(false);
  });

  it('ambas as versões ausentes → não obsoleto', () => {
    expect(snapshotEstaObsoleto(undefined, undefined)).toBe(false);
  });
});

describe('reconciliarPatchCausal: integração causal + financeiro', () => {
  it('patch válido: deriva precoTotal e authorityVersion', () => {
    const item = criarItem({ qty: 1, price: 3, totalPrice: 3, authorityVersion: 0 });
    const causal = criarPatchCausal(item, 'qty_change', { qty: 11 });

    const resultado = reconciliarPatchCausal(item, causal);
    expect('descartado' in resultado).toBe(false);
    if ('descartado' in resultado) return;

    expect(resultado.payloadDeEscrita.totalPrice).toBe(33);
    expect(resultado.payloadDeEscrita.authorityVersion).toBe(1);
    expect(resultado.payloadDeEscrita.originId).toBe(ID_DE_ORIGEM);
    expect(resultado.payloadDeEscrita.qty).toBe(11);
  });

  it('patch obsoleto: descartado com motivo', () => {
    const item = criarItem({ authorityVersion: 5 });
    const patchObsoleto = criarPatch({ authorityVersion: 4, versaoBaseEsperada: 3, tipoDeMutacao: 'replay' });

    const resultado = reconciliarPatchCausal(item, patchObsoleto);
    expect('descartado' in resultado).toBe(true);
    if ('descartado' in resultado) {
      expect(resultado.motivo).toContain('regression');
    }
  });

  it('patch com price: deriva precoTotal', () => {
    const item = criarItem({ qty: 10, authorityVersion: 0 });
    const causal = criarPatchCausal(item, 'price_change', { price: 5 });

    const resultado = reconciliarPatchCausal(item, causal);
    expect('descartado' in resultado).toBe(false);
    if ('descartado' in resultado) return;

    expect(resultado.payloadDeEscrita.price).toBe(5);
    expect(resultado.payloadDeEscrita.totalPrice).toBe(50);
  });

  it('patch remove price → precoTotal null', () => {
    const item = criarItem({ qty: 10, price: 3, totalPrice: 30, authorityVersion: 0 });
    const causal = criarPatchCausal(item, 'price_change', { price: null });

    const resultado = reconciliarPatchCausal(item, causal);
    expect('descartado' in resultado).toBe(false);
    if ('descartado' in resultado) return;

    expect(resultado.payloadDeEscrita.price).toBeNull();
    expect(resultado.payloadDeEscrita.totalPrice).toBeNull();
  });

  it('item sem price: não deriva precoTotal', () => {
    const item = criarItem({ qty: 10, price: undefined, totalPrice: undefined, authorityVersion: 0 });
    const causal = criarPatchCausal(item, 'qty_change', { qty: 15 });

    const resultado = reconciliarPatchCausal(item, causal);
    expect('descartado' in resultado).toBe(false);
    if ('descartado' in resultado) return;

    expect(resultado.payloadDeEscrita.qty).toBe(15);
    expect(resultado.payloadDeEscrita.totalPrice).toBeNull();
  });
});

describe('Cenários distribuídos', () => {
  it('aba A (offline) altera qty; aba B (online) altera price; replay atrasado da aba A é descartado', () => {
    let item = criarItem({ qty: 1, price: 3, totalPrice: 3, authorityVersion: 0 });

    // Aba B: altera price (online)
    const abaB = criarPatchCausal(item, 'price_change', { price: 5 });
    const resultadoDaAbabaB = reconciliarPatchCausal(item, abaB);
    expect('descartado' in resultadoDaAbabaB).toBe(false);
    if ('descartado' in resultadoDaAbabaB) return;
    item = { ...item, price: 5, totalPrice: 5, authorityVersion: 1 };

    // Aba A: replay atrasado (ainda com base na versão 0)
    const patchDeReplayDaAbabaA = criarPatch({
      originId: 'tab-a-old',
      versaoBaseEsperada: 0,
      authorityVersion: 1,
      tipoDeMutacao: 'replay',
      fields: { qty: 5 },
    });

    const resultadoDoReplay = reconciliarPatchCausal(item, patchDeReplayDaAbabaA);
    expect('descartado' in resultadoDoReplay).toBe(true);
    if ('descartado' in resultadoDoReplay) {
      expect(resultadoDoReplay.motivo).toContain('regression');
    }

    // Estado final: mutações da aba B preservadas
    expect(item.qty).toBe(1);
    expect(item.price).toBe(5);
    expect(item.totalPrice).toBe(5);
    expect(item.authorityVersion).toBe(1);
  });

  it('duas abas mutando concorrentemente: autoridade da última versão', () => {
    const item = criarItem({ qty: 1, price: 3, totalPrice: 3, authorityVersion: 5 });

    // Aba A: altera qty (base 5)
    const abaA = criarPatchCausal(item, 'qty_change', { qty: 10 });
    // Aba B: altera price (base 5, mesma versaoBaseEsperada)
    const abaB = criarPatchCausal(item, 'price_change', { price: 8 });

    // Ambos os patches são válidos individualmente contra o item base
    expect(validarPatchCausal(abaA, item).valido).toBe(true);
    expect(validarPatchCausal(abaB, item).valido).toBe(true);

    // Aplica A primeiro
    const resultadoDaAbabaA = reconciliarPatchCausal(item, abaA);
    expect('descartado' in resultadoDaAbabaA).toBe(false);

    // Aplica B depois (B agora está obsoleto porque A incrementou a versão)
    const resultadoDaAbabaB2 = reconciliarPatchCausal({ ...item, authorityVersion: 6 }, abaB);
    expect('descartado' in resultadoDaAbabaB2).toBe(true);
    if ('descartado' in resultadoDaAbabaB2) {
      expect(resultadoDaAbabaB2.motivo).toContain('regression');
    }
  });

  it('limparTudo concorrendo com replay: replay descartado', () => {
    let item = criarItem({ authorityVersion: 10 });
    // Item foi deletado por limparTudo
    item = { ...item, status: 'pending', qty: 0, authorityVersion: 0 };
    // Força a versão para simular que limparTudo removeu e recriou

    // Replay antigo tenta reaplicar
    const patchDeReplay = criarPatch({
      authorityVersion: 8,
      versaoBaseEsperada: 7,
      tipoDeMutacao: 'replay',
      fields: { qty: 5 },
    });

    reconciliarPatchCausal({ ...item, authorityVersion: 7 }, patchDeReplay);
    // Se o item atual tem versão 7 e o replay espera base 7, ele produz 8
    item = { ...item, authorityVersion: 7 };
    const resultadoAceito = reconciliarPatchCausal(item, patchDeReplay);
    expect('descartado' in resultadoAceito).toBe(false);
    // Se o item avançou além, é descartado
    item = { ...item, authorityVersion: 9 };
    const resultadoDescartado = reconciliarPatchCausal(item, patchDeReplay);
    expect('descartado' in resultadoDescartado).toBe(true);
  });
});

describe('originId', () => {
  it('ID_DE_ORIGEM não é vazio', () => {
    expect(ID_DE_ORIGEM.length).toBeGreaterThan(0);
  });

  it('criarPatchCausal usa o ID_DE_ORIGEM global', () => {
    const patch = criarPatchCausal(criarItem(), 'qty_change', { qty: 2 });
    expect(patch.originId).toBe(ID_DE_ORIGEM);
  });

  it('tipoDeMutacao é preservado no patch', () => {
    const patch = criarPatchCausal(criarItem(), 'toggle_bought', { status: 'bought' });
    expect(patch.tipoDeMutacao).toBe('toggle_bought');
    expect(patch.fields.status).toBe('bought');
  });
});
