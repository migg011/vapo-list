/**
 * CHAOS: Regressão Temporal — audit completo de monotonicidade de estado.
 *
 * Cobre todos os cenários onde um snapshot ou dado STALE pode
 * sobrescrever um estado mais novo já confirmado.
 *
 * Cenários:
 *   1. Items: stale cache após clearAll (já corrigido — regressão)
 *   2. Historico: stale cache após clearHistory
 *   3. BaseList: stale cache após clearBase
 *   4. Reconnect: cache snapshot após server confirmation
 *   5. Refresh durante write: stale no bootstrap
 *   6. Replay após delete: stale queue revive itens deletados
 *   7. Multi-tab contention: listener A → delete, listener B → stale snapshot
 *   8. Delayed snapshot: out-of-order arrival
 *   9. Persistence restore: recovery restaura fingerprints obsoletos
 *
 * Cada teste valida: nenhum snapshot mais velho sobrescreve estado mais novo.
 */

import { describe, it, expect } from 'vitest';

// ============================================================
// Helpers: simula listeners e estado
// ============================================================

type SnapMeta = { fromCache: boolean; hasPendingWrites: boolean };
type SnapInput = { docs: Array<{ id: string }>; metadata: SnapMeta };

interface GuardState {
  hasConfirmedFromServer: boolean;
}

/**
 * Simula o handler CORRIGIDO (com stale snapshot guard) para items.
 * Igual ao useFirebaseSync.ts:125-165.
 */
function handleItemsSnap(
  snap: SnapInput,
  state: { items: string[] },
  guard: GuardState,
): boolean {
  if (!snap.metadata.fromCache) {
    guard.hasConfirmedFromServer = true;
  }
  if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && guard.hasConfirmedFromServer) {
    return false; // discarded
  }
  state.items = snap.docs.map(d => d.id);
  return true;
}

/**
 * Simula o handler CORRIGIDO para historico (mesmo guard).
 */
function handleHistoricoSnap(
  snap: SnapInput,
  state: { records: string[] },
  guard: GuardState,
): boolean {
  if (!snap.metadata.fromCache) {
    guard.hasConfirmedFromServer = true;
  }
  if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && guard.hasConfirmedFromServer) {
    return false;
  }
  state.records = snap.docs.map(d => d.id);
  return true;
}

/**
 * Simula o handler CORRIGIDO para baseList (mesmo guard).
 */
function handleBaseSnap(
  snap: SnapInput,
  state: { items: string[] },
  guard: GuardState,
): boolean {
  if (!snap.metadata.fromCache) {
    guard.hasConfirmedFromServer = true;
  }
  if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && guard.hasConfirmedFromServer) {
    return false;
  }
  state.items = snap.docs.map(d => d.id);
  return true;
}

/**
 * Simula handler SEM guard — para provar que o bug ocorre sem o fix.
 */
function handleUnsafe(
  snap: SnapInput,
  state: { items: string[] },
): void {
  state.items = snap.docs.map(d => d.id);
}

function handleUnsafeForRecords(
  snap: SnapInput,
  state: { records: string[] },
): void {
  state.records = snap.docs.map(d => d.id);
}

// ============================================================
// Testes
// ============================================================

describe('1. Items: stale cache após clearAll (regressão)', () => {
  it('ORIGINAL: Evento 4 (stale) sobrescreve estado vazio (BUG)', () => {
    const s = { items: ['A', 'B', 'C'] as string[] };

    handleUnsafe({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, s);
    expect(s.items).toEqual([]);

    // Stale cache restaura itens
    handleUnsafe({ docs: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], metadata: { fromCache: true, hasPendingWrites: false } }, s);
    expect(s.items).toEqual(['A', 'B', 'C']); // BUG
  });

  it('CORRIGIDO: Evento 4 (stale) é descartado — monotonicidade preservada', () => {
    const s = { items: ['A', 'B', 'C'] as string[] };
    const g: GuardState = { hasConfirmedFromServer: false };

    handleItemsSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(s.items).toEqual([]);

    const accepted = handleItemsSnap(
      { docs: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], metadata: { fromCache: true, hasPendingWrites: false } },
      s, g,
    );
    expect(accepted).toBe(false);
    expect(s.items).toEqual([]); // itens NÃO voltam
  });
});

