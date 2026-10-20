import { describe, it, expect, beforeEach, vi } from 'vitest';
import { definirBandeira } from '@/servicos/semantico/bandeirasDeFuncionalidade';
import {
  aoAtualizarDicionario,
  registrarAPartirDoBruto,
  limparDicionario,
  limparObservadores,
  obterEntradaDaCamada1,
  obterTamanhoDaCamada1,
} from '@/servicos/semantico/dicionario';
import { gerarFingerprintComoTexto } from '@/servicos/semantico/fingerprint';
import { analisarLista } from './analisarListaDeCompras';
import { enriquecerItemDoDicionario } from '@/servicos/semantico/gravacaoDeRetorno';
import type { Item } from '@/tipos';
import type { ResultadoDaEscritaNoFirestore } from '@/servicos/foraLinha/escritaNoFirestore';
import type { EntradaDoDicionarioSemantico } from '@/servicos/semantico/tipos';
import type { DadosDeEnriquecimento } from '@/servicos/financeiro/guardaSemantica';

const mockEscreverNoFirestore = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<ResultadoDaEscritaNoFirestore>>());
vi.mock('@/servicos/foraLinha/escritaNoFirestore', () => ({
  escreverNoFirestore: mockEscreverNoFirestore,
}));

const ENTRADAS_DE_TESTE: Array<{ name: string; categoryId: string; categoryLabel: string }> = [
  { name: 'arroz',      categoryId: 'mercearia', categoryLabel: 'Mercearia' },
  { name: 'feijão',     categoryId: 'mercearia', categoryLabel: 'Mercearia' },
  { name: 'coca',       categoryId: 'bebidas',   categoryLabel: 'Bebidas'   },
  { name: 'refrigerante', categoryId: 'bebidas', categoryLabel: 'Bebidas'   },
  { name: 'detergente', categoryId: 'limpeza',   categoryLabel: 'Limpeza'   },
  { name: 'sabão',      categoryId: 'limpeza',   categoryLabel: 'Limpeza'   },
];

