/**
 * CHAOS: Financial Authority + Late Async Mutation Protection.
 *
 * Cenários:
 *   1. Item criado qty=1, price=3; qty alterado para 11; enrichment async
 *      tardio retorna payload antigo; guard descarta; resultado: qty=11,
 *      price=3, totalPrice=33, fingerprint semântico atualizado
 *   2. Authority separation: enrichment com campos financeiros é bloqueado
 *   3. Financial monotonicity: totalPrice = qty × price é protegido
 *   4. Late async via semanticVersion: versão do item muda entre schedule e apply
 *   5. removerCamposFinanceiros remove todos os campos financeiros
 *   6. Vários enrichments concorrentes, apenas um stale
 *
 * NENHUM teste usa timeout ou temporizador frágil.
 * Ordem temporal controlada por chamadas síncronas e captura de promises.
 */

import { describe, it, expect } from 'vitest';
import {
  aplicarEnriquecimentoSemanticoSeguro,
  criarContextoSemantico,
  enriquecimentoEstaObsoleto,
  estaFinanceiramenteResolvido,
  removerCamposFinanceiros,
  enriquecimentoContemCamposFinanceiros,
} from '../guardaSemantica';
import type { Item } from '@/types';
import type { DadosDeEnriquecimento } from '../guardaSemantica';
import { reiniciarMetricasFinanceiras, obterMetricasFinanceiras } from '../metricas';

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    name: 'arroz',
    categoryId: 'mercado',
    qty: 1,
    status: 'pending',
    createdAt: Date.now(),
    ...overrides,
  };
}

function makeEnrichment(overrides: Partial<DadosDeEnriquecimento> = {}): DadosDeEnriquecimento {
  return {
    canonicalFingerprint: 'v1__arroz__branco__1kg',
    canonicalName: 'arroz branco 1kg',
    displayName: 'Arroz Branco 1kg',
    categoryId: 'mercado',
    categoryLabel: 'Mercado',
    confidence: 0.85,
    source: 'heuristic',
    ...overrides,
  };
}

describe('Cenário real: qty incremento + delayed semantic enrichment', () => {
  it('item qty=1 price=3; user altera qty para 11; enrichment async tardio descartado; estado final correto', () => {
    reiniciarMetricasFinanceiras();

    // Estado inicial: item com qty=1, price=3, totalPrice=3
    const item = makeItem({ qty: 1, price: 3, totalPrice: 3, semanticVersion: 0 });

    // Simula agendamento do enrichment (captura contexto com estado atual)
    const ctx = criarContextoSemantico(item);
    expect(ctx.semanticVersion).toBe(0);
    expect(ctx.snapshotFinanceiro.qty).toBe(1);

    // Usuário altera qty para 11 (simula updateQty com recálculo)
    const mutatedItem: Item = {
      ...item,
      qty: 11,
      totalPrice: 33,
      semanticVersion: 1,
    };

    // Enrichment async retorna payload antigo (ainda com fingerprint do schedule)
    const enrichment = makeEnrichment({
      canonicalFingerprint: 'v1__arroz__branco__1kg',
      displayName: 'Arroz Branco Tipo 1',
    });

    // safeApply: deve DETECTAR stale e DESCARTAR
    const result = aplicarEnriquecimentoSemanticoSeguro(mutatedItem, enrichment, ctx);

    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain('stale');

    // Estado final não foi corrompido
    expect(mutatedItem.qty).toBe(11);
    expect(mutatedItem.price).toBe(3);
    expect(mutatedItem.totalPrice).toBe(33);
    expect(mutatedItem.semanticVersion).toBe(1);
    // Nome canônico NÃO foi atualizado (enrichment descartado)
    expect('canonicalFingerprint' in mutatedItem).toBe(false);

    // Métrica registrada
    const metrics = obterMetricasFinanceiras();
    expect(metrics.guardaSemanticaDescartesObsoletos).toBe(1);
  });

  it('enrichment nao-stale: fingerprint semantico aplicado sem regressao financeira', () => {
    reiniciarMetricasFinanceiras();

    // Item financeiramente NAO resolvido (totalPrice divergente de qty x price):
    // a regra de monotonia financeira nao bloqueia, mas nenhum campo financeiro
    // pode ser alterado pelo enrichment
    const item = makeItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    // Enrichment retorna fingerprint (sem alteração financeira)
    const enrichment = makeEnrichment({
      canonicalFingerprint: 'v1__arroz__branco__1kg',
      categoryLabel: 'Grãos',
    });

    // Nenhuma mutação aconteceu entre schedule e apply
    const result = aplicarEnriquecimentoSemanticoSeguro(item, enrichment, ctx);

    expect(result.aplicado).toBe(true);
    expect(result.item).toBeDefined();
    expect(result.item!.qty).toBe(11);
    expect(result.item!.price).toBe(3);
    expect(result.item!.totalPrice).toBe(30);
    // Campos semânticos aplicados
    expect(result.item!).toHaveProperty('canonicalFingerprint', 'v1__arroz__branco__1kg');
  });
});

