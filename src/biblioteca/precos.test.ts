import { describe, it, expect } from "vitest";
import {
  encontrarPrecos,
  extrairTodosOsPrecos,
  normalizarMoeda,
  valorDoTokenDePreco,
} from "./precos";

describe("precos", () => {
  describe("valorDoTokenDePreco", () => {
    it("lê o preço no padrão brasileiro", () => {
      expect(valorDoTokenDePreco("12,90")).toBe(12.9);
    });

    it("lê o preço com separador de milhar", () => {
      expect(valorDoTokenDePreco("1.234,56")).toBe(1234.56);
    });

    it("aceita o prefixo R$ colado ou separado", () => {
      expect(valorDoTokenDePreco("R$12,90")).toBe(12.9);
      expect(valorDoTokenDePreco("R$ 12,90")).toBe(12.9);
    });

    it("lê o ponto como separador decimal quando há duas casas", () => {
      expect(valorDoTokenDePreco("12.90")).toBe(12.9);
    });

    it("aceita zero como valor monetário", () => {
      expect(valorDoTokenDePreco("0,00")).toBe(0);
    });

    it("recusa inteiro puro (quantidade não é preço)", () => {
      expect(valorDoTokenDePreco("500")).toBeUndefined();
    });

    it("recusa número com três casas decimais", () => {
      expect(valorDoTokenDePreco("12,345")).toBeUndefined();
    });

    it("recusa separador de milhar sem centavos", () => {
      expect(valorDoTokenDePreco("1.234")).toBeUndefined();
    });
  });

  describe("extrairTodosOsPrecos", () => {
    it("devolve só os tokens que são preço, na ordem", () => {
      expect(extrairTodosOsPrecos(["arroz", "12,90", "2", "5,50"])).toEqual([12.9, 5.5]);
    });

    it("devolve lista vazia quando não há preço", () => {
      expect(extrairTodosOsPrecos(["arroz", "500g"])).toEqual([]);
    });
  });

  describe("encontrarPrecos", () => {
    it("devolve a posição de cada preço no texto", () => {
      const texto = "arroz 12,90 feijão 5,50";
      const precos = encontrarPrecos(texto);

      expect(precos).toHaveLength(2);
      expect(precos.map((p) => p.bruto)).toEqual(["12,90", "5,50"]);
      expect(texto.slice(precos[0].indice, precos[0].fim)).toBe("12,90");
      expect(texto.slice(precos[1].indice, precos[1].fim)).toBe("5,50");
    });

    it("recusa valor fora da janela de sanidade", () => {
      expect(encontrarPrecos("produto 0,00")).toEqual([]);
      expect(encontrarPrecos("produto 999999,99")).toEqual([]);
    });
  });

  describe("normalizarMoeda", () => {
    it("converte a vírgula decimal e remove o ponto de milhar", () => {
      expect(normalizarMoeda("1.234,56")).toBe("1234.56");
    });

    it("mantém o ponto quando ele é o separador decimal", () => {
      expect(normalizarMoeda("12.90")).toBe("12.90");
    });

    it("remove o ponto quando não é separador decimal", () => {
      expect(normalizarMoeda("1.234")).toBe("1234");
    });
  });
});
