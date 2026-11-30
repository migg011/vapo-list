import { describe, expect, it } from "vitest";
import { UF_POR_CODIGO_IBGE } from "@/constantes/uf";
import { ErroDeValidacao } from "@/servicos/erros/erros";
import {
  chaveDoMesDeEmissaoPelaChaveDeAcesso,
  cnpjPelaChaveDeAcesso,
  ehChaveDeAcessoValida,
  mesDeEmissaoPelaChaveDeAcesso,
  ufPelaChaveDeAcesso,
} from "@/servicos/nfce/chaveDeAcesso";

/** Chave fixa do contrato da sprint E0-1 (CNPJ sintético, só para o recorte). */
const CHAVE_DO_CONTRATO = "35240112345678901234550010000000011234567890";
/** Nota paulista já usada nos testes da NFC-e (CNPJ 27089397000106). */
const CHAVE_PAULISTA_REAL = "35200627089397000106550010000012341876543210";
/** Chave com CNPJ alfanumérico: 12 posições com letras + 2 verificadores. */
const CHAVE_COM_CNPJ_ALFANUMERICO = "35260712ABC34501DE35550010000012341876543210";
const RESTANTE_DA_CHAVE = "550010000012341876543210";

function montarChave(codigoDaUf: string): string {
  return `${codigoDaUf}240112345678901234${RESTANTE_DA_CHAVE}`;
}

function substituirCaractere(chave: string, indice: number, caractere: string): string {
  return `${chave.slice(0, indice)}${caractere}${chave.slice(indice + 1)}`;
}

describe("cnpjPelaChaveDeAcesso", () => {
  it("devolve o CNPJ do recorte das posições 7 a 20", () => {
    expect(cnpjPelaChaveDeAcesso(CHAVE_DO_CONTRATO)).toBe("12345678901234");
  });

  it("devolve o CNPJ de uma nota paulista real", () => {
    expect(cnpjPelaChaveDeAcesso(CHAVE_PAULISTA_REAL)).toBe("27089397000106");
  });

  it("preserva as letras maiúsculas do CNPJ alfanumérico", () => {
    expect(cnpjPelaChaveDeAcesso(CHAVE_COM_CNPJ_ALFANUMERICO)).toBe("12ABC34501DE35");
  });

  it("não lança em chave válida", () => {
    expect(() => cnpjPelaChaveDeAcesso(CHAVE_DO_CONTRATO)).not.toThrow();
    expect(() => cnpjPelaChaveDeAcesso(CHAVE_COM_CNPJ_ALFANUMERICO)).not.toThrow();
  });
});

describe("ufPelaChaveDeAcesso", () => {
  it.each(Object.entries(UF_POR_CODIGO_IBGE))(
    "mapeia o código IBGE %s para a sigla %s",
    (codigoDaUf, sigla) => {
      expect(ufPelaChaveDeAcesso(montarChave(codigoDaUf))).toBe(sigla);
    },
  );

  it("devolve SP para a chave real paulista", () => {
    expect(ufPelaChaveDeAcesso(CHAVE_PAULISTA_REAL)).toBe("SP");
  });

  it("aceita a UF de uma chave com CNPJ alfanumérico", () => {
    expect(ufPelaChaveDeAcesso(CHAVE_COM_CNPJ_ALFANUMERICO)).toBe("SP");
  });

  it("recusa código de UF inexistente", () => {
    expect(() => ufPelaChaveDeAcesso(montarChave("99"))).toThrow(ErroDeValidacao);
    expect(() => ufPelaChaveDeAcesso(montarChave("99"))).toThrow(
      /código de UF desconhecido \(99\)/,
    );
  });
});

