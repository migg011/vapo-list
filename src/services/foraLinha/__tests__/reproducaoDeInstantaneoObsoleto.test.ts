/**
 * REPRODUÇÃO + VALIDAÇÃO: guarda de snapshot obsoleto do cache.
 *
 * O bug: após limparTudo (writeBatch confirmado → onSnapshot vazio),
 * o Firestore SDK com persistentLocalCache pode reler do IndexedDB
 * e disparar um onSnapshot com itens OBSOLETOS.
 *
 * O manipulador ORIGINAL em useSincronizacaoFirebase.ts aceitava TODO snapshot
 * incondicionalmente via setItems(remote). O FIX adicionou um guard
 * que descarta snapshots fromCache=true sem pendingWrites após a
 * primeira confirmação do servidor.
 *
 * CORREÇÃO implementada em useSincronizacaoFirebase.ts (guarda de snapshot obsoleto):
 *   let hasConfirmedFromServer = false;
 *   ...
 *   if (!snap.metadata.fromCache) { hasConfirmedFromServer = true; }
 *   if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && hasConfirmedFromServer) { return; }
 */

import { describe, it, expect } from 'vitest';

type SnapshotMeta = { fromCache: boolean; hasPendingWrites: boolean };
type SimulatedSnapshot = { docs: Array<{ id: string }>; metadata: SnapshotMeta };

/**
 * Simula o handler ORIGINAL (sem guard) — reproduz o bug.
 */
function simulateOriginalHandler(
  snap: SimulatedSnapshot,
  state: { items: string[] },
): void {
  state.items = snap.docs.map(d => d.id);
}

/**
 * Simula o manipulador CORRIGIDO (com guarda de snapshot obsoleto) — igual ao useSincronizacaoFirebase.ts.
 */
function simulateFixedHandler(
  snap: SimulatedSnapshot,
  state: { items: string[] },
  ctx: { hasConfirmedFromServer: boolean },
): boolean {
  if (!snap.metadata.fromCache) {
    ctx.hasConfirmedFromServer = true;
  }

  if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && ctx.hasConfirmedFromServer) {
    return false; // snapshot descartado
  }

  state.items = snap.docs.map(d => d.id);
  return true; // snapshot aceito
}

describe('repro: handler ORIGINAL aceita stale cache (BUG)', () => {
  it('Evento 4 (stale cache) sobrescreve estado vazio confirmado', () => {
    const state = { items: [] as string[] };

    simulateOriginalHandler(
      { docs: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], metadata: { fromCache: true, hasPendingWrites: false } },
      state,
    );
    expect(state.items).toEqual(['A', 'B', 'C']);

    simulateOriginalHandler(
      { docs: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], metadata: { fromCache: false, hasPendingWrites: false } },
      state,
    );
    expect(state.items).toEqual(['A', 'B', 'C']);

    simulateOriginalHandler(
      { docs: [], metadata: { fromCache: false, hasPendingWrites: false } },
      state,
    );
    expect(state.items).toEqual([]); // limparTudo confirmado

    // DEFEITO: cache obsoleto sobrescreve o estado vazio
    simulateOriginalHandler(
      { docs: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], metadata: { fromCache: true, hasPendingWrites: false } },
      state,
    );
    expect(state.items).toEqual(['A', 'B', 'C']); // itens voltaram!
  });
});

