/**
 * Registro de degradações — toda falha engolida precisa ficar visível,
 * em português, com a causa original.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { registrarDegradacao } from "../registroDeDegradacao";

describe("registro de degradação", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registra a mensagem com o prefixo do módulo", () => {
    registrarDegradacao({ modulo: "Conexao", mensagem: "Um listener falhou." });

    expect(console.warn).toHaveBeenCalledWith("[Conexao] Um listener falhou.");
  });

  it("registra a causa original junto da mensagem", () => {
    const causa = new Error("falha original");

    registrarDegradacao({ modulo: "Firebase", mensagem: "Cache indisponível.", causa });

    expect(console.warn).toHaveBeenCalledWith("[Firebase] Cache indisponível.", causa);
  });

  it("com chave, a mesma degradação só é registrada uma vez", () => {
    registrarDegradacao({ modulo: "Scanner", mensagem: "Falha na detecção.", chave: "deteccao" });
    registrarDegradacao({ modulo: "Scanner", mensagem: "Falha na detecção.", chave: "deteccao" });

    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("com chave, degradações diferentes são registradas separadamente", () => {
    registrarDegradacao({ modulo: "Scanner", mensagem: "Falha A.", chave: "a" });
    registrarDegradacao({ modulo: "Scanner", mensagem: "Falha B.", chave: "b" });

    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it("sem chave, cada chamada é registrada", () => {
    registrarDegradacao({ modulo: "Scanner", mensagem: "Falha." });
    registrarDegradacao({ modulo: "Scanner", mensagem: "Falha." });

    expect(console.warn).toHaveBeenCalledTimes(2);
  });
});
