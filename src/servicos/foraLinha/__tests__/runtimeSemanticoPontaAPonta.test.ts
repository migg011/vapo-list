/**
 * ÚNICO teste que percorre simultaneamente os 8 módulos do pipeline causal:
 *
 *   escreverNoFirestore → Fila Offline → Reprodução → Reconciliação
 *   → Observador do Dicionário → Retorno Semântico → Guarda de Autoridade → Sincronização com o Firestore
 *
 * NENHUM outro teste na base cobre todos simultaneamente.
 * Mocks restritos à fronteira Firestore (firebase/firestore + @/biblioteca/firebase + conexao);
 * TODO o resto (escreverNoFirestore, fila, reproducao, reconciliacao, dicionario,
 * writeback, semanticGuard, causalPatch) é implementação real.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Item } from "@/tipos";
import type { EntradaDoDicionarioSemantico } from "@/servicos/semantico/tipos";

// ===== Mocks — APENAS na fronteira Firestore + Conexão =====

const mockConnectionState = vi.hoisted(() => ({
  estaOnline: false,
  firestoreReachable: false,
  lastOnlineAt: null as number | null,
  lastOfflineAt: null as number | null,
  lastProbeAt: null as number | null,
  probeLatencyMs: null as number | null,
}));

const mockDocs = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock("@/biblioteca/firebase", () => ({
  db: "db-mock",
  // O gravador pede `obterFirestore` desde 2aa4a07; sem ele a escrita direta
  // estourava TypeError dentro da maquina de escrita e o teste foi skipado
  // na epoca em vez de terminar o mock (violacao do §8.16, revertida junto
  // com esta correcao).
  obterFirestore: () => ({}),
}));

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
    fromMillis: (ms: number) => ({
      toMillis: () => ms,
      seconds: Math.floor(ms / 1000),
      nanoseconds: (ms % 1000) * 1e6,
    }),
    now: () => ({
      toMillis: () => Date.now(),
      seconds: Math.floor(Date.now() / 1000),
      nanoseconds: 0,
    }),
  },
}));

vi.mock("@/servicos/foraLinha/conexao", () => ({
  obterEstadoDaConexao: () => ({ ...mockConnectionState }),
  firestoreEstaAcessivel: () => mockConnectionState.estaOnline && mockConnectionState.firestoreReachable,
  aoMudarDeConexao: vi.fn(() => () => {}),
  verificarConexao: vi.fn(),
}));

// ===== Importações REAIS (tudo que não é Firebase) =====

import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import { enfileirarEscrita, desenfileirarProxima, concluirEscrita, obterQuantidadeDePendentes } from "@/servicos/foraLinha/fila";
import { detectarEReconciliar, limparMetricasDeConflito, limparEstadoDeSincronizacao, definirEstadoDeSincronizacao } from "@/servicos/foraLinha/reconciliacao";
import { iniciarAgendadorDeReproducao, pararAgendadorDeReproducao, aReproducaoEstaRodando } from "@/servicos/foraLinha/reproducao";
import { reiniciarBandeirasOffline, definirBandeiraOffline } from "@/servicos/foraLinha/bandeirasDeFuncionalidade";
import {
  aoAtualizarDicionario,
  registrarAPartirDoBruto,
  limparDicionario,
  limparObservadores,
} from "@/servicos/semantico/dicionario";
import { enriquecerItemDoDicionario } from "@/servicos/semantico/gravacaoDeRetorno";
import { aplicarEnriquecimentoSemanticoSeguro, criarContextoSemantico } from "@/servicos/financeiro/guardaSemantica";

// ===== Auxiliares =====

const LIST_ID = "e2e-list";
const ITEM_PATH = `salas/${LIST_ID}/items/item-1`;

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-1",
    name: "LEITE INTEGRAL 1L",
    categoryId: "default",
    qty: 3,
    price: 5.5,
    totalPrice: 16.5,
    status: "pending",
    createdAt: 1000,
    authorityVersion: 0,
    semanticVersion: 0,
    ...overrides,
  };
}

function makeEntry(overrides: Partial<EntradaDoDicionarioSemantico> = {}): EntradaDoDicionarioSemantico {
  return {
    canonicalFingerprint: "fp-leite-integral-1l",
    canonicalName: "LEITE INTEGRAL 1L",
    displayName: "Leite Integral 1L",
    categoryId: "laticinios",
    categoryLabel: "Laticínios",
    source: "heuristic",
    confidence: { level: "medium", score: 0.6 },
    reviewed: false,
    normalizerVersion: "1.0.0",
    updatedAt: Date.now(),
    ...overrides,
  };
}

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

/** Simula o que a reprodução faz: desenfileirar → reconciliar → gravar → concluir */
async function flushReplay(): Promise<void> {
  while (true) {
    const op = await desenfileirarProxima();
    if (!op) break;
    const rawData = op.data as Record<string, unknown> | undefined;
    const fields = rawData ? Object.keys(rawData) : [];
    const queuedAv = rawData?.authorityVersion as number | undefined;
    const result = await detectarEReconciliar(
      op.path,
      op.createdAt,
      fields,
      op.operation === "deleteDoc",
      queuedAv,
    );
    if (result.action === "skip") {
      definirEstadoDeSincronizacao(op.path, "reconciled");
      await concluirEscrita(op.id);
      continue;
    }
    const data = rawData ?? {};
    if (op.operation === "updateDoc") {
      (await import("firebase/firestore")).updateDoc({ path: op.path } as unknown as import("firebase/firestore").DocumentReference, data as Record<string, unknown>);
    } else if (op.operation === "setDoc") {
      (await import("firebase/firestore")).setDoc({ path: op.path } as unknown as import("firebase/firestore").DocumentReference, data as Record<string, unknown>, { merge: true });
    } else if (op.operation === "deleteDoc") {
      (await import("firebase/firestore")).deleteDoc({ path: op.path } as unknown as import("firebase/firestore").DocumentReference);
    }
    await concluirEscrita(op.id);
  }
}