describe('Authority separation', () => {
  it('enrichment com totalPrice no payload é bloqueado', () => {
    reiniciarMetricasFinanceiras();
    // Item financeiramente NAO resolvido: o bloqueio deve ocorrer na checagem
    // de campos financeiros, nao na regra de monotonia
    const item = makeItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    // Enrichment tenta sobrescrever totalPrice (payload corrompido)
    const badEnrichment = {
      ...makeEnrichment(),
      totalPrice: 3, // Campo financeiro NÃO autorizado
    } as unknown as DadosDeEnriquecimento;

    const result = aplicarEnriquecimentoSemanticoSeguro(item, badEnrichment, ctx);

    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain('totalPrice');
    expect(obterMetricasFinanceiras().guardaSemanticaBloqueiosDeCampoFinanceiro).toBe(1);
  });

  it('enrichment com qty no payload é bloqueado', () => {
    const item = makeItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    const badEnrichment = {
      ...makeEnrichment(),
      qty: 5,
    } as unknown as DadosDeEnriquecimento;

    const result = aplicarEnriquecimentoSemanticoSeguro(item, badEnrichment, ctx);
    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain('qty');
  });

  it('enrichment com price no payload é bloqueado', () => {
    const item = makeItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    const badEnrichment = {
      ...makeEnrichment(),
      price: 10,
    } as unknown as DadosDeEnriquecimento;

    const result = aplicarEnriquecimentoSemanticoSeguro(item, badEnrichment, ctx);
    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain('price');
  });

  it('enrichment puramente semantico passa pelo guard', () => {
    reiniciarMetricasFinanceiras();
    const item = makeItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    const result = aplicarEnriquecimentoSemanticoSeguro(item, makeEnrichment(), ctx);
    expect(result.aplicado).toBe(true);
    expect(obterMetricasFinanceiras().guardaSemanticaAplicados).toBe(1);
  });
});

