import { describe, expect, it } from "vitest";
import { metadadosDaChaveDeAcesso } from "@/servicos/nfce/metadadosDaChave";

const CHAVE_DO_CONTRATO = "35240112345678901234550010000000011234567890";
const CHAVE_PAULISTA_REAL = "35200627089397000106550010000012341876543210";
const CHAVE_COM_CNPJ_ALFANUMERICO = "35260712ABC34501DE35550010000012341876543210";
const CHAVE_DO_AMAZONAS = "13240112345678901234550010000000011234567890";

describe("metadadosDaChaveDeAcesso", () => {
  it("lê CNPJ, UF, mês de emissão e o link de consulta da chave do contrato", () => {
    const metadados = metadadosDaChaveDeAcesso(CHAVE_DO_CONTRATO);

    expect(metadados).not.toBeNull();
    expect(metadados?.cnpj).toBe("12345678901234");
    expect(metadados?.uf).toBe("SP");
    expect(metadados?.mesDeEmissao).toBe("01/2024");
    expect(metadados?.urlDeConsultaNaSefaz).toBe(
      `https://www.nfce.fazenda.sp.gov.br/consulta?q=${CHAVE_DO_CONTRATO}`,
    );
  });

  it("lê os metadados de uma nota paulista real", () => {
    const metadados = metadadosDaChaveDeAcesso(CHAVE_PAULISTA_REAL);

    expect(metadados?.cnpj).toBe("27089397000106");
    expect(metadados?.uf).toBe("SP");
    expect(metadados?.mesDeEmissao).toBe("06/2020");
  });

  it("preserva as letras do CNPJ alfanumérico e mantém a UF", () => {
    const metadados = metadadosDaChaveDeAcesso(CHAVE_COM_CNPJ_ALFANUMERICO);

    expect(metadados?.cnpj).toBe("12ABC34501DE35");
    expect(metadados?.uf).toBe("SP");
  });

  it("não inventa link para uma UF sem portal mapeado", () => {
    const metadados = metadadosDaChaveDeAcesso(CHAVE_DO_AMAZONAS);

    expect(metadados?.uf).toBe("AM");
    expect(metadados?.urlDeConsultaNaSefaz).toBeUndefined();
  });

  it.each([
    ["com 43 caracteres", CHAVE_DO_CONTRATO.slice(0, 43)],
    ["com letra na data", "352A0112345678901234550010000000011234567890"],
    ["com UF desconhecida", "99240112345678901234550010000000011234567890"],
    ["com mês inexistente", "35241312345678901234550010000000011234567890"],
  ])("devolve null para chave %s", (_caso, chave) => {
    expect(metadadosDaChaveDeAcesso(chave)).toBeNull();
  });
});
