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
    ["Sabonete", "SAB AVEIA DAVENE MEL PURO 90G"],
    ["Creme dental", "CR DENT COLGATE"],
    ["Feijão", "FEIJ PTO KICALDO 1KG"],
    ["Frango", "FGO CAIP NHO BENTO KG"],
    ["Cerveja", "CERV LN HEINEKEN 330ML"],
    ["Iogurte", "IOG ITAMBE MILK 170G NAT"],
    ["Manteiga", "MANTG ITAMBE TAB 200G C/SAL"],
    ["Torrada", "TORR BAUDUCCO 160G"],
    ["Maionese", "MAION HELLMANNS 500G"],
    ["Sardinha", "SARD COQUEIRO 125G OLEO"],
    ["Hidratante", "HID NIVEA 200ML"],
    ["Shampoo", "SH CLEAR 400ML"],
    ["Bebida láctea", "BEB LACTEA ISIS 900G AMEIXA"],
    ["Inseticida", "INSET AER RAID 420ML"],
    ["Achocolatado líquido", "ACHOC LIQ PIRAKIDS 200ML"],
    ["Carne bovina", "CARNE BOV KG COXAO MOLE"],
    ["Lava roupas", "LAVA ROUPAS LIQ UAU ACTIVE 5L"],
  ])("aproxima o planejado %s do cupom abreviado %s", (planejado, fiscal) => {
    const chavesPlanejadas = chavesTolerantesDoProduto(planejado);
    const chavesFiscais = chavesTolerantesDoProduto(fiscal);

    expect(chavesPlanejadas.some((chave) => chavesFiscais.includes(chave))).toBe(true);
  });
});