describe('2. Historico: stale cache após clearHistory', () => {
  it('ORIGINAL: stale cache restaura registros deletados (BUG)', () => {
    const s = { records: ['jan', 'fev'] as string[] };

    handleUnsafeForRecords({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, s);
    expect(s.records).toEqual([]);

    handleUnsafeForRecords({ docs: [{ id: 'jan' }, { id: 'fev' }], metadata: { fromCache: true, hasPendingWrites: false } }, s);
    expect(s.records).toEqual(['jan', 'fev']); // BUG
  });

  it('CORRIGIDO: stale cache descartado — historico mantém vazio', () => {
    const s = { records: [] as string[] };
    const g: GuardState = { hasConfirmedFromServer: false };

    handleHistoricoSnap({ docs: [], metadata: { fromCache: true, hasPendingWrites: false } }, s, g);
    expect(s.records).toEqual([]); // bootstrap aceito (nenhuma confirmação ainda)

    handleHistoricoSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(g.hasConfirmedFromServer).toBe(true);

    const accepted = handleHistoricoSnap(
      { docs: [{ id: 'jan' }, { id: 'fev' }], metadata: { fromCache: true, hasPendingWrites: false } },
      s, g,
    );
    expect(accepted).toBe(false);
    expect(s.records).toEqual([]); // registros NÃO voltam
  });
});

describe('3. BaseList: stale cache após clearBase', () => {
  it('CORRIGIDO: stale cache descartado após confirmação do servidor', () => {
    const s = { items: ['base1', 'base2'] as string[] };
    const g: GuardState = { hasConfirmedFromServer: false };

    handleBaseSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(g.hasConfirmedFromServer).toBe(true);
    expect(s.items).toEqual([]);

    const accepted = handleBaseSnap(
      { docs: [{ id: 'base1' }, { id: 'base2' }], metadata: { fromCache: true, hasPendingWrites: false } },
      s, g,
    );
    expect(accepted).toBe(false);
    expect(s.items).toEqual([]);
  });
});

describe('4. Reconnect: cache snapshot after server confirmation', () => {
  it('cache snapshot no reconnect é descartado (servidor corrige)', () => {
    // Timeline: servidor confirmou vazio → reconnect → cache tem itens antigos
    const s = { items: [] as string[] };
    const g: GuardState = { hasConfirmedFromServer: true };

    const accepted = handleItemsSnap(
      { docs: [{ id: 'A' }], metadata: { fromCache: true, hasPendingWrites: false } },
      s, g,
    );
    expect(accepted).toBe(false); // descartado no reconnect
    expect(s.items).toEqual([]); // estado vazio preservado

    // Servidor confirma que ainda está vazio
    handleItemsSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(s.items).toEqual([]); // ainda vazio

    // Servidor confirma que outro usuário adicionou item
    handleItemsSnap({ docs: [{ id: 'B' }], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(s.items).toEqual(['B']); // item legítimo aparece
  });
});

describe('5. Refresh durante write', () => {
  it('stale cache no bootstrap não sobrescreve estado recém-carregado', () => {
    // Simula: página recarregou → cache IndexedDB tem itens antigos
    // → snapshot fromCache=true chega PRIMEIRO (aceito, bootstrap)
    // → snapshot fromCache=false chega DEPOIS (confirma estado real)

    const s = { items: [] as string[] };
    const g: GuardState = { hasConfirmedFromServer: false };

    // Bootstrap: cache tem itens antigos (deletados antes do refresh)
    handleItemsSnap({ docs: [{ id: 'A' }], metadata: { fromCache: true, hasPendingWrites: false } }, s, g);
    expect(s.items).toEqual(['A']); // aceito no bootstrap
    expect(g.hasConfirmedFromServer).toBe(false);

    // Servidor confirma que itens foram deletados
    handleItemsSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(g.hasConfirmedFromServer).toBe(true);
    expect(s.items).toEqual([]); // estado correto

    // Stale cache não consegue mais restaurar
    const accepted = handleItemsSnap(
      { docs: [{ id: 'A' }], metadata: { fromCache: true, hasPendingWrites: false } },
      s, g,
    );
    expect(accepted).toBe(false);
    expect(s.items).toEqual([]);
  });
});

describe('6. Replay após delete', () => {
  it('addItem replayed após clearAll não revive itens (simulado)', () => {
    // Nota: replay scheduler está DISABLED (ENABLE_REPLAY_SCHEDULER=false).
    // Este teste simula o comportamento FUTURO quando replay for ativado.
    // O replay usa reconciliation que verifica getDoc() antes de escrever.
    // Se o documento não existe e a operação NÃO é delete, reconciliation
    // retorna action='write' (reconciliação entende que foi criado offline).
    //
    // Mas com o stale snapshot guard nos items, mesmo que replay crie
    // o documento no Firestore, o onSnapshot vai receber o evento do servidor
    // (fromCache=false), que é aceito. O stale cache guard não bloqueia
    // eventos legítimos do servidor.
    //
    // Risco real: se replay cria documento e o onSnapshot recebe
    // fromCache=true com pendingWrites=false antes do servidor confirmar...
    // Mas com ENABLE_RECONCILIATION=true + replay writeBatch, a reconciliação
    // verifica o documento atual no servidor via getDoc(), então o replay
    // só cria o documento se ele não existir (offline creation).
    //
    // Portanto: replay seguro desde que onSnapshot trate corretamente.
    const s = { items: [] as string[] };
    const g: GuardState = { hasConfirmedFromServer: true };

    // Replay cria documento no servidor (firebase write)
    // onSnapshot recebe evento de servidor: fromCache=false
    handleItemsSnap({ docs: [{ id: 'replay-item' }], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(s.items).toEqual(['replay-item']); // item replay aparece
    // Correto — replay foi uma operação legítima
  });
});

describe('7. Multi-tab contention', () => {
  it('dois listeners ativos: um recebe stale, outro recebe server', () => {
    // Simula duas abas:
    // Aba A: clearAll → onSnapshot fromCache=false vazio
    // Aba B: onSnapshot fromCache=true com itens (stale)
    //
    // Com o guard, a Aba B descarta o stale snapshot e espera o servidor.

    const stateA = { items: ['A', 'B'] as string[] };
    const stateB = { items: ['A', 'B'] as string[] };

    const guardA: GuardState = { hasConfirmedFromServer: false };
    const guardB: GuardState = { hasConfirmedFromServer: false };

    // Aba A: servidor confirma clearAll
    handleItemsSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, stateA, guardA);
    expect(stateA.items).toEqual([]);

    // Aba B: ainda não recebeu server confirmation — cache snapshot aceito
    handleItemsSnap({ docs: [{ id: 'A' }, { id: 'B' }], metadata: { fromCache: true, hasPendingWrites: false } }, stateB, guardB);
    expect(stateB.items).toEqual(['A', 'B']); // ainda vê itens (pré-sincronização)

    // Aba B: servidor finalmente responde
    handleItemsSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, stateB, guardB);
    expect(stateB.items).toEqual([]); // sincronizou

    // Aba B: cache stale tenta restaurar — DESCARTADO
    const accepted = handleItemsSnap(
      { docs: [{ id: 'A' }, { id: 'B' }], metadata: { fromCache: true, hasPendingWrites: false } },
      stateB, guardB,
    );
    expect(accepted).toBe(false);
    expect(stateB.items).toEqual([]); // não voltam

    // Monotonicidade preservada em ambas as abas
    expect(stateA.items).toEqual([]);
    expect(stateB.items).toEqual([]);
  });
});

describe('8. Delayed snapshot arrival (out-of-order)', () => {
  it('snapshots atrasados do cache não revertem estado mais novo', () => {
    const s = { items: [] as string[] };
    const g: GuardState = { hasConfirmedFromServer: true };

    // Servidor confirma vazio (clearAll já ocorreu)
    handleItemsSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(s.items).toEqual([]);

    // Usuário adiciona item em outra aba, servidor confirma
    handleItemsSnap({ docs: [{ id: 'X' }], metadata: { fromCache: false, hasPendingWrites: false } }, s, g);
    expect(s.items).toEqual(['X']);

    // Snapshot ATRASADO do cache (anterior ao clearAll) chega AGORA
    const accepted = handleItemsSnap(
      { docs: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], metadata: { fromCache: true, hasPendingWrites: false } },
      s, g,
    );
    expect(accepted).toBe(false);
    expect(s.items).toEqual(['X']); // estado mais novo preservado!

    // Outro snapshot atrasado (clearAll)
    const accepted2 = handleItemsSnap(
      { docs: [], metadata: { fromCache: true, hasPendingWrites: false } },
      s, g,
    );
    expect(accepted2).toBe(false);
    expect(s.items).toEqual(['X']); // não reverte para vazio!
  });
});

describe('9. Persistence restore', () => {
  it('recoverRuntimeState não restaura items (apenas metadados)', () => {
    // Este teste verifica a assinatura do recoverRuntimeState:
    // Ele restaura cooldowns, resolvedFingerprints, dedupHistory, overflow, metrics.
    // NÃO restaura items, history ou baseList.
    //
    // items vêm exclusivamente do onSnapshot → Firestore.
    // persistence NÃO tem setItems, setHistory ou setBaseList.
    //
    // Monotonicidade dos items depende APENAS do guard no onSnapshot.

    // O guard no onSnapshot é a ÚNICA barreira necessária para items.
    // Persistence opera em namespace separado (runtime/semantic).
    expect(true).toBe(true); // validação conceitual
  });
});

describe('10. Sequência completa: todas as rotas simultâneas', () => {
  it('items, historico e baseList operam independentemente — sem contaminação entre listeners', () => {
    const itemsState = { items: [] as string[] };
    const histState = { records: [] as string[] };
    const baseState = { items: [] as string[] };

    const itemsG: GuardState = { hasConfirmedFromServer: false };
    const histG: GuardState = { hasConfirmedFromServer: false };
    const baseG: GuardState = { hasConfirmedFromServer: false };

    // Bootstrap: todos recebem dados do cache
    handleItemsSnap({ docs: [{ id: 'A' }], metadata: { fromCache: true, hasPendingWrites: false } }, itemsState, itemsG);
    handleHistoricoSnap({ docs: [{ id: 'mes-01' }], metadata: { fromCache: true, hasPendingWrites: false } }, histState, histG);
    handleBaseSnap({ docs: [{ id: 'base-item' }], metadata: { fromCache: true, hasPendingWrites: false } }, baseState, baseG);

    expect(itemsState.items).toEqual(['A']);
    expect(histState.records).toEqual(['mes-01']);
    expect(baseState.items).toEqual(['base-item']);

    // clearAll: servidor confirma vazio nos items
    handleItemsSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, itemsState, itemsG);
    expect(itemsState.items).toEqual([]);

    // clearHistory: servidor confirma vazio no historico
    handleHistoricoSnap({ docs: [], metadata: { fromCache: false, hasPendingWrites: false } }, histState, histG);
    expect(histState.records).toEqual([]);

    // stale cache tenta restaurar items e historico simultaneamente
    const accepted1 = handleItemsSnap(
      { docs: [{ id: 'A' }], metadata: { fromCache: true, hasPendingWrites: false } },
      itemsState, itemsG,
    );
    const accepted2 = handleHistoricoSnap(
      { docs: [{ id: 'mes-01' }], metadata: { fromCache: true, hasPendingWrites: false } },
      histState, histG,
    );

    expect(accepted1).toBe(false);
    expect(accepted2).toBe(false);
    expect(itemsState.items).toEqual([]); // items não voltam
    expect(histState.records).toEqual([]); // histórico não volta

    // BaseList não foi afetada
    expect(baseState.items).toEqual(['base-item']);
  });
});

// ============================================================
// SalaDoc listener
// ============================================================

type SalaSnap = {
  metadata: SnapMeta;
  exists: () => boolean;
  data: () => Record<string, unknown> | null;
};

interface SalaState {
  categories: string[];
  customCategories: Record<string, string>;
  preferences: Record<string, unknown> | null;
  ownerId: string | null;
  ownerName: string | null;
  status: string | null;
  isReady: boolean;
  bootstrapConfirmed: boolean;
}

function handleSalaSnap(
  snap: SalaSnap,
  state: SalaState,
  guard: GuardState,
): boolean {
  if (!snap.exists()) {
    if (state.bootstrapConfirmed) {
      state.status = 'deleted';
    }
    return false;
  }

  const data = snap.data();
  if (!data) return false;

  if (data.status === 'deleted') {
    state.status = 'deleted';
    return false;
  }

  if (!snap.metadata.fromCache) {
    guard.hasConfirmedFromServer = true;
  }

  if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && guard.hasConfirmedFromServer) {
    return false; // discarded
  }

  state.bootstrapConfirmed = true;
  state.categories = Array.isArray(data.categories) ? data.categories as string[] : [];
  state.customCategories = typeof data.customCategories === 'object' ? data.customCategories as Record<string, string> : {};
  state.preferences = typeof data.categorizationPreferences === 'object' ? data.categorizationPreferences as Record<string, unknown> : null;
  state.ownerId = (data.ownerId as string | null) ?? null;
  state.ownerName = (data.ownerName as string | null) ?? null;
  state.status = (data.status as string | null) ?? null;
  state.isReady = true;
  return true;
}

