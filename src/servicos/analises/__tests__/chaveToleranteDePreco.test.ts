import { describe, expect, it } from "vitest";
import { chavesTolerantesDoProduto } from "../chaveToleranteDePreco";

describe("chavesTolerantesDoProduto", () => {
  it("aproxima o nome planejado do nome fiscal pelo tipo do produto", () => {
    const planejado = chavesTolerantesDoProduto("Arroz");
    const fiscal = chavesTolerantesDoProduto("ARROZ TIPO 1 5KG");

    expect(planejado).toContain("tipo:arroz");
    expect(fiscal).toContain("tipo:arroz");
  });

  it("ignora marca e volume no produto do fingerprint", () => {
    const planejado = chavesTolerantesDoProduto("Sabão líquido");
    const fiscal = chavesTolerantesDoProduto("SABAO LIQUIDO YPE 500ML");

    expect(planejado).toContain("produto:sabao liquido");
    expect(fiscal).toContain("produto:sabao liquido");
  });

  it("não mistura leite condensado com leite pelo primeiro token", () => {
    const chaves = chavesTolerantesDoProduto("Leite condensado");

    expect(chaves).toContain("tipo:leite condensado");
    expect(chaves).not.toContain("tipo:leite");
    expect(chaves).not.toContain("produto:leite");
  });

  it("cai para o produto quando o tipo não é conhecido", () => {
    expect(chavesTolerantesDoProduto("Bombril")).toEqual(["produto:bombril"]);
    expect(chavesTolerantesDoProduto("BOMBRIL 8UN")).toEqual(["produto:bombril"]);
  });

  it("devolve chaves únicas", () => {
    const chaves = chavesTolerantesDoProduto("Cenoura");
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it.each([
    ["Tomate", "TOM SALADA KG"],
    ["Azeite", "AZ OLIVA EXTRA VIRGEM"],
    ["Bicarbonato", "BIC SODIO 100G"],
    ["Creme de leite", "CR LEITE ELEGE LEVIS"],
    ["Empanado", "EMP FRANGO 1KG"],
    ["Tambaqui", "FILÉ DE TAMBARQUI KG"],
  ])("aproxima o planejado %s do cupom abreviado %s", (planejado, fiscal) => {
    const chavesPlanejadas = chavesTolerantesDoProduto(planejado);
    const chavesFiscais = chavesTolerantesDoProduto(fiscal);

    expect(chavesPlanejadas.some((chave) => chavesFiscais.includes(chave))).toBe(true);
  });
});
