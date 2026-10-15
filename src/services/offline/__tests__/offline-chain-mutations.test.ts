/**
 * Fluxo 2 — Mutações encadeadas em item recém-criado, OFFLINE.
 *
 * Cenário: usuário cria item (ID determinístico gerado no cliente), marca como
 * comprado, edita o preço e deleta — TUDO antes da reconexão. O replay deve
 * processar a cadeia em ordem estrita, sem falhas de "document not found" e
 * sem ressuscitar o item (deleteDoc coalesce as mutações anteriores).
 *
 * Mocks restritos à fronteira Firestore; queue/writeThrough/reconciliation são REAIS.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { DocumentReference } from "firebase/firestore";

const mockConnectionState = vi.hoisted(() => ({
  isOnline: false,
  firestoreReachable: false,
  lastOnlineAt: null as number | null,
  lastOfflineAt: null as number | null,
  lastProbeAt: null as number | null,
  probeLatencyMs: null as number | null,
}));

const mockDocs = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock("@/lib/firebase", () => ({ db: "db-mock" }));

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

vi.mock("@/services/offline/connection", () => ({
  getConnectionState: () => ({ ...mockConnectionState }),
  isFirestoreReachable: () => mockConnectionState.isOnline && mockConnectionState.firestoreReachable,
  onConnectionChange: vi.fn(() => () => {}),
  probeConnection: vi.fn(),
}));

import { writeThrough } from "@/services/offline/writeThrough";
import { dequeueNext, completeWrite, getPendingCount } from "@/services/offline/queue";
import { detectAndReconcile, setSyncState, clearSyncState } from "@/services/offline/reconciliation";

const LIST_ID = "LISTA-1";
const ITEM_ID = "deterministic-client-id"; // Firestore auto-ID gerado no cliente
const ITEM_PATH = `salas/${LIST_ID}/items/${ITEM_ID}`;

function setOnline(): void {
  mockConnectionState.isOnline = true;
  mockConnectionState.firestoreReachable = true;
  mockConnectionState.lastOnlineAt = Date.now();
}

function setOffline(): void {
  mockConnectionState.isOnline = false;
  mockConnectionState.firestoreReachable = false;
  mockConnectionState.lastOfflineAt = Date.now();
}

async function flushReplay(): Promise<void> {
  while (true) {
    const op = await dequeueNext();
    if (!op) break;
    const rawData = op.data as Record<string, unknown> | undefined;
    const fields = rawData ? Object.keys(rawData) : [];
    const queuedAv = rawData?.authorityVersion as number | undefined;
    const result = await detectAndReconcile(op.path, op.createdAt, fields, op.operation === "deleteDoc", queuedAv);
    if (result.action === "skip") {
      setSyncState(op.path, "reconciled");
      await completeWrite(op.id);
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
    await completeWrite(op.id);
  }
}

describe("Fluxo 2 — mutações encadeadas offline com ID determinístico", () => {
  beforeEach(() => {
    setOffline();
    mockDocs.clear();
    clearSyncState(ITEM_PATH);
    vi.clearAllMocks();
  });

  afterEach(async () => {
    while (await dequeueNext()) { /* drena a fila residual */ }
  });

  it("add → toggleBought → updatePrice → delete: replay em ordem, sem document-not-found", async () => {
    // (1) Criar item offline — ID determinístico, MESMO id em todas as mutações.
    const created = await writeThrough(
      ITEM_PATH,
      "setDoc",
      { name: "Arroz", qty: 1, categoryId: "mercado", status: "pending", editVersion: 0, authorityVersion: 1 },
      () => Promise.resolve(),
    );
    expect(created.kind).toBe("queued");

    // (2) Marcar como comprado (sem esperar o servidor).
    await writeThrough(
      ITEM_PATH,
      "updateDoc",
      { status: "bought", editVersion: 1, authorityVersion: 2 },
      () => Promise.resolve(),
    );

    // (3) Editar preço.
    await writeThrough(
      ITEM_PATH,
      "updateDoc",
      { price: 12, totalPrice: 12, editVersion: 2, authorityVersion: 3 },
      () => Promise.resolve(),
    );

    // (4) Deletar.
    await writeThrough(
      ITEM_PATH,
      "deleteDoc",
      null,
      () => Promise.resolve(),
    );

    // Coalescência: deleteDoc remove as mutações anteriores no mesmo path.
    expect(await getPendingCount()).toBe(1);

    // Reconexão + replay.
    setOnline();
    await flushReplay();

    // Item deletado definitivamente — nenhuma mutação parcial ressuscitou o doc.
    expect(mockDocs.has(ITEM_PATH)).toBe(false);
    expect(await getPendingCount()).toBe(0);
  });

  it("add → toggle → updatePrice (sem delete): estado final converge com os campos da última mutação", async () => {
    await writeThrough(ITEM_PATH, "setDoc", { name: "Leite", qty: 1, status: "pending", editVersion: 0, authorityVersion: 1 }, () => Promise.resolve());
    await writeThrough(ITEM_PATH, "updateDoc", { status: "bought", editVersion: 1, authorityVersion: 2 }, () => Promise.resolve());
    await writeThrough(ITEM_PATH, "updateDoc", { price: 6.5, totalPrice: 6.5, editVersion: 2, authorityVersion: 3 }, () => Promise.resolve());

    setOnline();
    await flushReplay();

    const doc = mockDocs.get(ITEM_PATH)!;
    expect(doc.status).toBe("bought");
    expect(doc.price).toBe(6.5);
    expect(doc.totalPrice).toBe(6.5);
    expect(doc.editVersion).toBe(2);
    expect(doc.name).toBe("Leite");
    expect(await getPendingCount()).toBe(0);
  });
});
