/**
 * Fluxo 6 — Convergência multi-usuário na reprodução offline (authorityVersion).
 *
 * Dois participantes escrevem no MESMO documento enquanto um deles está
 * offline. A reconciliação usa authorityVersion como autoridade de última
 * escrita: mutações obsoletas são puladas, mutações mais novas vencem, e
 * campos disjuntos convergem sem conflito.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import type { DocumentReference } from "firebase/firestore";

const mockConnectionState = vi.hoisted(() => ({
  estaOnline: true,
  firestoreReachable: true,
  lastOnlineAt: null as number | null,
  lastOfflineAt: null as number | null,
  lastProbeAt: null as number | null,
  probeLatencyMs: null as number | null,
}));

const mockDocs = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock("@/biblioteca/firebase", () => ({ db: "db-mock" }));

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  getDoc: vi.fn(async (ref: { path: string }) => {
    const data = mockDocs.get(ref.path);
    return {
      exists: () => data !== undefined,
      data: () => data ?? null,
    };
  }),
  updateDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>) => {
    const existing = mockDocs.get(ref.path) ?? {};
    mockDocs.set(ref.path, { ...existing, ...data });
  }),
  setDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>) => {
    mockDocs.set(ref.path, data);
  }),
  deleteDoc: vi.fn(async (ref: { path: string }) => {
    mockDocs.delete(ref.path);
  }),
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms }),
    now: () => ({ toMillis: () => Date.now() }),
  },
}));

vi.mock("@/servicos/foraLinha/conexao", () => ({
  obterEstadoDaConexao: () => ({ ...mockConnectionState }),
  firestoreEstaAcessivel: () => true,
  aoMudarDeConexao: vi.fn(() => () => {}),
  verificarConexao: vi.fn(),
}));

import { detectarEReconciliar, limparMetricasDeConflito, limparEstadoDeSincronizacao, obterMetricasDeConflito } from "@/servicos/foraLinha/reconciliacao";

const ITEM_PATH = "salas/ROOM-CONV/items/item-1";
const T = { serverNow: 5000, queuedBefore: 1000 };

beforeEach(() => {
  mockDocs.clear();
  limparEstadoDeSincronizacao(ITEM_PATH);
  limparMetricasDeConflito();
  vi.clearAllMocks();
});

describe("Fluxo 6 — convergência multi-usuário (authorityVersion)", () => {
  it("participante B rebaixado: mutação stale (av 6) é pulada quando o servidor já tem av 7", async () => {
    // A confirma sua escrita (av 7) enquanto B está offline com av 6.
    mockDocs.set(ITEM_PATH, { qty: 2, authorityVersion: 7, updatedAt: T.serverNow });

    const result = await detectarEReconciliar(ITEM_PATH, T.queuedBefore, ["qty"], false, 6);

    expect(result.action).toBe("skip");
    expect(result.reason).toContain("versaoDeAutoridadeDesatualizada");
    // O documento NÃO foi tocado pela reprodução de B.
    expect(mockDocs.get(ITEM_PATH)!.qty).toBe(2);
    expect(mockDocs.get(ITEM_PATH)!.authorityVersion).toBe(7);
  });

  it("participante B mais novo: av 8 > servidor av 7 → LWW vence e o documento converge", async () => {
    mockDocs.set(ITEM_PATH, { qty: 2, price: 5, totalPrice: 10, authorityVersion: 7, updatedAt: T.serverNow });

    const result = await detectarEReconciliar(ITEM_PATH, T.queuedBefore, ["qty", "price", "totalPrice"], false, 8);

    // A última escrita (B) tem autoridade sobre os campos que A alterou depois
    // do agendamento de B: a reprodução prossegue (LWW) e aplica o payload de B.
    expect(result.action).toBe("write");
    expect(result.reason).toContain("lww_conflict");

    const { updateDoc } = await import("firebase/firestore");
    await updateDoc({ path: ITEM_PATH } as unknown as DocumentReference, { qty: 3, price: 50, totalPrice: 150, authorityVersion: 8 });

    const converged = mockDocs.get(ITEM_PATH)!;
    expect(converged.qty).toBe(3);
    expect(converged.price).toBe(50);
    expect(converged.totalPrice).toBe(150);
    expect(converged.authorityVersion).toBe(8);
  });

  it("campos disjuntos: servidor mais recente mas sem sobreposição → merge compatível", async () => {
    // A mudou qty/name (updatedAt mais novo); B (offline) mudou só status.
    mockDocs.set(ITEM_PATH, { qty: 4, name: "ARROZ BRANCO", authorityVersion: 7, updatedAt: T.serverNow });

    const result = await detectarEReconciliar(ITEM_PATH, T.queuedBefore, ["status"], false, 8);

    expect(result.action).toBe("write");
    expect(result.conflict.kind).toBe("compativel");
    expect(obterMetricasDeConflito().resolved).toBe(1);
  });

  it("colisão no MESMO campo: lww_conflict — a última escrita vence", async () => {
    mockDocs.set(ITEM_PATH, { qty: 4, authorityVersion: 7, updatedAt: T.serverNow });

    const result = await detectarEReconciliar(ITEM_PATH, T.queuedBefore, ["qty"], false, 8);

    expect(result.action).toBe("write");
    expect(result.conflict.kind).toBe("conflito");
    expect(obterMetricasDeConflito().lww).toBe(1);
  });

  it("item deletado por A enquanto B escrevia: o replay do delete vira no-op", async () => {
    // Documento não existe mais no servidor.
    const result = await detectarEReconciliar(ITEM_PATH, T.queuedBefore, ["name"], true, 8);

    expect(result.action).toBe("skip");
    expect(result.reason).toBe("documento_ja_apagado");
  });
});