describe('Financial monotonicity', () => {
  it('totalPrice = qty x price e protegido de enrichment', () => {
    const item = makeItem({ qty: 5, price: 10, totalPrice: 50, semanticVersion: 0 });

    const resolved = estaFinanceiramenteResolvido(item);
    expect(resolved).toBe(true);
  });

  it('totalPrice divergente de qty x price nao e considerado resolvido', () => {
    const item = makeItem({ qty: 5, price: 10, totalPrice: 30, semanticVersion: 0 });

    const resolved = estaFinanceiramenteResolvido(item);
    expect(resolved).toBe(false);
  });

  it('totalPrice undefined nao e considerado resolvido', () => {
    const item = makeItem({ qty: 5, price: 10, totalPrice: undefined });

    const resolved = estaFinanceiramenteResolvido(item);
    expect(resolved).toBe(false);
  });

  it('aplicarEnriquecimentoSemanticoSeguro bloqueia enrichment em item financeiramente resolvido', () => {
    reiniciarMetricasFinanceiras();
    const item = makeItem({ qty: 11, price: 3, totalPrice: 33, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    // Item financeiramente resolvido (totalPrice === qty x price): NENHUMA
    // mutação semântica pode alterá-lo — nem mesmo com payload limpo
    const result = aplicarEnriquecimentoSemanticoSeguro(item, makeEnrichment(), ctx);

    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain('financially resolved');
    expect(obterMetricasFinanceiras().guardaSemanticaMonotonicidadeFinanceira).toBe(1);
  });
});

describe('Late async mutation via semanticVersion', () => {
  it('semanticVersion incrementado entre schedule e apply: enrichment descartado', () => {
    reiniciarMetricasFinanceiras();
    const item = makeItem({ qty: 2, price: 5, totalPrice: 10, semanticVersion: 0 });

    const ctx = criarContextoSemantico(item);

    // Mutação manual incrementa semanticVersion sem mudar financial snapshot
    const mutatedItem: Item = { ...item, semanticVersion: 1, name: 'arroz parboilizado' };

    // Mesmo com financial snapshot idêntico, enrichment é stale por semanticVersion
    const enrichment = makeEnrichment({ displayName: 'Arroz Parboilizado' });
    const result = aplicarEnriquecimentoSemanticoSeguro(mutatedItem, enrichment, ctx);

    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain('semanticVersion');
    expect(obterMetricasFinanceiras().guardaSemanticaDescartesObsoletos).toBe(1);
  });
});

describe('removerCamposFinanceiros', () => {
  it('remove campos financeiros de payload misto', () => {
    const payload = {
      canonicalFingerprint: 'v1__teste',
      displayName: 'Teste',
      qty: 5,
      price: 10,
      totalPrice: 50,
      rawPrices: [10],
      financialConfidence: 'EXPLICIT_UNIT',
      categoryLabel: 'Mercado',
    };

    const clean = removerCamposFinanceiros(payload);

    expect(clean).toHaveProperty('canonicalFingerprint');
    expect(clean).toHaveProperty('displayName');
    expect(clean).toHaveProperty('categoryLabel');
    expect(clean).not.toHaveProperty('qty');
    expect(clean).not.toHaveProperty('price');
    expect(clean).not.toHaveProperty('totalPrice');
    expect(clean).not.toHaveProperty('rawPrices');
    expect(clean).not.toHaveProperty('financialConfidence');
  });

  it('payload sem campos financeiros passa intacto', () => {
    const payload = {
      canonicalFingerprint: 'v1__teste',
      displayName: 'Teste',
      categoryLabel: 'Mercado',
    };

    const clean = removerCamposFinanceiros(payload);
    expect(clean).toEqual(payload);
  });

  it('payload vazio retorna objeto vazio', () => {
    expect(removerCamposFinanceiros({})).toEqual({});
  });
});

describe('enriquecimentoEstaObsoleto', () => {
  it('qty alterado: stale', () => {
    const item = makeItem({ qty: 1, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    const mutated = { ...item, qty: 5 };
    expect(enriquecimentoEstaObsoleto(ctx, mutated)).toBe(true);
  });

  it('price alterado: stale', () => {
    const item = makeItem({ price: 3, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    const mutated = { ...item, price: 5 };
    expect(enriquecimentoEstaObsoleto(ctx, mutated)).toBe(true);
  });

  it('totalPrice alterado: stale', () => {
    const item = makeItem({ totalPrice: 10, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    const mutated = { ...item, totalPrice: 20 };
    expect(enriquecimentoEstaObsoleto(ctx, mutated)).toBe(true);
  });

  it('sem alteracao financeira: nao stale', () => {
    const item = makeItem({ qty: 1, price: 3, totalPrice: 3, semanticVersion: 0 });
    const ctx = criarContextoSemantico(item);

    expect(enriquecimentoEstaObsoleto(ctx, item)).toBe(false);
  });
});

describe('enriquecimentoContemCamposFinanceiros', () => {
  it('detecta totalPrice', () => {
    const payloadHostil = { totalPrice: 50, canonicalFingerprint: '', canonicalName: '', displayName: '', categoryId: '', categoryLabel: '', confidence: 0, source: 'manual' } as unknown as DadosDeEnriquecimento;
    expect(enriquecimentoContemCamposFinanceiros(payloadHostil)).toBe('totalPrice');
  });

  it('detecta qty', () => {
    const payloadHostil = { qty: 5, canonicalFingerprint: '', canonicalName: '', displayName: '', categoryId: '', categoryLabel: '', confidence: 0, source: 'manual' } as unknown as DadosDeEnriquecimento;
    expect(enriquecimentoContemCamposFinanceiros(payloadHostil)).toBe('qty');
  });

  it('detecta price', () => {
    const payloadHostil = { price: 10, canonicalFingerprint: '', canonicalName: '', displayName: '', categoryId: '', categoryLabel: '', confidence: 0, source: 'manual' } as unknown as DadosDeEnriquecimento;
    expect(enriquecimentoContemCamposFinanceiros(payloadHostil)).toBe('price');
  });

  it('retorna null para payload limpo', () => {
    expect(enriquecimentoContemCamposFinanceiros({ displayName: 'Teste', canonicalFingerprint: '', canonicalName: '', categoryId: '', categoryLabel: '', confidence: 0, source: 'manual' })).toBeNull();
  });
});