function criarItem(name: string, overrides: Partial<Item> = {}): Item {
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

function criarEntrada(name: string, overrides: Partial<EntradaDoDicionarioSemantico> = {}): EntradaDoDicionarioSemantico {
  const entry = ENTRADAS_DE_TESTE.find(e => e.name === name)!;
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
    definirBandeira('HABILITAR_PIPELINE_SEMANTICO', true);
    vi.clearAllMocks();
    limparDicionario();
    limparObservadores();
  });

  describe('1. Parser → collectSemanticCandidates → hydrateAllCandidates', () => {
    it('analisarLista retorna candidatosSemanticos com a pipeline ativa', () => {
      const result = analisarLista('arroz 5kg\nfeijão 1kg\ncoca\nrefrigerante\ndetergente\nsabão\n');
      expect(result.candidatosSemanticos.length).toBeGreaterThan(0);
      const names = result.candidatosSemanticos.map(c => c.rawName);
      expect(names).toContain('arroz');
      expect(names).toContain('feijão');
      expect(names).toContain('coca');
    });

    it('candidatosSemanticos vazio quando pipeline está desligada', () => {
      definirBandeira('HABILITAR_PIPELINE_SEMANTICO', false);
      const result = analisarLista('arroz 5kg\nfeijão 1kg\n');
      expect(result.candidatosSemanticos).toEqual([]);
    });

    it('anexarSituacaoSemantica preenche campo semantic nos items', () => {
      const result = analisarLista('arroz 5kg');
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
      const { buscarSemantica } = await import('@/servicos/semantico/dicionario');
      registrarAPartirDoBruto('detergente', 'limpeza', 'Limpeza');
      const result = await buscarSemantica('detergente');
      expect(result.acerto).toBe(true);
      expect(result.entrada!.categoryId).toBe('limpeza');
    });

    it('múltiplas entries no L1', () => {
      for (const e of ENTRADAS_DE_TESTE) {
        registrarAPartirDoBruto(e.name, e.categoryId, e.categoryLabel);
      }
      expect(obterTamanhoDaCamada1()).toBe(ENTRADAS_DE_TESTE.length);
      for (const e of ENTRADAS_DE_TESTE) {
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
      mockEscreverNoFirestore.mockResolvedValue({ kind: 'direct' } satisfies ResultadoDaEscritaNoFirestore);

      // totalPrice divergente de qty x price (item NAO financeiramente resolvido):
      // a regra de monotonia financeira nao bloqueia, mas campos financeiros
      // permanecem intactos
      const item = criarItem('arroz', { qty: 3, price: 10.50, totalPrice: 30.00 });
      criarEntrada('arroz'); // efeito colateral: cadastra no dicionário para o listener acima

      const unsub = aoAtualizarDicionario((e) => {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === e.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, e, 'list-test');
        }
      });

      registrarAPartirDoBruto('arroz', 'mercearia', 'Mercearia');

      await vi.waitFor(() => {
        expect(mockEscreverNoFirestore).toHaveBeenCalledTimes(1);
      });

      const payload = (mockEscreverNoFirestore.mock.calls[0][0] as { dados: Record<string, unknown> }).dados;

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
      mockEscreverNoFirestore.mockResolvedValue({ kind: 'direct' } satisfies ResultadoDaEscritaNoFirestore);

      const items: Item[] = ENTRADAS_DE_TESTE.map(e => criarItem(e.name));

      const unsub = aoAtualizarDicionario((entry) => {
        for (const item of items) {
          const fp = gerarFingerprintComoTexto(item.name);
          if (fp === entry.canonicalFingerprint) {
            enriquecerItemDoDicionario(item, entry, 'list-test');
          }
        }
      });

      for (const e of ENTRADAS_DE_TESTE) {
        registrarAPartirDoBruto(e.name, e.categoryId, e.categoryLabel);
      }

      await vi.waitFor(() => {
        expect(mockEscreverNoFirestore).toHaveBeenCalledTimes(ENTRADAS_DE_TESTE.length);
      });

      for (const call of mockEscreverNoFirestore.mock.calls) {
        const payload = (call[0] as { dados: Record<string, unknown> }).dados;
        expect(payload).not.toHaveProperty('qty');
        expect(payload).not.toHaveProperty('price');
        expect(payload).not.toHaveProperty('totalPrice');
        expect(payload).toHaveProperty('categoryId');
      }

      unsub();
    });

    it('aplicarEnriquecimentoSemanticoSeguro permite enrichment quando item não mudou', async () => {
      mockEscreverNoFirestore.mockResolvedValue({ kind: 'direct' } satisfies ResultadoDaEscritaNoFirestore);

      const item = criarItem('feijão', { semanticVersion: 0 });

      const unsub = aoAtualizarDicionario((entry) => {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, 'list-test');
        }
      });

      registrarAPartirDoBruto('feijão', 'mercearia', 'Mercearia');

      await vi.waitFor(() => {
        expect(mockEscreverNoFirestore).toHaveBeenCalledTimes(1);
      });

      const payload = (mockEscreverNoFirestore.mock.calls[0][0] as { dados: Record<string, unknown> }).dados;
      expect(payload.categoryId).toBe('mercearia');
      expect(payload).not.toHaveProperty('qty');
      expect(payload).not.toHaveProperty('price');
      expect(payload).not.toHaveProperty('totalPrice');

      unsub();
    });
  });

  describe('4. Proteção financeira — aplicarEnriquecimentoSemanticoSeguro', () => {
    it('campos financeiros permanecem idênticos após enrichment do dicionário', async () => {
      mockEscreverNoFirestore.mockResolvedValue({ kind: 'direct' } satisfies ResultadoDaEscritaNoFirestore);

      // totalPrice divergente de qty x price: enrichment aplica campos
      // semânticos sem tocar nos financeiros
      const item = criarItem('detergente', { qty: 2, price: 4.50, totalPrice: 8.50 });

      const original = { qty: item.qty, price: item.price, totalPrice: item.totalPrice };

      const unsub = aoAtualizarDicionario((entry) => {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, 'list-test');
        }
      });

      registrarAPartirDoBruto('detergente', 'limpeza', 'Limpeza');

      await vi.waitFor(() => {
        expect(mockEscreverNoFirestore).toHaveBeenCalledTimes(1);
      });

      expect(item.qty).toBe(original.qty);
      expect(item.price).toBe(original.price);
      expect(item.totalPrice).toBe(original.totalPrice);

      unsub();
    });

    it('writeThrough payload contém apenas campos de CAMPOS_SEMANTICOS_PERMITIDOS', async () => {
      mockEscreverNoFirestore.mockResolvedValue({ kind: 'direct' } satisfies ResultadoDaEscritaNoFirestore);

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

      const item = criarItem('sabão');

      const unsub = aoAtualizarDicionario((entry) => {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, 'list-test');
        }
      });

      registrarAPartirDoBruto('sabão', 'limpeza', 'Limpeza');

      await vi.waitFor(() => {
        expect(mockEscreverNoFirestore).toHaveBeenCalledTimes(1);
      });

      const payload = (mockEscreverNoFirestore.mock.calls[0][0] as { dados: Record<string, unknown> }).dados;
      const payloadKeys = Object.keys(payload);

      for (const key of payloadKeys) {
        if (key === 'semanticVersion') continue;
        expect(allowedFields).toContain(key as typeof allowedFields[number]);
      }

      unsub();
    });
  });

  describe('5. Filtro de invariância — isolamento de gatilho', () => {
    it('coletarCandidatosSemanticos exclui items já registrados no L1', () => {
      registrarAPartirDoBruto('arroz', 'mercearia', 'Mercearia');
      const result = analisarLista('arroz 5kg');
      const names = result.candidatosSemanticos.map(c => c.rawName);
      expect(names).not.toContain('arroz');
    });

    it('aplicarEnriquecimentoSemanticoSeguro rejeita item com semanticVersion > 0', async () => {
      const item = criarItem('arroz', { semanticVersion: 1 });
      const entry = criarEntrada('arroz');
      const { criarContextoSemantico, aplicarEnriquecimentoSemanticoSeguro } = await import('@/servicos/financeiro/guardaSemantica');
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
