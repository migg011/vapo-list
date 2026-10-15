import { describe, it, expect } from "vitest";
import {
  ErroDeAplicacao,
  ErroDeRede,
  ErroDeValidacao,
  ErroDePersistencia,
} from "../erros";

describe("Base de excecoes estruturadas", () => {
  it("eh uma excecao de verdade (throw/catch) e instancia Error", () => {
    const erro = new ErroDeAplicacao("Falha ao gravar dados");

    expect(erro).toBeInstanceOf(Error);
    expect(erro).toBeInstanceOf(ErroDeAplicacao);
    expect(erro.message).toBe("Falha ao gravar dados");
    expect(() => {
      throw erro;
    }).toThrow("Falha ao gravar dados");
  });

  it("preserva a causa raiz quando fornecida", () => {
    const causa = new Error("timeout do servidor");
    const erro = new ErroDeRede("Sem conexao com o Firestore", causa);

    expect(erro.causa).toBe(causa);
    expect(new ErroDeRede("sem causa").causa).toBeUndefined();
  });

  it("identifica cada subclasse pelo name", () => {
    expect(new ErroDeRede("x").name).toBe("ErroDeRede");
    expect(new ErroDeValidacao("x").name).toBe("ErroDeValidacao");
    expect(new ErroDePersistencia("x").name).toBe("ErroDePersistencia");
    expect(new ErroDeAplicacao("x").name).toBe("ErroDeAplicacao");
  });

  it("permite capturar todas as subclasses pela base", () => {
    const excecoes = [
      new ErroDeRede("x"),
      new ErroDeValidacao("x"),
      new ErroDePersistencia("x"),
    ];

    for (const erro of excecoes) {
      expect(erro).toBeInstanceOf(ErroDeAplicacao);
    }
  });
});
