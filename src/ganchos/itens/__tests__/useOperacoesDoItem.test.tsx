/**
 * useOperacoesDoItem — lote por categoria: todos os itens elegíveis de um
 * tópico mudam de status numa ÚNICA mutação atômica (um writeBatch pelo
 * ponto único de escrita). Ignorados e itens de outras categorias ficam de
 * fora; a decisão (completar marcação × desmarcar) vem do MESMO serviço que
 * desenha o checkbox. Rejeição do servidor reverte o patch otimista;
 * falha de rede não (enfileira — contrato do write-through).
 *
 * Mocks na fronteira (ponto único de escrita, Firebase, marcarSalaAtiva,
 * dicionário semântico); descrição do lote e o payload são REAIS.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Item } from '@/tipos';
import { updateDoc } from '@/servicos/persistencia/firestore';

const captura = vi.hoisted(() => {
  const operacoesDeLote: Array<{ tipo: string; referencia: unknown; dados?: unknown }> = [];
  let commits = 0;
  let respostaDeRede: { kind: string; error?: string } = { kind: 'direct' };

  return {
    operacoesDeLote,
    zerar: () => {
      operacoesDeLote.length = 0;
      commits = 0;
      respostaDeRede = { kind: 'direct' };
    },
    obterCommits: () => commits,
    definirRespostaDeRede: (resposta: { kind: string; error?: string }) => {
      respostaDeRede = resposta;
    },
    consumirRespostaDeRede: () => respostaDeRede,
    novoBatch: () => ({
      set: (referencia: unknown, dados: unknown) => {
        operacoesDeLote.push({ tipo: 'set', referencia, dados });
      },
      update: (referencia: unknown, dados: unknown) => {
        operacoesDeLote.push({ tipo: 'update', referencia, dados });
      },
      delete: (referencia: unknown) => {
        operacoesDeLote.push({ tipo: 'delete', referencia });
      },
      commit: async () => {
        commits += 1;
      },
    }),
  };
});

const escreverSpy = vi.hoisted(() => vi.fn());
const marcarSalaAtivaSpy = vi.hoisted(() => vi.fn());

vi.mock('@/biblioteca/firebase', () => ({ db: 'banco-de-teste' }));

vi.mock('@/servicos/persistencia/firestore', () => ({
  doc: (_banco: unknown, ...caminho: string[]) => ({
    caminho: caminho.join('/'),
    // doc sem segmentos é o gerador de id da adição (doc(collection)): id
    // determinístico para o teste afirmar a identidade do item órfão.
    ...(caminho.length === 0 ? { id: 'ITEM_NOVO_DA_ADICAO' } : {}),
  }),
  collection: (...segmentos: string[]) => ({ caminho: segmentos.join('/') }),
  setDoc: vi.fn(async () => undefined),
  updateDoc: vi.fn(async () => undefined),
  deleteDoc: vi.fn(async () => undefined),
  serverTimestamp: () => 'INSTANTE_DO_SERVIDOR',
  increment: (valor: number) => ({ incremento: valor }),
  writeBatch: () => captura.novoBatch(),
}));

vi.mock('@/servicos/salas/atividadeDaSala', () => ({
  marcarSalaAtiva: marcarSalaAtivaSpy,
}));

vi.mock('@/servicos/semantico/mapeamentosDeProduto', () => ({
  salvarMapeamentoDeProduto: vi.fn(async () => undefined),
  obterMapeamentoDeProduto: vi.fn(async () => null),
}));

vi.mock('@/servicos/foraLinha/escritaNoFirestore', () => ({
  escreverNoFirestore: async (configuracao: {
    escritaDireta?: () => Promise<void>;
  }) => {
    escreverSpy(configuracao);
    const resposta = captura.consumirRespostaDeRede();
    if (resposta.kind === 'error') return resposta;
    if (typeof configuracao.escritaDireta === 'function') {
      await configuracao.escritaDireta();
    }
    return resposta;
  },
}));

import { useOperacoesDoItem } from '../useOperacoesDoItem';

const SALA = 'AI3B-7C3Z';

function item(id: string, status: Item['status'], categoryId = 'mercado'): Item {
  return {
    id,
    name: `Item ${id}`,
    categoryId,
    qty: 1,
    status,
    createdAt: 1,
    editVersion: 0,
  };
}

interface CenarioDoTeste {
  itens: Item[];
  idDaSala?: string | null;
  ready?: boolean;
}

function montarNoCenario(cenario: CenarioDoTeste) {
  const onSuccess = vi.fn();
  const onError = vi.fn();
  const { result } = renderHook(() =>
    useOperacoesDoItem({
      items: cenario.itens,
      categoriasCustomizadas: {},
      preferenciasDeCategorizacao: null,
      idDaSala: cenario.idDaSala === undefined ? SALA : cenario.idDaSala,
      ready: cenario.ready ?? true,
      onError,
      onSuccess,
    }),
  );
  return { result, onSuccess, onError };
}

function configuracaoDoLote(indice: number) {
  return escreverSpy.mock.calls[indice][0] as {
    caminho: string;
    operacao: string;
    dados: Array<{ type: string; path: string; data: Record<string, unknown> }>;
    prioridade: string;
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  captura.zerar();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useOperacoesDoItem — alternarCompradoDaCategoria', () => {
  it('muda só os elegíveis da categoria NUM ÚNICO writeBatch atômico', async () => {
    const m1 = item('m1', 'pending');
    const m2 = item('m2', 'pending');
    const ignorado = item('m3', 'skip');
    const deOutra = item('b1', 'pending', 'bebidas');
    const { result, onSuccess } = montarNoCenario({ itens: [m1, m2, ignorado, deOutra] });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
    });

    expect(escreverSpy).toHaveBeenCalledTimes(1);
    const configuracao = configuracaoDoLote(0);
    expect(configuracao.operacao).toBe('writeBatch');
    expect(configuracao.caminho).toBe(`salas/${SALA}/items`);
    expect(configuracao.prioridade).toBe('medium');
    expect(configuracao.dados).toHaveLength(2);
    expect(configuracao.dados.map((op) => op.path).sort()).toEqual([
      `salas/${SALA}/items/m1`,
      `salas/${SALA}/items/m2`,
    ]);
    expect(configuracao.dados[0].data).toMatchObject({
      status: 'bought',
      editVersion: 1,
    });

    // Caminho direto: UM commit cobre os dois updates (atômico de verdade).
    expect(captura.obterCommits()).toBe(1);
    expect(captura.operacoesDeLote).toHaveLength(2);
    expect(
      captura.operacoesDeLote.every((op) => op.tipo === 'update'),
    ).toBe(true);

    expect(marcarSalaAtivaSpy).toHaveBeenCalledWith(SALA);
    expect(onSuccess).toHaveBeenCalledWith('2 itens marcados como comprados');
  });

  it('patch otimista imutável: o status vira comprado SEM esperar a rede', async () => {
    const m1 = item('m1', 'pending');
    const { result } = montarNoCenario({ itens: [m1] });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
    });

    const otimista = result.current.optimisticItems.find((it) => it.id === 'm1');
    expect(otimista?.status).toBe('bought');
    expect(otimista).not.toBe(m1);
    expect(m1.status).toBe('pending');
  });

  it('parcial completa a marcação só no que falta (ignorados de fora)', async () => {
    const comprado = item('m1', 'bought');
    const pendente = item('m2', 'pending');
    const ignorado = item('m3', 'skip');
    const { result, onSuccess } = montarNoCenario({ itens: [comprado, pendente, ignorado] });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
    });

    const configuracao = configuracaoDoLote(0);
    expect(configuracao.dados).toHaveLength(1);
    expect(configuracao.dados[0].path).toBe(`salas/${SALA}/items/m2`);
    expect(onSuccess).toHaveBeenCalledWith('1 item marcado como comprados');
  });

  it('grupo todo comprado volta tudo para pendente', async () => {
    const m1 = item('m1', 'bought');
    const m2 = item('m2', 'bought');
    const { result, onSuccess } = montarNoCenario({ itens: [m1, m2] });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
    });

    const configuracao = configuracaoDoLote(0);
    expect(configuracao.dados).toHaveLength(2);
    expect(
      configuracao.dados.every((op) => op.data.status === 'pending'),
    ).toBe(true);
    expect(onSuccess).toHaveBeenCalledWith('2 itens desmarcados');
  });

  it('categoria sem elegíveis (vazio) não grava nem avisa', async () => {
    const { result, onSuccess } = montarNoCenario({
      itens: [item('m1', 'skip'), item('b1', 'pending', 'bebidas')],
    });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
    });

    expect(escreverSpy).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(marcarSalaAtivaSpy).not.toHaveBeenCalled();
  });

  it('lotes de categorias diferentes são independentes (não se misturam)', async () => {
    const { result } = montarNoCenario({
      itens: [
        item('m1', 'pending'),
        item('b1', 'pending', 'bebidas'),
        item('b2', 'pending', 'bebidas'),
      ],
    });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
      await result.current.alternarCompradoDaCategoria('bebidas');
    });

    expect(escreverSpy).toHaveBeenCalledTimes(2);
    const caminhos = [
      ...configuracaoDoLote(0).dados.map((op) => op.path),
      ...configuracaoDoLote(1).dados.map((op) => op.path),
    ];
    expect(caminhos.sort()).toEqual([
      `salas/${SALA}/items/b1`,
      `salas/${SALA}/items/b2`,
      `salas/${SALA}/items/m1`,
    ]);
    expect(captura.obterCommits()).toBe(2);
  });

  it('sem ready (sala indisponível): nada é gravado', async () => {
    const { result } = montarNoCenario({
      itens: [item('m1', 'pending')],
      ready: false,
    });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
    });

    expect(escreverSpy).not.toHaveBeenCalled();
  });

  it('rejeição do servidor reverte o patch otimista e avisa o erro', async () => {
    captura.definirRespostaDeRede({ kind: 'error', error: 'permission denied' });
    const { result, onSuccess, onError } = montarNoCenario({ itens: [item('m1', 'pending')] });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
    });

    expect(result.current.optimisticItems.find((it) => it.id === 'm1')?.status).toBe('pending');
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
    expect(marcarSalaAtivaSpy).not.toHaveBeenCalled();
  });

  it('falha de rede NÃO reverte (o write-through enfileira e a UI segue otimista)', async () => {
    captura.definirRespostaDeRede({ kind: 'error', error: 'network unavailable' });
    const { result, onError } = montarNoCenario({ itens: [item('m1', 'pending')] });

    await act(async () => {
      await result.current.alternarCompradoDaCategoria('mercado');
    });

    expect(result.current.optimisticItems.find((it) => it.id === 'm1')?.status).toBe('bought');
    expect(onError).toHaveBeenCalled();
  });
});

describe('useOperacoesDoItem — item órfão (Bug #1: interações inertes)', () => {
  it('mantém a marcação otimista quando o servidor confirmou apenas o preço', async () => {
    const original: Item = { ...item('m1', 'pending'), price: 1, totalPrice: 1 };
    const { result, rerender } = renderHook(({ itens }: { itens: Item[] }) => useOperacoesDoItem({
      items: itens, categoriasCustomizadas: {}, preferenciasDeCategorizacao: null,
      idDaSala: SALA, ready: true,
    }), { initialProps: { itens: [original] } });

    await act(async () => { result.current.atualizarPreco('m1', 12.5); });
    await act(async () => { result.current.alternarComprado('m1'); });
    rerender({ itens: [{ ...original, price: 12.5, totalPrice: 12.5 }] });

    expect(result.current.optimisticItems[0]).toMatchObject({ price: 12.5, status: 'bought' });
    rerender({ itens: [{ ...original, price: 12.5, totalPrice: 12.5, status: 'bought' }] });
    expect(result.current.optimisticItems[0]).toMatchObject({ price: 12.5, status: 'bought' });
  });

  /**
   * Órfão = item cujo patch otimista existe mas o snapshot do servidor ainda
   * não o trouxe (escrita enfileirada offline). Antes do conserto os handlers
   * procuravam o id na lista do snapshot e voltavam MUDOS: checkbox, preço,
   * quantidade e exclusão não faziam nada até o snapshot chegar.
   */
  it('alternarComprado enxerga o órfão criado pela adição e grava a mutação', async () => {
    const { result } = montarNoCenario({ itens: [] });

    await act(async () => {
      await result.current.adicionarItem('Arroz', 'mercado');
    });

    const orfao = result.current.optimisticItems[0];
    expect(orfao?.id).toBe('ITEM_NOVO_DA_ADICAO');
    expect(orfao?.name).toBe('Arroz');
    expect(orfao?.status).toBe('pending');

    await act(async () => {
      result.current.alternarComprado(orfao!.id);
    });

    expect(
      result.current.optimisticItems.find((it) => it.id === 'ITEM_NOVO_DA_ADICAO')?.status,
    ).toBe('bought');
    expect(escreverSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: `salas/${SALA}/items/ITEM_NOVO_DA_ADICAO`,
        operacao: 'updateDoc',
      }),
    );
  });

  it('removerItem enxerga o órfão: some da UI na hora e o delete vai pelo ponto único', async () => {
    const { result } = montarNoCenario({ itens: [] });

    await act(async () => {
      await result.current.adicionarItem('Feijão', 'mercado');
    });

    const orfao = result.current.optimisticItems[0];
    expect(orfao).toBeDefined();

    await act(async () => {
      await result.current.removerItem(orfao!.id);
    });

    expect(result.current.optimisticItems).toHaveLength(0);
    expect(escreverSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: `salas/${SALA}/items/ITEM_NOVO_DA_ADICAO`,
        operacao: 'deleteDoc',
      }),
    );
  });

  it('atualizarPreco também alcança o órfão (patch financeiro pelo caminho canônico)', async () => {
    const { result } = montarNoCenario({ itens: [] });

    await act(async () => {
      await result.current.adicionarItem('Café', 'mercado');
    });

    const orfao = result.current.optimisticItems[0];
    expect(orfao).toBeDefined();

    await act(async () => {
      result.current.atualizarPreco(orfao!.id, 12.9);
    });

    const precificado = result.current.optimisticItems.find(
      (it) => it.id === 'ITEM_NOVO_DA_ADICAO',
    );
    expect(precificado?.price).toBe(12.9);
    expect(precificado?.totalPrice).toBeCloseTo(12.9);
    expect(escreverSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: `salas/${SALA}/items/ITEM_NOVO_DA_ADICAO`,
        operacao: 'updateDoc',
      }),
    );
  });
});