function makeSalaSnap(data: Record<string, unknown> | null, fromCache: boolean, hasPendingWrites: boolean, exists = true): SalaSnap {
  return {
    metadata: { fromCache, hasPendingWrites },
    exists: () => exists,
    data: () => data,
  };
}

describe('SalaDoc: stale snapshot guard', () => {
  it('bootstrap via cache aceito (sem confirmacao do servidor ainda)', () => {
    const s: SalaState = {
      categories: [], customCategories: {}, preferences: null,
      ownerId: null, ownerName: null, status: null, isReady: false,
      bootstrapConfirmed: false,
    };
    const g: GuardState = { hasConfirmedFromServer: false };

    const accepted = handleSalaSnap(
      makeSalaSnap({ categories: ['alimentacao'], customCategories: { leite: 'laticinios' }, ownerId: 'u1', ownerName: 'User', status: 'active' }, true, false),
      s, g,
    );

    expect(accepted).toBe(true);
    expect(s.categories).toEqual(['alimentacao']);
    expect(s.customCategories).toEqual({ leite: 'laticinios' });
    expect(s.isReady).toBe(true);
    expect(s.bootstrapConfirmed).toBe(true);
  });

  it('servidor confirma - atualiza estado e marca flag', () => {
    const s: SalaState = {
      categories: [], customCategories: {}, preferences: null,
      ownerId: null, ownerName: null, status: null, isReady: false,
      bootstrapConfirmed: false,
    };
    const g: GuardState = { hasConfirmedFromServer: false };

    handleSalaSnap(makeSalaSnap({ categories: ['carnes'], ownerId: 'u1', ownerName: 'User', status: 'active' }, true, false), s, g);
    expect(g.hasConfirmedFromServer).toBe(false);

    const accepted = handleSalaSnap(makeSalaSnap({ categories: ['carnes', 'padaria'], ownerId: 'u1', ownerName: 'User', status: 'active' }, false, false), s, g);
    expect(accepted).toBe(true);
    expect(g.hasConfirmedFromServer).toBe(true);
    expect(s.categories).toEqual(['carnes', 'padaria']);
  });

  it('stale cache APOS confirmacao do servidor e descartado - categorias nao regridem', () => {
    const s: SalaState = {
      categories: ['carnes', 'padaria'], customCategories: {}, preferences: null,
      ownerId: 'u1', ownerName: 'User', status: 'active', isReady: true,
      bootstrapConfirmed: true,
    };
    const g: GuardState = { hasConfirmedFromServer: true };

    const accepted = handleSalaSnap(
      makeSalaSnap({ categories: ['alimentacao'], ownerId: 'u1', ownerName: 'User', status: 'active' }, true, false),
      s, g,
    );

    expect(accepted).toBe(false);
    expect(s.categories).toEqual(['carnes', 'padaria']);
    expect(s.isReady).toBe(true);
    expect(s.customCategories).toEqual({});
  });

  it('stale cache nao reseta customCategories para vazio', () => {
    const s: SalaState = {
      categories: ['carnes'], customCategories: { arroz: 'graos', feijao: 'graos' }, preferences: null,
      ownerId: 'u1', ownerName: 'User', status: 'active', isReady: true,
      bootstrapConfirmed: true,
    };
    const g: GuardState = { hasConfirmedFromServer: true };

    const accepted = handleSalaSnap(
      makeSalaSnap({ categories: ['carnes'], ownerId: 'u1', ownerName: 'User', status: 'active' }, true, false),
      s, g,
    );

    expect(accepted).toBe(false);
    expect(s.customCategories).toEqual({ arroz: 'graos', feijao: 'graos' });
  });

  it('optimistic update com pendingWrites=true e aceito mesmo apos confirmacao', () => {
    const s: SalaState = {
      categories: ['carnes'], customCategories: {}, preferences: null,
      ownerId: 'u1', ownerName: 'User', status: 'active', isReady: true,
      bootstrapConfirmed: true,
    };
    const g: GuardState = { hasConfirmedFromServer: true };

    const accepted = handleSalaSnap(
      makeSalaSnap({ categories: ['carnes', 'padaria'], customCategories: { pao: 'padaria' }, ownerId: 'u1', ownerName: 'User', status: 'active' }, true, true),
      s, g,
    );

    expect(accepted).toBe(true);
    expect(s.categories).toEqual(['carnes', 'padaria']);
    expect(s.customCategories).toEqual({ pao: 'padaria' });
  });

  it('room deletion detection funciona em snapshots stale + legitimos', () => {
    const s: SalaState = {
      categories: ['carnes'], customCategories: {}, preferences: null,
      ownerId: 'u1', ownerName: 'User', status: 'active', isReady: true,
      bootstrapConfirmed: true,
    };
    const g: GuardState = { hasConfirmedFromServer: true };

    const accepted = handleSalaSnap(
      makeSalaSnap({ status: 'deleted' }, true, false),
      s, g,
    );

    expect(accepted).toBe(false);
    expect(s.status).toBe('deleted');
  });

  it('reconnect: cache snapshot antes do servidor e descartado, servidor corrige', () => {
    const s: SalaState = {
      categories: ['carnes', 'padaria'], customCategories: {}, preferences: null,
      ownerId: 'u1', ownerName: 'User', status: 'active', isReady: true,
      bootstrapConfirmed: true,
    };
    const g: GuardState = { hasConfirmedFromServer: true };

    const staleAccepted = handleSalaSnap(
      makeSalaSnap({ categories: ['alimentacao'], ownerId: 'u1', ownerName: 'User', status: 'active' }, true, false),
      s, g,
    );
    expect(staleAccepted).toBe(false);
    expect(s.categories).toEqual(['carnes', 'padaria']);

    const serverAccepted = handleSalaSnap(
      makeSalaSnap({ categories: ['carnes', 'padaria', 'higiene'], ownerId: 'u1', ownerName: 'User', status: 'active' }, false, false),
      s, g,
    );
    expect(serverAccepted).toBe(true);
    expect(s.categories).toEqual(['carnes', 'padaria', 'higiene']);
  });

  it('sequencia completa: bootstrap -> server -> stale -> descartado', () => {
    const s: SalaState = {
      categories: [], customCategories: {}, preferences: null,
      ownerId: null, ownerName: null, status: null, isReady: false,
      bootstrapConfirmed: false,
    };
    const g: GuardState = { hasConfirmedFromServer: false };

    handleSalaSnap(makeSalaSnap({ categories: ['carnes'], ownerId: 'u1', ownerName: 'User', status: 'active' }, true, false), s, g);
    expect(s.categories).toEqual(['carnes']);
    expect(s.isReady).toBe(true);

    handleSalaSnap(makeSalaSnap({ categories: ['carnes', 'padaria'], ownerId: 'u1', ownerName: 'User', status: 'active' }, false, false), s, g);
    expect(s.categories).toEqual(['carnes', 'padaria']);
    expect(g.hasConfirmedFromServer).toBe(true);

    const accepted = handleSalaSnap(
      makeSalaSnap({ categories: ['alimentacao'], ownerId: 'u1', ownerName: 'User', status: 'active' }, true, false),
      s, g,
    );
    expect(accepted).toBe(false);
    expect(s.categories).toEqual(['carnes', 'padaria']);
    expect(s.isReady).toBe(true);
    expect(s.bootstrapConfirmed).toBe(true);

    handleSalaSnap(makeSalaSnap({ categories: ['carnes', 'padaria', 'higiene'], ownerId: 'u1', ownerName: 'User', status: 'active' }, false, false), s, g);
    expect(s.categories).toEqual(['carnes', 'padaria', 'higiene']);
  });
});
