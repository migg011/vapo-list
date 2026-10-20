import { describe, it, expect } from "vitest";
import { extrairEan, removerEanDoInicio, removerEanDoTexto } from "../extracao";
import { sanitizarNomeDeProduto } from "../sanitizacaoDeNome";

describe("extracao de EAN", () => {
  describe("extrairEan", () => {
    it("extrai o codigo do primeiro token do nome fiscal", () => {
      expect(extrairEan("7891000315507 LEITE INTEGRAL 1L")).toBe("7891000315507");
    });

    it("devolve indefinido quando o nome nao comeca com um codigo", () => {
      expect(extrairEan("LEITE INTEGRAL 1L")).toBeUndefined();
    });

    it("devolve indefinido para um nome vazio", () => {
      expect(extrairEan("")).toBeUndefined();
    });

    it("rejeita um codigo com tamanho invalido", () => {
      expect(extrairEan("1234567 LEITE")).toBeUndefined();
      expect(extrairEan("123456789012345 LEITE")).toBeUndefined();
    });

    it("rejeita um codigo com letras", () => {
      expect(extrairEan("1234567a LEITE")).toBeUndefined();
    });
  });

  describe("removerEanDoInicio", () => {
    it("remove o primeiro token quando ele e um codigo", () => {
      expect(removerEanDoInicio(["7891000315507", "LEITE", "INTEGRAL"])).toEqual([
        "LEITE",
        "INTEGRAL",
      ]);
    });

    it("mantem a lista quando o primeiro token nao e um codigo", () => {
      expect(removerEanDoInicio(["LEITE", "INTEGRAL"])).toEqual(["LEITE", "INTEGRAL"]);
    });

    it("mantem a lista vazia", () => {
      expect(removerEanDoInicio([])).toEqual([]);
    });
  });

  describe("removerEanDoTexto", () => {
    it("remove o codigo e o espaco que o separa do nome", () => {
      expect(removerEanDoTexto("7891000315507 LEITE INTEGRAL")).toBe("LEITE INTEGRAL");
    });

    it("mantem o texto quando nao ha codigo no inicio", () => {
      expect(removerEanDoTexto("LEITE INTEGRAL")).toBe("LEITE INTEGRAL");
    });
  });
});

describe("sanitizacao do nome de produto", () => {
  it("remove o codigo do inicio do nome", () => {
    expect(sanitizarNomeDeProduto("7891000315507 LEITE INTEGRAL 1L")).toBe("Leite Integral 1 l");
  });

  it("devolve string vazia para entrada vazia", () => {
    expect(sanitizarNomeDeProduto("")).toBe("");
  });

  it("mantem a preposicao em minuscula no titulo", () => {
    expect(sanitizarNomeDeProduto("LEITE INTEGRAL DE CHOCOLATE")).toBe("Leite Integral de Chocolate");
  });

  it("expande as abreviacoes conhecidas", () => {
    expect(sanitizarNomeDeProduto("LEITE ITALAC INT")).toBe("Leite Italac Integral");
  });

  it("separa o numero da unidade", () => {
    expect(sanitizarNomeDeProduto("ARROZ 5KG")).toBe("Arroz 5 kg");
  });
});
