import { describe, it, expect, beforeEach, vi } from 'vitest';
import { definirBandeira } from '@/services/semantico/bandeirasDeFuncionalidade';
import {
  aoAtualizarDicionario,
  registrarAPartirDoBruto,
  limparDicionario,
  limparObservadores,
  obterEntradaDaCamada1,
  obterTamanhoDaCamada1,
} from '@/services/semantico/dicionario';
import { gerarFingerprintComoTexto } from '@/services/semantico/fingerprint';
import { obterOcorrenciasDeHidratacao, reiniciarEstadoDeHidratacao, reiniciarAgendador, reiniciarSessaoDeDeduplicacao, reiniciarHidratacoesPendentes, marcarHidratacaoComoPendente } from '@/services/semantico/preparacao';
import { parseList } from './parseSimpleList';
import { enriquecerItemDoDicionario } from '@/services/semantico/enriquecimento/gravacaoDeRetorno';
import type { Item } from '@/types';
import type { WriteThroughResult } from '@/services/offline/writeThrough';
import type { EntradaDoDicionarioSemantico } from '@/services/semantico/tipos';
import type { DadosDeEnriquecimento } from '@/services/financeiro/guardaSemantica';

const mockWriteThrough = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<WriteThroughResult>>());
vi.mock('@/services/offline/writeThrough', () => ({
  writeThrough: mockWriteThrough,
}));

const TEST_ENTRIES: Array<{ name: string; categoryId: string; categoryLabel: string }> = [
  { name: 'arroz',      categoryId: 'mercearia', categoryLabel: 'Mercearia' },
  { name: 'feijão',     categoryId: 'mercearia', categoryLabel: 'Mercearia' },
  { name: 'coca',       categoryId: 'bebidas',   categoryLabel: 'Bebidas'   },
  { name: 'refrigerante', categoryId: 'bebidas', categoryLabel: 'Bebidas'   },
  { name: 'detergente', categoryId: 'limpeza',   categoryLabel: 'Limpeza'   },
  { name: 'sabão',      categoryId: 'limpeza',   categoryLabel: 'Limpeza'   },
];

function makeItem(name: string, overrides: Partial<Item> = {}): Item {
  return {
    id: `item-${name}`,
    name,
    categoryId: 'default',
    qty: 1,
    status: 'pending',
    createdAt: Date.now(),
    semanticVersion: 0,
    authorityVersion: 0,
    ...overrides,
  };
}