describe("validação da chave de acesso", () => {  const chavesInvalidas: Array<[string, string]> = [
    ["vazia", ""],
    ["com 43 caracteres", CHAVE_DO_CONTRATO.slice(0, 43)],
    ["com 45 caracteres", `${CHAVE_DO_CONTRATO}0`],
    ["com letra na UF", substituirCaractere(CHAVE_DO_CONTRATO, 0, "A")],
    ["com letra na data", substituirCaractere(CHAVE_DO_CONTRATO, 2, "A")],
    ["com letra minúscula no CNPJ", CHAVE_COM_CNPJ_ALFANUMERICO.replace("ABC", "abc")],
    [
      "com letra no verificador do CNPJ",
      substituirCaractere(CHAVE_COM_CNPJ_ALFANUMERICO, 18, "A"),
    ],
    [
      "com letra no trecho final",
      substituirCaractere(CHAVE_COM_CNPJ_ALFANUMERICO, 20, "A"),
    ],
    ["com letra no lugar de todos os dígitos", "A".repeat(44)],
  ];

  it.each(chavesInvalidas)("recusa chave %s", (_caso, chave) => {
    expect(() => cnpjPelaChaveDeAcesso(chave)).toThrow(ErroDeValidacao);
    expect(() => ufPelaChaveDeAcesso(chave)).toThrow(ErroDeValidacao);
  });

  it("explica em PT-BR que a chave precisa de 44 caracteres", () => {
    expect(() => cnpjPelaChaveDeAcesso(CHAVE_DO_CONTRATO.slice(0, 43))).toThrow(
      "Chave de acesso inválida: são esperados 44 caracteres.",
    );
  });

  it("explica em PT-BR o formato esperado", () => {
    expect(() => cnpjPelaChaveDeAcesso("A".repeat(44))).toThrow(
      /formato não reconhecido/,
    );
  });
});

describe("mesDeEmissaoPelaChaveDeAcesso", () => {
  it("devolve mês e ano no formato MM/AAAA", () => {
    expect(mesDeEmissaoPelaChaveDeAcesso(CHAVE_DO_CONTRATO)).toBe("01/2024");
  });

  it("lê o mês de uma nota paulista real", () => {
    expect(mesDeEmissaoPelaChaveDeAcesso(CHAVE_PAULISTA_REAL)).toBe("06/2020");
  });

  it("recusa mês inexistente", () => {
    const chaveComMesInvalido = substituirCaractere(
      substituirCaractere(CHAVE_DO_CONTRATO, 4, "1"),
      5,
      "3",
    );
    expect(() => mesDeEmissaoPelaChaveDeAcesso(chaveComMesInvalido)).toThrow(
      /mês de emissão inexistente/,
    );
  });
});

describe("chaveDoMesDeEmissaoPelaChaveDeAcesso", () => {
  it("devolve a chave do mês no formato AAAA-MM", () => {
    expect(chaveDoMesDeEmissaoPelaChaveDeAcesso(CHAVE_DO_CONTRATO)).toBe("2024-01");
    expect(chaveDoMesDeEmissaoPelaChaveDeAcesso(CHAVE_PAULISTA_REAL)).toBe("2020-06");
  });

  it("aceita a chave com CNPJ alfanumérico", () => {
    expect(chaveDoMesDeEmissaoPelaChaveDeAcesso(CHAVE_COM_CNPJ_ALFANUMERICO)).toBe("2026-07");
  });

  it("recusa chave fora do layout e ano implausível", () => {
    expect(chaveDoMesDeEmissaoPelaChaveDeAcesso("chave-antiga-sem-layout")).toBeNull();
    // Ano 2005 é anterior ao layout de 44 posições da NF-e.
    const chaveDe2005 = substituirCaractere(
      substituirCaractere(CHAVE_DO_CONTRATO, 2, "0"),
      3,
      "5",
    );
    expect(chaveDoMesDeEmissaoPelaChaveDeAcesso(chaveDe2005)).toBeNull();
  });
});

describe("ehChaveDeAcessoValida", () => {
  it("aceita chaves com UF conhecida e mês plausível", () => {
    expect(ehChaveDeAcessoValida(CHAVE_DO_CONTRATO)).toBe(true);
    expect(ehChaveDeAcessoValida(CHAVE_PAULISTA_REAL)).toBe(true);
    expect(ehChaveDeAcessoValida(CHAVE_COM_CNPJ_ALFANUMERICO)).toBe(true);
  });

  it.each([
    ["vazia", ""],
    ["com 43 caracteres", CHAVE_DO_CONTRATO.slice(0, 43)],
    ["com letra fora do CNPJ", "352A0112345678901234550010000000011234567890"],
    ["com UF desconhecida", montarChave("99")],
    ["com mês inexistente", "35241312345678901234550010000000011234567890"],
  ])("recusa chave %s", (_caso, chave) => {
    expect(ehChaveDeAcessoValida(chave)).toBe(false);
  });
});
