/**
 * useImportacaoEmLote — a importação em lote saiu do orquestrador (§3.2/§11)
 * mantendo o contrato: sala ativa obrigatória, validação financeira antes da
 * escrita, mescla por nome canônico e id determinístico quando a chave da
 * nota é conhecida.
 *
 * Mocks na fronteira (ponto único de escrita, Firebase, marcarSalaAtiva);
 * validação e reconciliação financeira são REAIS.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Item } from '@/tipos';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';

const writeResult = vi.hoisted(() => ({ kind: 'direct', error: '' }));
const escreverSpy = vi.hoisted(() => vi.fn());
const setDocSpy = vi.hoisted(() => vi.fn(async () => {}));
const updateDocSpy = vi.hoisted(() => vi.fn(async () => {}));
const marcarSalaAtivaSpy = vi.hoisted(() => vi.fn());

vi.mock('@/biblioteca/firebase', () => ({ db: 'banco-de-teste' }));

vi.mock('@/servicos/persistencia/firestore', () => ({
  doc: (_banco: unknown, ...caminho: string[]) => ({ caminho: caminho.join('/') }),
  setDoc: setDocSpy,
  updateDoc: updateDocSpy,
  serverTimestamp: () => 'INSTANTE_DO_SERVIDOR',
  increment: (valor: number) => ({ incremento: valor }),
}));

vi.mock('@/servicos/salas/atividadeDaSala', () => ({
  marcarSalaAtiva: marcarSalaAtivaSpy,
}));

vi.mock('@/servicos/foraLinha/escritaNoFirestore', () => ({
  escreverNoFirestore: async (configuracao: {
    escritaDireta?: () => Promise<void>;
  }) => {
    escreverSpy(configuracao);
    if (typeof configuracao.escritaDireta === 'function') {
      await configuracao.escritaDireta();
    }
    return { ...writeResult };
  },
}));

import { useImportacaoEmLote } from '../useImportacaoEmLote';

const SALA = 'AI3B-7C3Z';
const CHAVE_DA_NOTA = '1'.repeat(44);

function criarItemExistente(sobrescritas: Partial<Item> = {}): Item {
  return {
    id: 'item-existente',
    name: 'Arroz 5kg',
    categoryId: 'mercado',
    qty: 1,
    price: 10,
    totalPrice: 10,
    status: 'pending',
    createdAt: 1,
    ...sobrescritas,
  };
}

function criarItemDoLote(sobrescritas: Partial<ItemAnalisado> = {}): ItemAnalisado {
  return {
    name: 'Feijão 1kg',
    qty: 2,
    categoryId: 'mercado',
    price: 7.5,
    ...sobrescritas,
  };
}

interface CenarioDoTeste {
  idDaSala?: string | null;
  travaDeImportacao?: boolean;
  itens?: Item[];
  chaveDaNota?: string | null;
}

function importarNoCenario(cenario: CenarioDoTeste) {
  const { result } = renderHook(() =>
    useImportacaoEmLote({
      idDaSalaRef: { current: cenario.idDaSala === undefined ? SALA : cenario.idDaSala },
      itensRef: { current: cenario.itens ?? [] },
      travaDeImportacaoRef: { current: cenario.travaDeImportacao ?? false },
      chaveDaNotaRef: { current: cenario.chaveDaNota ?? null },
    }),
  );
  return result.current;
}

describe('useImportacaoEmLote', () => {
  beforeEach(() => {
    writeResult.kind = 'direct';
    writeResult.error = '';
    escreverSpy.mockClear();
    setDocSpy.mockClear();
    updateDocSpy.mockClear();
    marcarSalaAtivaSpy.mockClear();
  });

  it('recusa a importação quando não há sala ativa', async () => {
    const importar = importarNoCenario({ idDaSala: null });

    await expect(importar(criarItemDoLote())).resolves.toBe('recusado');
    expect(escreverSpy).not.toHaveBeenCalled();
  });

  it('recusa a importação com a trava ocupada', async () => {
    const importar = importarNoCenario({ travaDeImportacao: true });

    await expect(importar(criarItemDoLote())).resolves.toBe('recusado');
    expect(escreverSpy).not.toHaveBeenCalled();
  });

  it('recusa o item reprovado na validação financeira sem gravar', async () => {
    const importar = importarNoCenario({});

    await expect(importar(criarItemDoLote({ price: -1 }))).resolves.toBe('recusado');
    expect(escreverSpy).not.toHaveBeenCalled();
  });

  it('importa o item novo pelo ponto único e marca a sala ativa', async () => {
    const importar = importarNoCenario({});

    await expect(importar(criarItemDoLote())).resolves.toBe('importado');

    expect(escreverSpy).toHaveBeenCalledTimes(1);
    const configuracao = escreverSpy.mock.calls[0][0] as {
      caminho: string;
      operacao: string;
      dados: Record<string, unknown>;
      prioridade: string;
      chaveDeDeduplicacao: string;
    };
    expect(configuracao.caminho).toMatch(new RegExp(`^salas/${SALA}/itens/[^/]+$`));
    expect(configuracao.operacao).toBe('setDoc');
    expect(configuracao.prioridade).toBe('critical');
    expect(configuracao.chaveDeDeduplicacao).toBe(`item:${configuracao.dados.id}`);
    expect(configuracao.dados).toMatchObject({
      name: 'Feijão 1kg',
      categoryId: 'mercado',
      qty: 2,
      price: 7.5,
      status: 'pending',
    });
    expect(setDocSpy).toHaveBeenCalledTimes(1);
    expect(marcarSalaAtivaSpy).toHaveBeenCalledWith(SALA);
  });

  it('usa o id determinístico quando a chave da nota e o índice são conhecidos', async () => {
    const importar = importarNoCenario({ chaveDaNota: CHAVE_DA_NOTA });

    await importar(criarItemDoLote(), 3);

    const configuracao = escreverSpy.mock.calls[0][0] as {
      caminho: string;
      dados: Record<string, unknown>;
    };
    expect(configuracao.caminho).toBe(`salas/${SALA}/itens/nfce-${CHAVE_DA_NOTA}-L3`);
    expect(configuracao.dados.id).toBe(`nfce-${CHAVE_DA_NOTA}-L3`);
  });

  it('mescla com o item de mesmo nome canônico somando a quantidade', async () => {
    const existente = criarItemExistente();
    const importar = importarNoCenario({ itens: [existente] });

    await expect(importar(criarItemDoLote({ name: 'arroz  5KG' }))).resolves.toBe('mesclado');

    const configuracao = escreverSpy.mock.calls[0][0] as {
      caminho: string;
      operacao: string;
      dados: Record<string, unknown>;
      chaveDeDeduplicacao: string;
    };
    expect(configuracao.caminho).toBe(`salas/${SALA}/itens/item-existente`);
    expect(configuracao.operacao).toBe('updateDoc');
    expect(configuracao.chaveDeDeduplicacao).toBe('merge:item-existente');
    expect(configuracao.dados.qty).toEqual({ __type: '__increment__', value: 2 });
    expect(typeof configuracao.dados.originId).toBe('string');
    expect(updateDocSpy).toHaveBeenCalledTimes(1);
  });

  it('devolve a trava ao estado livre depois da importação', async () => {
    const travaDeImportacaoRef = { current: false };
    const { result } = renderHook(() =>
      useImportacaoEmLote({
        idDaSalaRef: { current: SALA },
        itensRef: { current: [] },
        travaDeImportacaoRef,
        chaveDaNotaRef: { current: null },
      }),
    );

    await result.current(criarItemDoLote());

    expect(travaDeImportacaoRef.current).toBe(false);
  });

  it('libera a trava após falha de gravação e permite tentar novamente', async () => {
    const falha = new Error('Gravação indisponível');
    const travaDeImportacaoRef = { current: false };
    const { result } = renderHook(() => useImportacaoEmLote({
      idDaSalaRef: { current: SALA },
      itensRef: { current: [] },
      travaDeImportacaoRef,
      chaveDaNotaRef: { current: CHAVE_DA_NOTA },
    }));
    setDocSpy.mockRejectedValueOnce(falha);

    await expect(result.current(criarItemDoLote(), 0)).rejects.toBe(falha);
    expect(travaDeImportacaoRef.current).toBe(false);
    expect(marcarSalaAtivaSpy).not.toHaveBeenCalled();

    await expect(result.current(criarItemDoLote(), 0)).resolves.toBe('importado');
    expect(setDocSpy).toHaveBeenCalledTimes(2);
    expect(setDocSpy.mock.calls[0]).toEqual(setDocSpy.mock.calls[1]);
    expect(marcarSalaAtivaSpy).toHaveBeenCalledTimes(1);
  });

  it('recusa uma segunda importação enquanto a primeira aguarda a gravação', async () => {
    let concluirGravacao: () => void = () => { throw new Error('Gravação não iniciada'); };
    setDocSpy.mockImplementationOnce(() => new Promise<void>((resolver) => {
      concluirGravacao = resolver;
    }));
    const importar = importarNoCenario({});
    const primeiraImportacao = importar(criarItemDoLote());

    try {
      await expect(importar(criarItemDoLote())).resolves.toBe('recusado');
      expect(escreverSpy).toHaveBeenCalledTimes(1);
    } finally {
      concluirGravacao();
      await primeiraImportacao;
    }
    await expect(importar(criarItemDoLote())).resolves.toBe('importado');
  });

  it('usa a sala e os itens atuais após trocar de sala sem remontar o gancho', async () => {
    const idDaSalaRef = { current: SALA };
    const itensRef = { current: [criarItemExistente()] };
    const { result } = renderHook(() => useImportacaoEmLote({
      idDaSalaRef,
      itensRef,
      travaDeImportacaoRef: { current: false },
      chaveDaNotaRef: { current: CHAVE_DA_NOTA },
    }));
    const importar = result.current;
    idDaSalaRef.current = 'NOVA-1234';
    itensRef.current = [];

    await expect(importar(criarItemDoLote({ name: 'Arroz 5kg' }), 0)).resolves.toBe('importado');

    expect(escreverSpy).toHaveBeenCalledWith(expect.objectContaining({
      caminho: `salas/NOVA-1234/itens/nfce-${CHAVE_DA_NOTA}-L0`,
      operacao: 'setDoc',
    }));
    expect(updateDocSpy).not.toHaveBeenCalled();
    expect(marcarSalaAtivaSpy).toHaveBeenCalledWith('NOVA-1234');
  });

  it('preserva a quantidade fracionária e o total na fila e na gravação direta', async () => {
    const importar = importarNoCenario({});

    await expect(importar(criarItemDoLote({ qty: 0.97, price: 10 }))).resolves.toBe('importado');

    const valoresEsperados = { qty: 0.97, price: 10, totalPrice: 9.7 };
    expect(escreverSpy).toHaveBeenCalledWith(expect.objectContaining({
      dados: expect.objectContaining(valoresEsperados),
    }));
    expect(setDocSpy).toHaveBeenCalledWith(expect.anything(), expect.objectContaining(valoresEsperados));
  });

  it('libera a trava após recusar um item inválido e aceita o próximo item', async () => {
    const importar = importarNoCenario({});

    await expect(importar(criarItemDoLote({ price: -1 }))).resolves.toBe('recusado');
    await expect(importar(criarItemDoLote())).resolves.toBe('importado');

    expect(escreverSpy).toHaveBeenCalledTimes(1);
    expect(marcarSalaAtivaSpy).toHaveBeenCalledTimes(1);
  });
  it.each([false, true])('recusa falha confirmada sem contabilizar sucesso (mescla=%s)', async (merge) => {
    writeResult.kind = 'error';
    writeResult.error = 'permission-denied';
    const importar = importarNoCenario({ itens: merge ? [criarItemExistente({ name: 'Feijão 1kg' })] : [] });
    await expect(importar(criarItemDoLote())).resolves.toBe('recusado');
    expect(marcarSalaAtivaSpy).not.toHaveBeenCalled();
  });

});
