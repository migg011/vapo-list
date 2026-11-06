/**
 * Fluxo 2 — Mutações encadeadas em item recém-criado, OFFLINE.
 *
 * Cenário: usuário cria item (ID determinístico gerado no cliente), marca como
 * comprado, edita o preço e deleta — TUDO antes da reconexão. O replay deve
 * processar a cadeia em ordem estrita, sem falhas de "document not found" e
 * sem ressuscitar o item (o deleteDoc faz coalescer as mutações anteriores).
 *
 * Mocks restritos à fronteira Firestore; fila/escreverNoFirestore/reconciliacao são REAIS.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { DocumentReference } from "firebase/firestore";

const mockConnectionState = vi.hoisted(() => ({
  estaOnline: false,
  firestoreReachable: false,
  lastOnlineAt: null as number | null,
  lastOfflineAt: null as number | null,
  lastProbeAt: null as number | null,
  probeLatencyMs: null as number | null,
}));

const mockDocs = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock("@/biblioteca/firebase", () => ({ db: "db-mock" }));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  getDoc: vi.fn(async (ref: { path: string }) => ({
    exists: () => mockDocs.has(ref.path),
    data: () => mockDocs.get(ref.path) ?? null,
  })),
  updateDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>) => {
    const existing = mockDocs.get(ref.path) ?? {};
    mockDocs.set(ref.path, { ...existing, ...data });
  }),
  setDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
    if (opts?.merge) {
      const existing = mockDocs.get(ref.path) ?? {};
      mockDocs.set(ref.path, { ...existing, ...data });
    } else {
      mockDocs.set(ref.path, data);
    }
  }),
  deleteDoc: vi.fn(async (ref: { path: string }) => {
    mockDocs.delete(ref.path);
  }),
  writeBatch: vi.fn(() => ({
    _ops: [] as Array<{ type: string; ref: { path: string }; data?: Record<string, unknown> }>,
    set(ref: { path: string }, data: Record<string, unknown>) { this._ops.push({ type: "set", ref, data }); },
    update(ref: { path: string }, data: Record<string, unknown>) { this._ops.push({ type: "update", ref, data }); },
    delete(ref: { path: string }) { this._ops.push({ type: "delete", ref }); },
    commit: vi.fn(async function (this: { _ops: Array<{ type: string; ref: { path: string }; data?: Record<string, unknown> }> }) {
      for (const op of this._ops) {
        if (op.type === "set") mockDocs.set(op.ref.path, op.data!);
        else if (op.type === "update") {
          const ex = mockDocs.get(op.ref.path) ?? {};
          mockDocs.set(op.ref.path, { ...ex, ...op.data });
        } else if (op.type === "delete") mockDocs.delete(op.ref.path);
      }
    }),
  })),
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000), nanoseconds: 0 }),
    now: () => ({ toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 }),
  },
}));

vi.mock("@/servicos/foraLinha/conexao", () => ({
  obterEstadoDaConexao: () => ({ ...mockConnectionState }),
  aoMudarDeConexao: vi.fn(() => () => {}),
}));

import { escreverNoFirestore, getActiveWriteCount, onWriteStateChanged } from "@/servicos/foraLinha/escritaNoFirestore";
import { desenfileirarProxima, concluirEscrita, obterQuantidadeDePendentes } from "@/servicos/foraLinha/fila";
import { detectarEReconciliar, definirEstadoDeSincronizacao, limparEstadoDeSincronizacao } from "@/servicos/foraLinha/reconciliacao";

const LIST_ID = "LISTA-1";
const ITEM_ID = "deterministic-client-id"; // Firestore auto-ID gerado no cliente
const ITEM_PATH = `salas/${LIST_ID}/items/${ITEM_ID}`;

function setOnline(): void {
  mockConnectionState.estaOnline = true;
  mockConnectionState.firestoreReachable = true;
  mockConnectionState.lastOnlineAt = Date.now();
}

function setOffline(): void {
  mockConnectionState.estaOnline = false;
  mockConnectionState.firestoreReachable = false;
  mockConnectionState.lastOfflineAt = Date.now();
}

async function flushReplay(): Promise<void> {
  while (true) {
    const op = await desenfileirarProxima();
    if (!op) break;
    const rawData = op.data as Record<string, unknown> | undefined;
    const fields = rawData ? Object.keys(rawData) : [];
    const queuedAv = rawData?.authorityVersion as number | undefined;
    const result = await detectarEReconciliar(op.path, op.createdAt, fields, op.operation === "deleteDoc", queuedAv);
    if (result.action === "skip") {
      definirEstadoDeSincronizacao(op.path, "reconciled");
      await concluirEscrita(op.id);
      continue;
    }
    const data = rawData ?? {};
    if (op.operation === "updateDoc") {
      (await import("firebase/firestore")).updateDoc({ path: op.path } as unknown as DocumentReference, data as Record<string, unknown>);
    } else if (op.operation === "setDoc") {
      (await import("firebase/firestore")).setDoc({ path: op.path } as unknown as DocumentReference, data as Record<string, unknown>, { merge: true });
    } else if (op.operation === "deleteDoc") {
      (await import("firebase/firestore")).deleteDoc({ path: op.path } as unknown as DocumentReference);
    }
    await concluirEscrita(op.id);
  }
}

describe("Fluxo 2 — mutações encadeadas offline com ID determinístico", () => {
  beforeEach(() => {
    setOffline();
    mockDocs.clear();
    limparEstadoDeSincronizacao(ITEM_PATH);
    vi.clearAllMocks();
  });

  afterEach(async () => {
    while (await desenfileirarProxima()) { /* drena a fila residual */ }
  });

  it('não reproduz uma criação já confirmada sobre as edições seguintes', async () => {
    setOnline();
    const criarNoServidor = vi.fn(async () => {
      mockDocs.set(ITEM_PATH, { name: 'Arroz', qty: 1, status: 'pending' });
    });
    const comprarNoServidor = vi.fn(async () => {
      mockDocs.set(ITEM_PATH, { name: 'Arroz', qty: 1, status: 'bought', price: 12.5, totalPrice: 12.5 });
    });

    await expect(escreverNoFirestore({
      caminho: ITEM_PATH, operacao: 'setDoc',
      dados: { name: 'Arroz', qty: 1, status: 'pending' }, escritaDireta: criarNoServidor,
    })).resolves.toEqual({ kind: 'direct' });
    await expect(escreverNoFirestore({
      caminho: ITEM_PATH, operacao: 'updateDoc',
      dados: { status: 'bought', price: 12.5, totalPrice: 12.5 }, escritaDireta: comprarNoServidor,
    })).resolves.toEqual({ kind: 'direct' });

    expect(await obterQuantidadeDePendentes()).toBe(0);
    await flushReplay();
    expect(mockDocs.get(ITEM_PATH)).toMatchObject({ status: 'bought', price: 12.5, totalPrice: 12.5 });
    expect(criarNoServidor).toHaveBeenCalledTimes(1);
    expect(comprarNoServidor).toHaveBeenCalledTimes(1);
  });

  it("add → alternarComprado → atualizarPreco → delete: replay em ordem, sem document-not-found", async () => {
    // (1) Criar item offline — ID determinístico, MESMO id em todas as mutações.
    const created = await escreverNoFirestore({
      caminho: ITEM_PATH,
      operacao: "setDoc",
      dados: { name: "Arroz", qty: 1, categoryId: "mercado", status: "pending", editVersion: 0, authorityVersion: 1 },
      escritaDireta: () => Promise.resolve(),
    });
    expect(created.kind).toBe("queued");

    // (2) Marcar como comprado (sem esperar o servidor).
    await escreverNoFirestore({
      caminho: ITEM_PATH,
      operacao: "updateDoc",
      dados: { status: "bought", editVersion: 1, authorityVersion: 2 },
      escritaDireta: () => Promise.resolve(),
    });

    // (3) Editar preço.
    await escreverNoFirestore({
      caminho: ITEM_PATH,
      operacao: "updateDoc",
      dados: { price: 12, totalPrice: 12, editVersion: 2, authorityVersion: 3 },
      escritaDireta: () => Promise.resolve(),
    });

    // (4) Deletar.
    await escreverNoFirestore({
      caminho: ITEM_PATH,
      operacao: "deleteDoc",
      dados: null,
      escritaDireta: () => Promise.resolve(),
    });

    // Coalescência: o deleteDoc remove as mutações anteriores no mesmo caminho.
    expect(await obterQuantidadeDePendentes()).toBe(1);

    // Reconexão + replay.
    setOnline();
    await flushReplay();

    // Item deletado definitivamente — nenhuma mutação parcial ressuscitou o documento.
    expect(mockDocs.has(ITEM_PATH)).toBe(false);
    expect(await obterQuantidadeDePendentes()).toBe(0);
  });

  it("add → toggle → atualizarPreco (sem delete): estado final converge com os campos da última mutação", async () => {
    await escreverNoFirestore({
      caminho: ITEM_PATH,
      operacao: "setDoc",
      dados: { name: "Leite", qty: 1, status: "pending", editVersion: 0, authorityVersion: 1 },
      escritaDireta: () => Promise.resolve(),
    });
    await escreverNoFirestore({
      caminho: ITEM_PATH,
      operacao: "updateDoc",
      dados: { status: "bought", editVersion: 1, authorityVersion: 2 },
      escritaDireta: () => Promise.resolve(),
    });
    await escreverNoFirestore({
      caminho: ITEM_PATH,
      operacao: "updateDoc",
      dados: { price: 6.5, totalPrice: 6.5, editVersion: 2, authorityVersion: 3 },
      escritaDireta: () => Promise.resolve(),
    });

    setOnline();
    await flushReplay();

    const doc = mockDocs.get(ITEM_PATH)!;
    expect(doc.status).toBe("bought");
    expect(doc.price).toBe(6.5);
    expect(doc.totalPrice).toBe(6.5);
    expect(doc.editVersion).toBe(2);
    expect(doc.name).toBe("Leite");
    expect(await obterQuantidadeDePendentes()).toBe(0);
  });
});


