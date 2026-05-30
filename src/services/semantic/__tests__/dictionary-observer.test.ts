import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  onDictionaryUpdate,
  registerFromRaw,
  upsertEntry,
  clearDictionary,
  clearObservers,
  getL1Size,
} from "../dictionary";
import type { SemanticDictionaryEntry } from "../types";

function makeEntry(
  overrides: Partial<SemanticDictionaryEntry> = {},
): SemanticDictionaryEntry {
  return {
    canonicalFingerprint: "fp-test",
    canonicalName: "Test",
    displayName: "Test",
    categoryId: "cat",
    categoryLabel: "Cat",
    source: "heuristic",
    confidence: { level: "medium", score: 0.6 },
    reviewed: false,
    normalizerVersion: "1.0.0",
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe("dictionary observer — onDictionaryUpdate", () => {
  beforeEach(() => {
    clearDictionary();
    clearObservers();
  });

  it("callback recebe entry quando registerFromRaw cria", () => {
    const cb = vi.fn();
    onDictionaryUpdate(cb);

    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");

    expect(cb).toHaveBeenCalledTimes(1);
    const entry = cb.mock.calls[0][0] as SemanticDictionaryEntry;
    expect(entry.canonicalName).toBe("LEITE ITALAC INTEGRAL 1L");
    expect(entry.categoryId).toBe("laticinios");
  });

  it("callback recebe entry quando upsertEntry atualiza", () => {
    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");

    const cb = vi.fn();
    onDictionaryUpdate(cb);

    const updated = makeEntry({
      canonicalFingerprint: "leite-italac-integral-1l",
      canonicalName: "LEITE ITALAC INTEGRAL 1L",
      displayName: "Leite Italac Integral 1L",
      categoryId: "laticinios",
      categoryLabel: "Laticínios",
      confidence: { level: "high", score: 0.95 },
      source: "manual",
      reviewed: true,
    });
    upsertEntry(updated);

    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0].source).toBe("manual");
  });

  it("unsubscribe remove callback e ele nao recebe mais notificacoes", () => {
    const cb = vi.fn();
    const unsub = onDictionaryUpdate(cb);

    registerFromRaw("ARROZ TIO JOAO 5KG", "graos", "Grãos");
    expect(cb).toHaveBeenCalledTimes(1);

    unsub();
    registerFromRaw("FEIJAO CARIOCA 1KG", "graos", "Grãos");
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("multiplos callbacks recebem a mesma notificacao", () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const cb3 = vi.fn();

    onDictionaryUpdate(cb1);
    onDictionaryUpdate(cb2);
    onDictionaryUpdate(cb3);

    registerFromRaw("CAFE MELITTA 500G", "cafe", "Café");

    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledTimes(1);
    expect(cb3).toHaveBeenCalledTimes(1);
  });

  it("callback isolado: erro em um callback nao afeta os outros", () => {
    const cbError = vi.fn(() => { throw new Error("observer crash"); });
    const cbOk = vi.fn();

    onDictionaryUpdate(cbError);
    onDictionaryUpdate(cbOk);

    expect(() => {
      registerFromRaw("SABÃO EM PÓ OMO 1KG", "limpeza", "Limpeza");
    }).not.toThrow();

    expect(cbOk).toHaveBeenCalledTimes(1);
  });

  it("unsubscribe multiplo: chamar unsubscribe 2x nao causa erro", () => {
    const cb = vi.fn();
    const unsub = onDictionaryUpdate(cb);

    unsub();
    expect(() => unsub()).not.toThrow();
  });

  it("registerFromRaw idempotente nao notifica observadores se entry ja existe", () => {
    const cb = vi.fn();
    onDictionaryUpdate(cb);

    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(1);

    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("clearDictionary limpa cache mas nao remove observers", () => {
    const cb = vi.fn();
    onDictionaryUpdate(cb);

    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(1);
    expect(getL1Size()).toBe(1);

    clearDictionary();
    expect(getL1Size()).toBe(0);

    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(2);
  });
});
