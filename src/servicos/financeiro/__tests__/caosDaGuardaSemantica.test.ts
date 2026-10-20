/**
 * CAOS: Autoridade financeira + proteção contra mutação assíncrona tardia.
 *
 * Cenários:
 *   1. Item criado qty=1, price=3; qty alterado para 11; enriquecimento
 *      assíncrono tardio retorna payload antigo; a guarda descarta;
 *      resultado: qty=11, price=3, totalPrice=33, fingerprint semântico intacto
 *   2. Separação de autoridade: enriquecimento com campos financeiros é bloqueado
 *   3. Monotonia financeira: precoTotal = qty × price é protegido
 *   4. Mutação tardia via semanticVersion: a versão do item muda entre agendamento e aplicação
 *   5. removerCamposFinanceiros remove todos os campos financeiros
 *   6. Vários enriquecimentos concorrentes, apenas um obsoleto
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
import type { Item } from '@/tipos';
import type { DadosDeEnriquecimento } from '../guardaSemantica';
import { reiniciarMetricasFinanceiras, obterMetricasFinanceiras } from '../metricas';

function criarItem(overrides: Partial<Item> = {}): Item {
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

function criarEnriquecimento(overrides: Partial<DadosDeEnriquecimento> = {}): DadosDeEnriquecimento {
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

describe('Cenário real: incremento de qty + enriquecimento semântico tardio', () => {
  it('item qty=1 price=3; usuário altera qty para 11; enriquecimento tardio é descartado; estado final correto', () => {
    reiniciarMetricasFinanceiras();

    // Estado inicial: item com qty=1, price=3, totalPrice=3
    const item = criarItem({ qty: 1, price: 3, totalPrice: 3, semanticVersion: 0 });

    // Simula o agendamento do enriquecimento (captura o contexto com o estado atual)
    const contexto = criarContextoSemantico(item);
    expect(contexto.semanticVersion).toBe(0);
    expect(contexto.snapshotFinanceiro.qty).toBe(1);

    // Usuário altera qty para 11 (simula atualização com recálculo)
    const itemAlterado: Item = {
      ...item,
      qty: 11,
      totalPrice: 33,
      semanticVersion: 1,
    };

    // O enriquecimento assíncrono retorna payload antigo (ainda com o fingerprint do agendamento)
    const enriquecimento = criarEnriquecimento({
      canonicalFingerprint: 'v1__arroz__branco__1kg',
      displayName: 'Arroz Branco Tipo 1',
    });

    // A aplicação segura deve DETECTAR a obsolescência e DESCARTAR
    const resultado = aplicarEnriquecimentoSemanticoSeguro(itemAlterado, enriquecimento, contexto);

    expect(resultado.aplicado).toBe(false);
    expect(resultado.motivo).toContain('stale');

    // Estado final não foi corrompido
    expect(itemAlterado.qty).toBe(11);
    expect(itemAlterado.price).toBe(3);
    expect(itemAlterado.totalPrice).toBe(33);
    expect(itemAlterado.semanticVersion).toBe(1);
    // Nome canônico NÃO foi atualizado (enriquecimento descartado)
    expect('canonicalFingerprint' in itemAlterado).toBe(false);

    // Métrica registrada
    const metricas = obterMetricasFinanceiras();
    expect(metricas.guardaSemanticaDescartesObsoletos).toBe(1);
  });

  it('enriquecimento não obsoleto: fingerprint semântico aplicado sem regressão financeira', () => {
    reiniciarMetricasFinanceiras();

    // Item financeiramente NÃO resolvido (totalPrice divergente de qty × price):
    // a regra de monotonia financeira não bloqueia, mas nenhum campo financeiro
    // pode ser alterado pelo enriquecimento
    const item = criarItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    // O enriquecimento retorna o fingerprint (sem alteração financeira)
    const enriquecimento = criarEnriquecimento({
      canonicalFingerprint: 'v1__arroz__branco__1kg',
      categoryLabel: 'Grãos',
    });

    // Nenhuma mutação aconteceu entre o agendamento e a aplicação
    const resultado = aplicarEnriquecimentoSemanticoSeguro(item, enriquecimento, contexto);

    expect(resultado.aplicado).toBe(true);
    expect(resultado.item).toBeDefined();
    expect(resultado.item!.qty).toBe(11);
    expect(resultado.item!.price).toBe(3);
    expect(resultado.item!.totalPrice).toBe(30);
    // Campos semânticos aplicados
    expect(resultado.item!).toHaveProperty('canonicalFingerprint', 'v1__arroz__branco__1kg');
  });
});

describe('Separação de autoridade', () => {
  it('enriquecimento com totalPrice no payload é bloqueado', () => {
    reiniciarMetricasFinanceiras();
    // Item financeiramente NÃO resolvido: o bloqueio deve ocorrer na checagem
    // de campos financeiros, não na regra de monotonia
    const item = criarItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    // O enriquecimento tenta sobrescrever totalPrice (payload corrompido)
    const enriquecimentoHostil = {
      ...criarEnriquecimento(),
      totalPrice: 3, // Campo financeiro NÃO autorizado
    } as unknown as DadosDeEnriquecimento;

    const resultado = aplicarEnriquecimentoSemanticoSeguro(item, enriquecimentoHostil, contexto);

    expect(resultado.aplicado).toBe(false);
    expect(resultado.motivo).toContain('totalPrice');
    expect(obterMetricasFinanceiras().guardaSemanticaBloqueiosDeCampoFinanceiro).toBe(1);
  });

  it('enriquecimento com qty no payload é bloqueado', () => {
    const item = criarItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    const enriquecimentoHostil = {
      ...criarEnriquecimento(),
      qty: 5,
    } as unknown as DadosDeEnriquecimento;

    const resultado = aplicarEnriquecimentoSemanticoSeguro(item, enriquecimentoHostil, contexto);
    expect(resultado.aplicado).toBe(false);
    expect(resultado.motivo).toContain('qty');
  });

  it('enriquecimento com price no payload é bloqueado', () => {
    const item = criarItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    const enriquecimentoHostil = {
      ...criarEnriquecimento(),
      price: 10,
    } as unknown as DadosDeEnriquecimento;

    const resultado = aplicarEnriquecimentoSemanticoSeguro(item, enriquecimentoHostil, contexto);
    expect(resultado.aplicado).toBe(false);
    expect(resultado.motivo).toContain('price');
  });

  it('enriquecimento puramente semântico passa pela guarda', () => {
    reiniciarMetricasFinanceiras();
    const item = criarItem({ qty: 11, price: 3, totalPrice: 30, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    const resultado = aplicarEnriquecimentoSemanticoSeguro(item, criarEnriquecimento(), contexto);
    expect(resultado.aplicado).toBe(true);
    expect(obterMetricasFinanceiras().guardaSemanticaAplicados).toBe(1);
  });
});

describe('Monotonia financeira', () => {
  it('totalPrice = qty × price é protegido de enriquecimento', () => {
    const item = criarItem({ qty: 5, price: 10, totalPrice: 50, semanticVersion: 0 });

    const resolvido = estaFinanceiramenteResolvido(item);
    expect(resolvido).toBe(true);
  });

  it('totalPrice divergente de qty × price não é considerado resolvido', () => {
    const item = criarItem({ qty: 5, price: 10, totalPrice: 30, semanticVersion: 0 });

    const resolvido = estaFinanceiramenteResolvido(item);
    expect(resolvido).toBe(false);
  });

  it('totalPrice undefined não é considerado resolvido', () => {
    const item = criarItem({ qty: 5, price: 10, totalPrice: undefined });

    const resolvido = estaFinanceiramenteResolvido(item);
    expect(resolvido).toBe(false);
  });

  it('aplicarEnriquecimentoSemanticoSeguro bloqueia enriquecimento em item financeiramente resolvido', () => {
    reiniciarMetricasFinanceiras();
    const item = criarItem({ qty: 11, price: 3, totalPrice: 33, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    // Item financeiramente resolvido (totalPrice === qty × price): NENHUMA
    // mutação semântica pode alterá-lo — nem mesmo com payload limpo
    const resultado = aplicarEnriquecimentoSemanticoSeguro(item, criarEnriquecimento(), contexto);

    expect(resultado.aplicado).toBe(false);
    expect(resultado.motivo).toContain('financially resolved');
    expect(obterMetricasFinanceiras().guardaSemanticaMonotonicidadeFinanceira).toBe(1);
  });
});

describe('Mutação assíncrona tardia via semanticVersion', () => {
  it('semanticVersion incrementado entre agendamento e aplicação: enriquecimento descartado', () => {
    reiniciarMetricasFinanceiras();
    const item = criarItem({ qty: 2, price: 5, totalPrice: 10, semanticVersion: 0 });

    const contexto = criarContextoSemantico(item);

    // Mutação manual incrementa semanticVersion sem mudar o instantâneo financeiro
    const itemAlterado: Item = { ...item, semanticVersion: 1, name: 'arroz parboilizado' };

    // Mesmo com o instantâneo financeiro idêntico, o enriquecimento é obsoleto por semanticVersion
    const enriquecimento = criarEnriquecimento({ displayName: 'Arroz Parboilizado' });
    const resultado = aplicarEnriquecimentoSemanticoSeguro(itemAlterado, enriquecimento, contexto);

    expect(resultado.aplicado).toBe(false);
    expect(resultado.motivo).toContain('semanticVersion');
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

    const payloadLimpo = removerCamposFinanceiros(payload);

    expect(payloadLimpo).toHaveProperty('canonicalFingerprint');
    expect(payloadLimpo).toHaveProperty('displayName');
    expect(payloadLimpo).toHaveProperty('categoryLabel');
    expect(payloadLimpo).not.toHaveProperty('qty');
    expect(payloadLimpo).not.toHaveProperty('price');
    expect(payloadLimpo).not.toHaveProperty('totalPrice');
    expect(payloadLimpo).not.toHaveProperty('rawPrices');
    expect(payloadLimpo).not.toHaveProperty('financialConfidence');
  });

  it('payload sem campos financeiros passa intacto', () => {
    const payload = {
      canonicalFingerprint: 'v1__teste',
      displayName: 'Teste',
      categoryLabel: 'Mercado',
    };

    const payloadLimpo = removerCamposFinanceiros(payload);
    expect(payloadLimpo).toEqual(payload);
  });

  it('payload vazio retorna objeto vazio', () => {
    expect(removerCamposFinanceiros({})).toEqual({});
  });
});

describe('enriquecimentoEstaObsoleto', () => {
  it('qty alterado: obsoleto', () => {
    const item = criarItem({ qty: 1, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    const itemAlterado = { ...item, qty: 5 };
    expect(enriquecimentoEstaObsoleto(contexto, itemAlterado)).toBe(true);
  });

  it('price alterado: obsoleto', () => {
    const item = criarItem({ price: 3, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    const itemAlterado = { ...item, price: 5 };
    expect(enriquecimentoEstaObsoleto(contexto, itemAlterado)).toBe(true);
  });

  it('totalPrice alterado: obsoleto', () => {
    const item = criarItem({ totalPrice: 10, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    const itemAlterado = { ...item, totalPrice: 20 };
    expect(enriquecimentoEstaObsoleto(contexto, itemAlterado)).toBe(true);
  });

  it('sem alteração financeira: não obsoleto', () => {
    const item = criarItem({ qty: 1, price: 3, totalPrice: 3, semanticVersion: 0 });
    const contexto = criarContextoSemantico(item);

    expect(enriquecimentoEstaObsoleto(contexto, item)).toBe(false);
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