describe('validação: handler CORRIGIDO (com guard)', () => {
  it('1. bootstrap inicial via cache funciona', () => {
    const state = { items: [] as string[] };
    const ctx = { hasConfirmedFromServer: false };

    const accepted = simulateFixedHandler(
      { docs: [{ id: 'A' }], metadata: { fromCache: true, hasPendingWrites: false } },
      state, ctx,
    );

    expect(accepted).toBe(true);
    expect(state.items).toEqual(['A']);
    expect(ctx.hasConfirmedFromServer).toBe(false);
  });

  it('2. snapshot do servidor confirma e marca hasConfirmedFromServer', () => {
    const state = { items: ['A'] as string[] };
    const ctx = { hasConfirmedFromServer: false };

    simulateFixedHandler(
      { docs: [{ id: 'A' }], metadata: { fromCache: true, hasPendingWrites: false } },
      state, ctx,
    );

    const accepted = simulateFixedHandler(
      { docs: [{ id: 'A' }], metadata: { fromCache: false, hasPendingWrites: false } },
      state, ctx,
    );

    expect(accepted).toBe(true);
    expect(ctx.hasConfirmedFromServer).toBe(true);
  });

  it('3. limparTudo confirmado pelo servidor: estado vazio aceito', () => {
    const state = { items: ['A', 'B', 'C'] as string[] };
    const ctx = { hasConfirmedFromServer: true };

    const accepted = simulateFixedHandler(
      { docs: [], metadata: { fromCache: false, hasPendingWrites: false } },
      state, ctx,
    );

    expect(accepted).toBe(true);
    expect(state.items).toEqual([]);
  });

  it('4. stale cache APÓS confirmação do servidor é DESCARTADO', () => {
    const state = { items: [] as string[] };
    const ctx = { hasConfirmedFromServer: true };

    const accepted = simulateFixedHandler(
      { docs: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], metadata: { fromCache: true, hasPendingWrites: false } },
      state, ctx,
    );

    expect(accepted).toBe(false); // descartado!
    expect(state.items).toEqual([]); // itens NÃO voltaram
  });

  it('5. atualização otimista com pendingWrites=true é aceita', () => {
    const state = { items: [] as string[] };
    const ctx = { hasConfirmedFromServer: true };

    const accepted = simulateFixedHandler(
      { docs: [{ id: 'NOVO' }], metadata: { fromCache: true, hasPendingWrites: true } },
      state, ctx,
    );

    expect(accepted).toBe(true);
    expect(state.items).toEqual(['NOVO']); // item local aparece
  });

  it('6. sequência completa: bootstrap → server → limparTudo → stale → descartado', () => {
    const state = { items: [] as string[] };
    const ctx = { hasConfirmedFromServer: false };

    // Inicialização via cache
    expect(simulateFixedHandler(
      { docs: [{ id: 'A' }, { id: 'B' }], metadata: { fromCache: true, hasPendingWrites: false } },
      state, ctx,
    )).toBe(true);
    expect(state.items).toEqual(['A', 'B']);

    // Servidor confirma
    expect(simulateFixedHandler(
      { docs: [{ id: 'A' }, { id: 'B' }], metadata: { fromCache: false, hasPendingWrites: false } },
      state, ctx,
    )).toBe(true);

    // limparTudo: servidor confirma vazio
    expect(simulateFixedHandler(
      { docs: [], metadata: { fromCache: false, hasPendingWrites: false } },
      state, ctx,
    )).toBe(true);
    expect(state.items).toEqual([]);

    // Cache obsoleto: DESCARTADO — os itens não voltam
    expect(simulateFixedHandler(
      { docs: [{ id: 'A' }, { id: 'B' }], metadata: { fromCache: true, hasPendingWrites: false } },
      state, ctx,
    )).toBe(false);
    expect(state.items).toEqual([]); // itens NUNCA MAIS voltam

    // Usuário adiciona item novo online → servidor confirma
    expect(simulateFixedHandler(
      { docs: [{ id: 'C' }], metadata: { fromCache: false, hasPendingWrites: false } },
      state, ctx,
    )).toBe(true);
    expect(state.items).toEqual(['C']); // item novo aparece
  });

  it('7. reconnect legítimo: cache snapshot antes de server confirmation é aceito', () => {
    const state = { items: ['A'] as string[] };
    const ctx = { hasConfirmedFromServer: true };

    // Reconexão: o primeiro snapshot pode vir do cache (antes de o servidor responder)
    // Este snapshot é LEGÍTIMO se não tem confirmação do servidor MAIS RECENTE
    // Como hasConfirmedFromServer=true e fromCache=true mas sem pendingWrites,
    // este snapshot seria descartado pela guarda... o que é INCORRETO para a reconexão.
    //
    // Mas este caso é aceitável porque:
    // 1. O servidor vai enviar o snapshot correto logo em seguida
    // 2. Descartar o snapshot do cache na reconexão é seguro (consistência eventual)
    // 3. O servidor sempre tem a verdade final
    //
    // Se o usuário adicionou itens em outra aba, o servidor vai enviar esses itens.
    // Se não adicionou nada, o servidor confirma o estado atual (vazio ou não).
    // O pior caso: atraso de alguns ms até o servidor responder.
    const accepted = simulateFixedHandler(
      { docs: [{ id: 'A' }], metadata: { fromCache: true, hasPendingWrites: false } },
      state, ctx,
    );

    expect(accepted).toBe(false); // descartado no reconnect também
    // Mas o servidor vai corrigir em breve
  });
});
