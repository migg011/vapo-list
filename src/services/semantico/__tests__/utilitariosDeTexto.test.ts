import { describe, it, expect } from "vitest";
import {
  removerAcentos,
  removerCaracteresInvisiveis,
  recolherEspacosEmBranco,
} from "../utilitariosDeTexto";

describe("utilitarios de texto", () => {
  describe("removerAcentos", () => {
    it("remove os acentos das letras", () => {
      expect(removerAcentos("Café")).toBe("Cafe");
      expect(removerAcentos("Açúcar")).toBe("Acucar");
    });

    it("preserva o texto sem acento", () => {
      expect(removerAcentos("Leite Integral")).toBe("Leite Integral");
    });

    it("preserva os caracteres ASCII", () => {
      expect(removerAcentos("Milk 2L")).toBe("Milk 2L");
    });
  });

  describe("removerCaracteresInvisiveis", () => {
    it("remove as tags HTML do conteudo", () => {
      expect(removerCaracteresInvisiveis("<b>Leite</b>")).toBe(" Leite ");
    });

    it("remove as tabulacoes", () => {
      expect(removerCaracteresInvisiveis("Leite\tIntegral")).toBe("Leite Integral");
    });

    it("substitui os caracteres invisiveis por espaco", () => {
      expect(removerCaracteresInvisiveis("Leite\u200BIntegral")).toBe("Leite Integral");
      expect(removerCaracteresInvisiveis("Leite\u00A0Integral")).toBe("Leite Integral");
    });
  });

  describe("recolherEspacosEmBranco", () => {
    it("colapsa os espacos multiplos em um so", () => {
      expect(recolherEspacosEmBranco("Leite   Integral")).toBe("Leite Integral");
    });

    it("remove os espacos das pontas", () => {
      expect(recolherEspacosEmBranco("  Leite Integral  ")).toBe("Leite Integral");
    });
  });
});
