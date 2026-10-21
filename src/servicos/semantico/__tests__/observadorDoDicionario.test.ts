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

describe("observador do dicionário — aoAtualizarDicionario", () => {
  beforeEach(() => {
    limparDicionario();
    limparObservadores();
  });

  it("o observador recebe a entrada quando registrarAPartirDoBruto cria", () => {
    const cb = vi.fn();
    aoAtualizarDicionario(cb);

    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");

    expect(cb).toHaveBeenCalledTimes(1);
    const entry = cb.mock.calls[0][0] as EntradaDoDicionarioSemantico;
    expect(entry.canonicalName).toBe("LEITE ITALAC INTEGRAL 1L");
    expect(entry.categoryId).toBe("laticinios");
  });

  it("o observador recebe a entrada quando atualizarOuInserirEntrada atualiza", () => {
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

  it("cancelar a inscrição remove o observador e ele não recebe mais notificações", () => {
    const cb = vi.fn();
    const unsub = aoAtualizarDicionario(cb);

    registrarAPartirDoBruto("ARROZ TIO JOAO 5KG", "graos", "Grãos");
    expect(cb).toHaveBeenCalledTimes(1);

    unsub();
    registrarAPartirDoBruto("FEIJAO CARIOCA 1KG", "graos", "Grãos");
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("vários observadores recebem a mesma notificação", () => {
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

  it("observador isolado: a falha de um observador não afeta os outros", () => {
    const cbError = vi.fn(() => { throw new Error("falha do observador"); });
    const cbOk = vi.fn();
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});

    aoAtualizarDicionario(cbError);
    aoAtualizarDicionario(cbOk);

    expect(() => {
      registrarAPartirDoBruto("SABÃO EM PÓ OMO 1KG", "limpeza", "Limpeza");
    }).not.toThrow();

    expect(cbOk).toHaveBeenCalledTimes(1);
    // A falha não é mais engolida em silêncio: fica registrada em português.
    expect(aviso).toHaveBeenCalledWith(
      "[Dicionario] Um observador do dicionário falhou; os demais foram notificados.",
      expect.any(Error),
    );

    aviso.mockRestore();
  });

  it("cancelar a inscrição duas vezes não causa erro", () => {
    const cb = vi.fn();
    const unsub = aoAtualizarDicionario(cb);

    unsub();
    expect(() => unsub()).not.toThrow();
  });

  it("registrarAPartirDoBruto é idempotente e não notifica quando a entrada já existe", () => {
    const cb = vi.fn();
    aoAtualizarDicionario(cb);

    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(1);

    registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("limparDicionario limpa o cache mas não remove os observadores", () => {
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
