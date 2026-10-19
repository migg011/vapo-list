import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  aoAtualizarDicionario,
  registrarAPartirDoBruto,
  atualizarOuInserirEntrada,
  limparDicionario,
  limparObservadores,
  obterTamanhoDaCamada1,
} from "../dicionario";
import type { EntradaDoDicionarioSemantico } from "../tipos";

function makeEntry(
  overrides: Partial<EntradaDoDicionarioSemantico> = {},
): EntradaDoDicionarioSemantico {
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

describe("dictionary observer — aoAtualizarDicionario", () => {
  beforeEach(() => {
    limparDicionario();
    limparObservadores();
  });

  it("callback recebe entry quando registrarAPartirDoBruto cria", () => {
    const cb = vi.fn();
    aoAtualizarDicionario(cb);

    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");

    expect(cb).toHaveBeenCalledTimes(1);
    const entry = cb.mock.calls[0][0] as EntradaDoDicionarioSemantico;
    expect(entry.canonicalName).toBe("LEITE ITALAC INTEGRAL 1L");
    expect(entry.categoryId).toBe("laticinios");
  });

  it("callback recebe entry quando atualizarOuInserirEntrada atualiza", () => {
    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");

    const cb = vi.fn();
    aoAtualizarDicionario(cb);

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
    atualizarOuInserirEntrada(updated);

    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0].source).toBe("manual");
  });

  it("unsubscribe remove callback e ele nao recebe mais notificacoes", () => {
    const cb = vi.fn();
    const unsub = aoAtualizarDicionario(cb);

    registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Grãos");
    expect(cb).toHaveBeenCalledTimes(1);

    unsub();
    registrarAPartirDoBruto("FEIJAO CARIOCA 1KG", "graos", "Grãos");
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("multiplos callbacks recebem a mesma notificacao", () => {
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const cb3 = vi.fn();

    aoAtualizarDicionario(cb1);
    aoAtualizarDicionario(cb2);
    aoAtualizarDicionario(cb3);

    registrarAPartirDoBruto("CAFE MELITTA 500G", "cafe", "Café");

    expect(cb1).toHaveBeenCalledTimes(1);
    expect(cb2).toHaveBeenCalledTimes(1);
    expect(cb3).toHaveBeenCalledTimes(1);
  });

  it("callback isolado: erro em um callback nao afeta os outros", () => {
    const cbError = vi.fn(() => { throw new Error("observer crash"); });
    const cbOk = vi.fn();

    aoAtualizarDicionario(cbError);
    aoAtualizarDicionario(cbOk);

    expect(() => {
      registrarAPartirDoBruto("SABÃO EM PÓ OMO 1KG", "limpeza", "Limpeza");
    }).not.toThrow();

    expect(cbOk).toHaveBeenCalledTimes(1);
  });

  it("unsubscribe multiplo: chamar unsubscribe 2x nao causa erro", () => {
    const cb = vi.fn();
    const unsub = aoAtualizarDicionario(cb);

    unsub();
    expect(() => unsub()).not.toThrow();
  });

  it("registrarAPartirDoBruto idempotente nao notifica observadores se entry ja existe", () => {
    const cb = vi.fn();
    aoAtualizarDicionario(cb);

    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(1);

    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("limparDicionario limpa cache mas nao remove observers", () => {
    const cb = vi.fn();
    aoAtualizarDicionario(cb);

    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(1);
    expect(obterTamanhoDaCamada1()).toBe(1);

    limparDicionario();
    expect(obterTamanhoDaCamada1()).toBe(0);

    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(2);
  });
});