describe('useOperacoesDoItem — quantidade absoluta no caminho direto', () => {
  it('grava a quantidade ABSOLUTA ao diminuir, sem incremento relativo', async () => {
    // O documento antigo pode só ter `qty`; um incremento em `quantidade`
    // criava o campo com valor negativo (0 + delta) e as rules recusavam,
    // desfazendo o patch. A escrita direta tem de mandar o valor final.
    const alvo: Item = { ...item('alvo', 'pending', 'mercado'), qty: 5, price: 2, totalPrice: 10 };
    const { result, onSuccess } = montarNoCenario({ itens: [alvo] });

    await act(async () => {
      result.current.atualizarQuantidade('alvo', -2);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(vi.mocked(updateDoc)).toHaveBeenCalledTimes(1);
    const [, dados] = vi.mocked(updateDoc).mock.calls[0];
    expect(dados).toMatchObject({ qty: 3, totalPrice: 6 });
    expect(dados).not.toHaveProperty('incremento');
    expect(onSuccess).toHaveBeenCalledWith('Quantidade atualizada');
  });

  it('mescla a quantidade ABSOLUTA ao somar item existente', async () => {
    const existente: Item = { ...item('existente', 'pending', 'mercearia'), name: 'Arroz', qty: 5, price: 2, totalPrice: 10 };
    const { result } = montarNoCenario({ itens: [existente] });

    await act(async () => {
      await result.current.adicionarItem('Arroz', 'mercearia');
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(vi.mocked(updateDoc)).toHaveBeenCalledTimes(1);
    const [, dados] = vi.mocked(updateDoc).mock.calls[0];
    expect(dados).toMatchObject({ qty: 6, totalPrice: 12 });
    expect(dados).not.toHaveProperty('incremento');
  });
});