it('acompanha a gravação direta até a confirmação e protege a saída nesse intervalo', async () => {
  setOnline();
  let confirmWrite: () => void = () => {};
  const pending = new Promise<void>((resolve) => { confirmWrite = resolve; });
  const counts: number[] = [];
  const unsubscribe = onWriteStateChanged(() => counts.push(getActiveWriteCount()));
  try {
    const saving = escreverNoFirestore({ caminho: ITEM_PATH, operacao: 'setDoc', dados: {}, escritaDireta: () => pending });
    expect(getActiveWriteCount()).toBe(1);
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    confirmWrite();
    await saving;
    expect(counts).toEqual([1, 0]);
    expect(getActiveWriteCount()).toBe(0);
    const confirmed = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(confirmed);
    expect(confirmed.defaultPrevented).toBe(false);
  } finally {
    unsubscribe();
  }
});


it.each(['permission-denied', 'unauthenticated', 'invalid-argument', 'not-found'])('não enfileira novamente uma recusa definitiva (%s)', async (code) => {
  setOnline();
  const before = await obterQuantidadeDePendentes();
  const result = await escreverNoFirestore({
    caminho: ITEM_PATH, operacao: 'setDoc', dados: {},
    escritaDireta: async () => { throw Object.assign(new Error('Recusa simulada'), { code }); },
  });
  expect(result.kind).toBe('error');
  expect(await obterQuantidadeDePendentes()).toBe(before);
  expect(getActiveWriteCount()).toBe(0);
});

it('um observador com falha não impede a gravação nem deixa o contador travado', async () => {
  setOnline();
  const stop = onWriteStateChanged(() => { throw new Error('Observador indisponível'); });
  const write = vi.fn(async () => {});
  try {
    await expect(escreverNoFirestore({ caminho: ITEM_PATH, operacao: 'setDoc', dados: {}, escritaDireta: write })).resolves.toEqual({ kind: 'direct' });
    expect(write).toHaveBeenCalledOnce();
    expect(getActiveWriteCount()).toBe(0);
  } finally { stop(); }
});