function makeEntry(name: string, overrides: Partial<EntradaDoDicionarioSemantico> = {}): EntradaDoDicionarioSemantico {
  const entry = TEST_ENTRIES.find(e => e.name === name)!;
  return {
    canonicalFingerprint: gerarFingerprintComoTexto(name),
    canonicalName: name.toUpperCase(),
    displayName: name.charAt(0).toUpperCase() + name.slice(1),
    categoryId: entry.categoryId,
    categoryLabel: entry.categoryLabel,
    source: 'heuristic',
    confidence: { level: 'medium', score: 0.6 },
    reviewed: false,
    normalizerVersion: '1.0.0',
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('Enrichment flow — local pipeline', () => {
  beforeEach(() => {
    definirBandeira('ENABLE_SEMANTIC_PIPELINE', true);
    vi.clearAllMocks();
    limparDicionario();
    limparObservadores();
    reiniciarEstadoDeHidratacao();
    reiniciarAgendador();
    reiniciarSessaoDeDeduplicacao();
    reiniciarHidratacoesPendentes();
  });

  describe('1. Parser → collectSemanticCandidates → hydrateAllCandidates', () => {
    it('parseList retorna semanticCandidates com a pipeline ativa', () => {
      const result = parseList('arroz 5kg\nfeijão 1kg\ncoca\nrefrigerante\ndetergente\nsabão\n');
      expect(result.semanticCandidates.length).toBeGreaterThan(0);
      const names = result.semanticCandidates.map(c => c.rawName);
      expect(names).toContain('arroz');
      expect(names).toContain('feijão');
      expect(names).toContain('coca');
    });

    it('semanticCandidates vazio quando pipeline está desligada', () => {
      definirBandeira('ENABLE_SEMANTIC_PIPELINE', false);
      const result = parseList('arroz 5kg\nfeijão 1kg\n');
      expect(result.semanticCandidates).toEqual([]);
    });

    it('hydrateAllCandidates é disparado e rastreia ocorrências', async () => {
      const result = parseList('arroz 5kg');
      expect(result.semanticCandidates.length).toBe(1);
      const fp = result.semanticCandidates[0].fingerprint;

      await vi.waitFor(() => {
        const occ = obterOcorrenciasDeHidratacao(fp);
        expect(occ).toBeGreaterThan(0);
      }, { timeout: 1000, interval: 50 });
    });

    it('attachSemanticStatus preenche campo semantic nos items', () => {
      const result = parseList('arroz 5kg');
      expect(result.items[0].semantic).toBeDefined();
      expect(result.items[0].semantic!.status).toBe('local');
      expect(result.items[0].semantic!.source).toBe('manual_parse');
    });
  });

  describe('2. Dicionário local — registerFromRaw', () => {
    it('registerFromRaw povoa o cache L1', () => {
      registrarAPartirDoBruto('arroz', 'mercearia', 'Mercearia');
      const fp = gerarFingerprintComoTexto('arroz');
      const entry = obterEntradaDaCamada1(fp);
      expect(entry).toBeDefined();
      expect(entry!.categoryId).toBe('mercearia');
      expect(entry!.categoryLabel).toBe('Mercearia');
    });

    it('lookupSemantic encontra entries registradas', async () => {
      const { buscarSemantica } = await import('@/services/semantico/dicionario');
      registrarAPartirDoBruto('detergente', 'limpeza', 'Limpeza');
      const result = await buscarSemantica('detergente');
      expect(result.acerto).toBe(true);
      expect(result.entrada!.categoryId).toBe('limpeza');
    });

    it('múltiplas entries no L1', () => {
      for (const e of TEST_ENTRIES) {
        registrarAPartirDoBruto(e.name, e.categoryId, e.categoryLabel);
      }
      expect(obterTamanhoDaCamada1()).toBe(TEST_ENTRIES.length);
      for (const e of TEST_ENTRIES) {
        const fp = gerarFingerprintComoTexto(e.name);
        const entry = obterEntradaDaCamada1(fp);
        expect(entry).toBeDefined();
        expect(entry!.categoryId).toBe(e.categoryId);
      }
    });
  });

  describe('3. Observer → enrichment → writeback', () => {
    it('observer dispara ao registrar entrada no dicionário', () => {
      const cb = vi.fn();
      aoAtualizarDicionario(cb);
      registrarAPartirDoBruto('coca', 'bebidas', 'Bebidas');
      expect(cb).toHaveBeenCalledTimes(1);
      expect(cb.mock.calls[0][0].categoryId).toBe('bebidas');
    });

    it('enrichItemFromDictionary chama writeThrough com campos semânticos', async () => {
      mockWriteThrough.mockResolvedValue({ kind: 'direct' } satisfies WriteThroughResult);

      // totalPrice divergente de qty x price (item NAO financeiramente resolvido):
      // a regra de monotonia financeira nao bloqueia, mas campos financeiros
      // permanecem intactos
      const item = makeItem('arroz', { qty: 3, price: 10.50, totalPrice: 30.00 });
      makeEntry('arroz'); // efeito colateral: cadastra no dicionário para o listener acima

      const unsub = aoAtualizarDicionario((e) => {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === e.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, e, 'list-test');
        }
      });

      registrarAPartirDoBruto('arroz', 'mercearia', 'Mercearia');

      await vi.waitFor(() => {
        expect(mockWriteThrough).toHaveBeenCalledTimes(1);
      });

      const payload = mockWriteThrough.mock.calls[0][2] as Record<string, unknown>;

      expect(payload).toHaveProperty('canonicalFingerprint');
      expect(payload).toHaveProperty('canonicalName');
      expect(payload).toHaveProperty('displayName');
      expect(payload).toHaveProperty('categoryId');
      expect(payload).toHaveProperty('categoryLabel');
      expect(payload).toHaveProperty('confidence');
      expect(payload).toHaveProperty('source');
      expect(payload).toHaveProperty('semanticVersion');

      expect(payload).not.toHaveProperty('qty');
      expect(payload).not.toHaveProperty('price');
      expect(payload).not.toHaveProperty('totalPrice');
      expect(payload).not.toHaveProperty('rawPrices');
      expect(payload).not.toHaveProperty('financialConfidence');
      expect(payload).not.toHaveProperty('financialIntegrity');

      expect(item.qty).toBe(3);
      expect(item.price).toBe(10.50);
      expect(item.totalPrice).toBe(30.00);

      unsub();
    });

    it('todas as entries de teste disparam enrichment', async () => {
      mockWriteThrough.mockResolvedValue({ kind: 'direct' } satisfies WriteThroughResult);

      const items: Item[] = TEST_ENTRIES.map(e => makeItem(e.name));

      const unsub = aoAtualizarDicionario((entry) => {
        for (const item of items) {
          const fp = gerarFingerprintComoTexto(item.name);
          if (fp === entry.canonicalFingerprint) {
            enriquecerItemDoDicionario(item, entry, 'list-test');
          }
        }
      });

      for (const e of TEST_ENTRIES) {
        registrarAPartirDoBruto(e.name, e.categoryId, e.categoryLabel);
      }

      await vi.waitFor(() => {
        expect(mockWriteThrough).toHaveBeenCalledTimes(TEST_ENTRIES.length);
      });

      for (const call of mockWriteThrough.mock.calls) {
        const payload = call[2] as Record<string, unknown>;
        expect(payload).not.toHaveProperty('qty');
        expect(payload).not.toHaveProperty('price');
        expect(payload).not.toHaveProperty('totalPrice');
        expect(payload).toHaveProperty('categoryId');
      }

      unsub();
    });

    it('aplicarEnriquecimentoSemanticoSeguro permite enrichment quando item não mudou', async () => {
      mockWriteThrough.mockResolvedValue({ kind: 'direct' } satisfies WriteThroughResult);

      const item = makeItem('feijão', { semanticVersion: 0 });

      const unsub = aoAtualizarDicionario((entry) => {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, 'list-test');
        }
      });

      registrarAPartirDoBruto('feijão', 'mercearia', 'Mercearia');

      await vi.waitFor(() => {
        expect(mockWriteThrough).toHaveBeenCalledTimes(1);
      });

      const payload = mockWriteThrough.mock.calls[0][2] as Record<string, unknown>;
      expect(payload.categoryId).toBe('mercearia');
      expect(payload).not.toHaveProperty('qty');
      expect(payload).not.toHaveProperty('price');
      expect(payload).not.toHaveProperty('totalPrice');

      unsub();
    });
  });

  describe('4. Proteção financeira — aplicarEnriquecimentoSemanticoSeguro', () => {
    it('campos financeiros permanecem idênticos após enrichment do dicionário', async () => {
      mockWriteThrough.mockResolvedValue({ kind: 'direct' } satisfies WriteThroughResult);

      // totalPrice divergente de qty x price: enrichment aplica campos
      // semânticos sem tocar nos financeiros
      const item = makeItem('detergente', { qty: 2, price: 4.50, totalPrice: 8.50 });

      const original = { qty: item.qty, price: item.price, totalPrice: item.totalPrice };

      const unsub = aoAtualizarDicionario((entry) => {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, 'list-test');
        }
      });

      registrarAPartirDoBruto('detergente', 'limpeza', 'Limpeza');

      await vi.waitFor(() => {
        expect(mockWriteThrough).toHaveBeenCalledTimes(1);
      });

      expect(item.qty).toBe(original.qty);
      expect(item.price).toBe(original.price);
      expect(item.totalPrice).toBe(original.totalPrice);

      unsub();
    });

    it('writeThrough payload contém apenas campos de CAMPOS_SEMANTICOS_PERMITIDOS', async () => {
      mockWriteThrough.mockResolvedValue({ kind: 'direct' } satisfies WriteThroughResult);

      const allowedFields = [
        'canonicalFingerprint',
        'canonicalName',
        'displayName',
        'categoryId',
        'categoryLabel',
        'confidence',
        'source',
        'reviewed',
        'normalizerVersion',
        'semanticVersion',
      ] as const;

      const item = makeItem('sabão');

      const unsub = aoAtualizarDicionario((entry) => {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, 'list-test');
        }
      });

      registrarAPartirDoBruto('sabão', 'limpeza', 'Limpeza');

      await vi.waitFor(() => {
        expect(mockWriteThrough).toHaveBeenCalledTimes(1);
      });

      const payload = mockWriteThrough.mock.calls[0][2] as Record<string, unknown>;
      const payloadKeys = Object.keys(payload);

      for (const key of payloadKeys) {
        if (key === 'semanticVersion') continue;
        expect(allowedFields).toContain(key as typeof allowedFields[number]);
      }

      unsub();
    });
  });

  describe('5. Filtro de invariância — isolamento de gatilho', () => {
    it('collectSemanticCandidates exclui items já registrados no L1', () => {
      registrarAPartirDoBruto('arroz', 'mercearia', 'Mercearia');
      const result = parseList('arroz 5kg');
      const names = result.semanticCandidates.map(c => c.rawName);
      expect(names).not.toContain('arroz');
    });

    it('collectSemanticCandidates exclui items com pendingHydration ativo', () => {
      const fp = gerarFingerprintComoTexto('feijão');
      marcarHidratacaoComoPendente(fp);
      const result = parseList('feijão 1kg');
      const names = result.semanticCandidates.map(c => c.rawName);
      expect(names).not.toContain('feijão');
    });

    it('aplicarEnriquecimentoSemanticoSeguro rejeita item com semanticVersion > 0', async () => {
      const item = makeItem('arroz', { semanticVersion: 1 });
      const entry = makeEntry('arroz');
      const { criarContextoSemantico, aplicarEnriquecimentoSemanticoSeguro } = await import('@/services/financeiro/guardaSemantica');
      const context = criarContextoSemantico(item);
      const enrichment = {
        canonicalFingerprint: entry.canonicalFingerprint,
        canonicalName: entry.canonicalName,
        displayName: entry.displayName,
        categoryId: entry.categoryId,
        categoryLabel: entry.categoryLabel,
        confidence: entry.confidence.score,
        source: entry.source,
        reviewed: entry.reviewed,
        normalizerVersion: entry.normalizerVersion,
      };
      const result = aplicarEnriquecimentoSemanticoSeguro(item, enrichment as DadosDeEnriquecimento, context);
      expect(result.aplicado).toBe(false);
      expect(result.motivo).toContain('already enriched');
    });

    it('pipeline ignora segundo registerFromRaw do mesmo item', () => {
      const cb = vi.fn();
      aoAtualizarDicionario(cb);
      registrarAPartirDoBruto('coca', 'bebidas', 'Bebidas');
      expect(cb).toHaveBeenCalledTimes(1);
      registrarAPartirDoBruto('coca', 'bebidas', 'Bebidas');
      expect(cb).toHaveBeenCalledTimes(1);
    });
  });
});