// =====================================================================
// SUITE E2E
// =====================================================================

describe("semantic-runtime-e2e", () => {
  beforeEach(() => {
    reiniciarBandeirasOffline();
    limparMetricasDeConflito();
    limparEstadoDeSincronizacao(ITEM_PATH);
    limparDicionario();
    limparObservadores();
    setOffline();
    mockDocs.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    pararAgendadorDeReproducao();
  });

  // ================================================================
  // 1 — Pipeline completo: escreverNoFirestore → Fila → Reprodução → Reconciliação
  //     → Observador do Dicionário → Retorno → Guarda de Autoridade → Firestore
  // ================================================================
  it("1: pipeline completo — item offline, replay, enriquecimento, campos financeiros protegidos", async () => {
    // Evita a coalescência de escritas (o updateDoc removeria a escrita do item da fila)
    definirBandeiraOffline("HABILITAR_COALESCING_DE_ESCRITAS", false);

    // totalPrice divergente de qty x price (NAO financeiramente resolvido):
    // a regra de monotonia financeira nao bloqueia o enrichment semântico
    const item = makeItem({ qty: 3, price: 5.5, totalPrice: 15.5 });

    // -- (1) Criar item local + (2) Enfileirar write offline --
    const itemPayload = {
      name: "LEITE INTEGRAL 1L",
      qty: 3,
      price: 5.5,
      totalPrice: 15.5,
      categoryId: "default",
      status: "pending",
      authorityVersion: 1,
      semanticVersion: 1,
      createdAt: Date.now(),
    };
    const writeResult = await escreverNoFirestore({
      caminho: ITEM_PATH,
      operacao: "updateDoc",
      dados: itemPayload,
      escritaDireta: () => Promise.resolve(),
    });
    expect(writeResult.kind).toBe("queued");
    expect(await obterQuantidadeDePendentes()).toBe(1);

    // -- (6+7) Item entra no Dicionário + Observador dispara + (8) Retorno --
    let enrichmentApplied = false;
    const unsubObs = aoAtualizarDicionario((entry) => {
      enriquecerItemDoDicionario(item, entry, LIST_ID).then((r) => {
        if (r.applied) enrichmentApplied = true;
      });
    });

    registrarAPartirDoBruto("LEITE INTEGRAL 1L", "laticinios", "Laticínios");

    await vi.waitFor(async () => {
      expect(await obterQuantidadeDePendentes()).toBe(2);
    });
    expect(enrichmentApplied).toBe(true);

    // -- (3) Simular reconnect + (4) Replay processa fila --
    setOnline();
    await flushReplay();

    // -- (5+9+10) Reconciliação + Guarda de Autoridade + Snapshot persistido --
    const doc = mockDocs.get(ITEM_PATH);
    expect(doc).toBeDefined();

    // qty/price/totalPrice NÃO mudaram (authority guard + enrichment só toca campos semânticos)
    expect(doc!.qty).toBe(3);
    expect(doc!.price).toBe(5.5);
    expect(doc!.totalPrice).toBe(15.5);

    // Enrichment foi aplicado nos campos semânticos
    expect(doc!.canonicalName).toBe("LEITE INTEGRAL 1L");
    expect(doc!.categoryId).toBe("laticinios");
    expect(doc!.categoryLabel).toBe("Laticínios");

    // Campos financeiros NUNCA foram escritos pelo enrichment
    expect(doc!.rawPrices).toBeUndefined();
    expect(doc!.financialConfidence).toBeUndefined();
    expect(doc!.financialIntegrity).toBeUndefined();

    // Versões monotônicas
    expect((doc!.authorityVersion as number) ?? 0).toBeGreaterThanOrEqual(1);
    expect((doc!.semanticVersion as number) ?? 0).toBeGreaterThanOrEqual(1);

    unsubObs();
  });

  // ================================================================
  // 2 — Stale enrichment descartado pelo semanticVersion guard
  // ================================================================
  it("2: aplicarEnriquecimentoSemanticoSeguro rejeita stale enrichment (semanticVersion avançou)", () => {
    const item = makeItem({ semanticVersion: 5 });
    const context = criarContextoSemantico(item);

    const advancedItem = { ...item, semanticVersion: 6 };
    const entry = makeEntry();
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

    const result = aplicarEnriquecimentoSemanticoSeguro(advancedItem, enrichment as import("../../financeiro/guardaSemantica").DadosDeEnriquecimento, context);
    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain("stale");
  });

  // ================================================================
  // 3 — Replay não sobrescreve estado mais novo (authorityVersion)
  // ================================================================
  it("3: detectAndReconcile rejeita replay com authorityVersion obsoleto", async () => {
    setOnline();
    mockDocs.set(ITEM_PATH, {
      name: "LEITE INTEGRAL 1L",
      qty: 3,
      authorityVersion: 5,
      updatedAt: { toMillis: () => 200 },
    });

    const result = await detectarEReconciliar(ITEM_PATH, 50, ["qty"], false, 3);
    expect(result.action).toBe("skip");
    expect(result.reason).toContain("versaoDeAutoridadeDesatualizada");
    expect(result.reason).toContain("enfileirada=3<=servidor=5");
  });

  // ================================================================
  // 4 — Item deletado não pode ser ressuscitado
  // ================================================================
  it("4: delete em item já deletado → pula (sem ressuscitar)", async () => {
    setOnline();
    const result = await detectarEReconciliar(ITEM_PATH, 50, [], true);
    expect(result.action).toBe("skip");
    expect(result.reason).toBe("documento_ja_apagado");
  });

  // ================================================================
  // 5 — authorityVersion monotônico após replay sequencial
  // ================================================================
  it("5: authorityVersion permanece monotônico após replay sequencial", async () => {
    setOffline();
    await enfileirarEscrita(ITEM_PATH, "updateDoc", {
      name: "LEITE INTEGRAL 1L",
      qty: 5,
      authorityVersion: 2,
    });
    await enfileirarEscrita(ITEM_PATH, "updateDoc", {
      name: "LEITE INTEGRAL 1L",
      price: 6,
      authorityVersion: 3,
    });

    setOnline();
    await flushReplay();

    const doc = mockDocs.get(ITEM_PATH);
    expect(doc!.authorityVersion).toBe(3);
  });

  // ================================================================
  // 6 — aplicarEnriquecimentoSemanticoSeguro bloqueia campos financeiros
  // ================================================================
  it("6: aplicarEnriquecimentoSemanticoSeguro rejeita enrichment que contém qty/price", () => {
    // Item financeiramente NÃO resolvido: o bloqueio ocorre na checagem
    // de campos financeiros (não na regra de monotonia)
    const item = makeItem({ totalPrice: 15.5 });
    const context = criarContextoSemantico(item);
    const enrichment: Record<string, unknown> = {
      canonicalFingerprint: "fp",
      canonicalName: "Test",
      displayName: "Test",
      categoryId: "cat",
      categoryLabel: "Cat",
      confidence: 0.5,
      source: "heuristic" as const,
      qty: 999,
      price: 0.01,
    };

    const result = aplicarEnriquecimentoSemanticoSeguro(item, enrichment as unknown as import("../../financeiro/guardaSemantica").DadosDeEnriquecimento, context);
    expect(result.aplicado).toBe(false);
    expect(result.motivo).toContain("financial");
  });

  // ================================================================
  // 7 — registrarAPartirDoBruto → observador → enriquecerItemDoDicionario em cadeia
  // ================================================================
  it("7: registerFromRaw → onDictionaryUpdate → enrichItemFromDictionary → aplicarEnriquecimentoSemanticoSeguro", async () => {
    // totalPrice divergente de qty x price: enrichment semântico pode aplicar
    const item = makeItem({ qty: 2, price: 10, totalPrice: 19 });
    let enrichmentResult: { applied: boolean; reason?: string } | null = null;

    aoAtualizarDicionario((entry) => {
      enriquecerItemDoDicionario(item, entry, LIST_ID).then((r) => {
        enrichmentResult = r;
      });
    });

    setOnline();
    registrarAPartirDoBruto("LEITE INTEGRAL 1L", "laticinios", "Laticínios");

    await vi.waitFor(() => expect(enrichmentResult).not.toBeNull());
    expect(enrichmentResult!.applied).toBe(true);
  });

  // ================================================================
  // 8 — startReplayScheduler inicializa, não crasha, e cleanup funciona
  // ================================================================
  it("8: startReplayScheduler + stopReplayScheduler sem crash", async () => {
    setOnline();
    await iniciarAgendadorDeReproducao();
    expect(aReproducaoEstaRodando()).toBe(true);
    pararAgendadorDeReproducao();
    expect(aReproducaoEstaRodando()).toBe(false);
  });

  // ================================================================
  // 9 — enriquecerItemDoDicionario offline + reprodução = campos financeiros intactos
  // ================================================================
  it("9: enrichItemFromDictionary online → qty/price/totalPrice intactos após writeThrough", async () => {
    definirBandeiraOffline("HABILITAR_COALESCING_DE_ESCRITAS", false);

    const serverItem = {
      name: "LEITE INTEGRAL 1L",
      qty: 3,
      price: 5.5,
      totalPrice: 16.5,
      categoryId: "default",
      authorityVersion: 1,
      semanticVersion: 1,
    };
    mockDocs.set(ITEM_PATH, serverItem);

    // A guarda semântica só permite a PRIMEIRA gravação de retorno
    // (`semanticVersion > 0` é recusado) e recusa mutação quando o item está
    // financeiramente RESOLVIDO (`totalPrice === qty * price` — monotonicidade
    // financeira). O item do teste carrega um total divergente no instantâneo
    // de domínio; a cópia do servidor (16.5) fica intacta e as asserções
    // seguintes provam que a gravação de retorno não a tocou.
    const item = makeItem({ qty: 3, price: 5.5, totalPrice: 99, authorityVersion: 1 });
    const entry = makeEntry();

    setOnline();
    const result = await enriquecerItemDoDicionario(item, entry, LIST_ID);
    expect(result.applied).toBe(true);

    const doc = mockDocs.get(ITEM_PATH);
    // O store do mock fica logo abaixo do wrapper de persistencia (fase 14):
    // a escrita chega TRADUZIDA, portanto as chaves lidas sao as do schema
    // persistido. Os campos financeiros (qty/price/totalPrice) nao vazam do
    // payload semantico — as 3 primeiras assercoes provam que foram intactos.
    expect(doc!.qty).toBe(3);
    expect(doc!.price).toBe(5.5);
    expect(doc!.totalPrice).toBe(16.5);
    expect(doc!.nomeCanonico).toBe("LEITE INTEGRAL 1L");
    expect(doc!.idDaCategoria).toBe("laticinios");
    expect(doc!.precosBrutos).toBeUndefined();
  });
});
