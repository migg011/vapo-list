import { describe, expect, it } from "vitest";
import { formatarChaveDeAcesso } from "@/utilitarios/formatacao/chaveDeAcesso";
import { formatarCnpj } from "@/utilitarios/formatacao/cnpj";

describe("formatarCnpj", () => {
  it("aplica a máscara brasileira em um CNPJ numérico", () => {
    expect(formatarCnpj("27089397000106")).toBe("27.089.397/0001-06");
  });

  it("aplica a mesma máscara ao CNPJ alfanumérico", () => {
    expect(formatarCnpj("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
  });

  it("devolve a entrada intacta quando não tem 14 posições", () => {
    expect(formatarCnpj("123")).toBe("123");
  });
});

describe("formatarChaveDeAcesso", () => {
  it("agrupa a chave em blocos de quatro", () => {
    expect(formatarChaveDeAcesso("35200627089397000106550010000012341876543210")).toBe(
      "3520 0627 0893 9700 0106 5500 1000 0012 3418 7654 3210",
    );
  });

  it("mantém o último bloco curto quando a chave não tem múltiplo de quatro", () => {
    expect(formatarChaveDeAcesso("123456789")).toBe("1234 5678 9");
  });
});
