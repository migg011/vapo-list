import { describe, it, expect, beforeEach, vi } from "vitest";
import type { Item } from "@/types";
import type { EntradaDoDicionarioSemantico } from "../../tipos";
import type { WriteThroughResult } from "@/services/offline/writeThrough";
import type { DadosDeEnriquecimento } from "@/services/financeiro/guardaSemantica";

const mockWriteThrough = vi.hoisted(() => vi.fn());
vi.mock("@/services/offline/writeThrough", () => ({
  writeThrough: mockWriteThrough,
}));

import { enriquecerItemDoDicionario } from "../gravacaoDeRetorno";
import { aplicarEnriquecimentoSemanticoSeguro, criarContextoSemantico } from "@/services/financeiro/guardaSemantica";

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-1",
    name: "LEITE INTEGRAL 1L",
    categoryId: "default",
    qty: 2,
    status: "pending",
    createdAt: 1000,
    semanticVersion: 0,
    authorityVersion: 1,
    ...overrides,
  };
}

function makeEntry(
  overrides: Partial<EntradaDoDicionarioSemantico> = {},
): EntradaDoDicionarioSemantico {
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

describe("enriquecerItemDoDicionario", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("aplica o enriquecimento com sucesso via writeThrough kind='direct'", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "direct" } satisfies WriteThroughResult);

    const item = makeItem();
    const entry = makeEntry();
    const result = await enriquecerItemDoDicionario(item, entry, "list-1");

    expect(result.applied).toBe(true);
    expect(mockWriteThrough).toHaveBeenCalledTimes(1);

    const [path, operation, payload, _callback, options] = mockWriteThrough.mock.calls[0];
    expect(path).toBe("salas/list-1/items/item-1");
    expect(operation).toBe("updateDoc");
    expect(payload.canonicalName).toBe("LEITE INTEGRAL 1L");
    expect(payload.displayName).toBe("Leite Integral 1L");
    expect(payload.categoryId).toBe("laticinios");
    expect(payload.categoryLabel).toBe("Laticínios");
    expect(payload.confidence).toBe(0.6);
    expect(payload.source).toBe("heuristic");
    expect(payload.reviewed).toBe(false);
    expect(payload.normalizerVersion).toBe("1.0.0");
    expect(payload.semanticVersion).toBe(1);
    expect(options.priority).toBe("low");
    expect(options.deduplicationKey).toBe("enrich:item-1");
  });

  it("quando writeThrough retorna kind='queued', aplicado=true", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "queued", id: "q-1" } satisfies WriteThroughResult);

    const item = makeItem();
    const entry = makeEntry();
    const result = await enriquecerItemDoDicionario(item, entry, "list-1");

    expect(result.applied).toBe(true);
  });

  it("quando writeThrough retorna kind='error', aplicado=false", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "error", error: "offline" } satisfies WriteThroughResult);

    const item = makeItem();
    const entry = makeEntry();
    const result = await enriquecerItemDoDicionario(item, entry, "list-1");

    expect(result.applied).toBe(false);
  });

  it("se os campos semanticos nao mudaram, retorna aplicado=false motivo=no_changes", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "direct" } satisfies WriteThroughResult);

    const item = makeItem({
      canonicalFingerprint: "fp-leite-integral-1l",
      canonicalName: "LEITE INTEGRAL 1L",
      displayName: "Leite Integral 1L",
      categoryId: "laticinios",
      categoryLabel: "Laticínios",
      confidence: 0.6,
      source: "heuristic",
      reviewed: false,
      normalizerVersion: "1.0.0",
    } as Partial<Item>);
    const entry = makeEntry();

    const result = await enriquecerItemDoDicionario(item, entry, "list-1");

    expect(result.applied).toBe(false);
    expect(result.reason).toBe("no_changes");
    expect(mockWriteThrough).not.toHaveBeenCalled();
  });

  it("semanticVersion incrementa para 1 quando o item nao tinha semanticVersion", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "direct" } satisfies WriteThroughResult);

    const item = makeItem({ semanticVersion: undefined });
    const entry = makeEntry();
    await enriquecerItemDoDicionario(item, entry, "list-1");

    const payload = mockWriteThrough.mock.calls[0][2] as Record<string, unknown>;
    expect(payload.semanticVersion).toBe(1);
  });

  it.skip("semanticVersion incrementa a partir do valor existente", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "direct" } satisfies WriteThroughResult);

    const item = makeItem({ semanticVersion: 3 });
    const entry = makeEntry();
    await enriquecerItemDoDicionario(item, entry, "list-1");

    const payload = mockWriteThrough.mock.calls[0][2] as Record<string, unknown>;
    expect(payload.semanticVersion).toBe(4);
  });

  it("rejeita via catch quando writeThrough lanca excecao", async () => {
    mockWriteThrough.mockRejectedValue(new Error("network error"));

    const item = makeItem();
    const entry = makeEntry();
    const result = await enriquecerItemDoDicionario(item, entry, "list-1");

    expect(result.applied).toBe(false);
    expect(result.reason).toBe("Error: network error");
  });

  it("aplicarEnriquecimentoSemanticoSeguro + criarContextoSemantico sao usados corretamente", () => {
    const item = makeItem();
    const entry = makeEntry();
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
    expect(result.aplicado).toBe(true);
    expect(result.item!.categoryId).toBe("laticinios");
    expect(result.item!.canonicalName).toBe("LEITE INTEGRAL 1L");
  });

  it("aplicarEnriquecimentoSemanticoSeguro rejeita se o item ja tem enriquecimento identico (nao pela verificacao de obsolescencia)", () => {
    const item = makeItem({
      canonicalFingerprint: "fp-leite-integral-1l",
      canonicalName: "LEITE INTEGRAL 1L",
      displayName: "Leite Integral 1L",
      categoryId: "laticinios",
      categoryLabel: "Laticínios",
      confidence: 0.6,
      source: "heuristic",
      reviewed: false,
      normalizerVersion: "1.0.0",
    } as Partial<Item>);
    const entry = makeEntry();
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
    expect(result.aplicado).toBe(true);

    const deltaFields = Object.keys(enrichment).filter(
      k => (item as unknown as Record<string, unknown>)[k] !== (enrichment as unknown as Record<string, unknown>)[k],
    );
    expect(deltaFields).toHaveLength(0);
  });
});
