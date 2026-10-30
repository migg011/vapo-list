import { describe, it, expect } from "vitest";
import { SEFAZ_HOST_RE } from "../../../../api/_utils";
import { REGEX_DE_HOST_DA_SEFAZ } from "../constantes";

/**
 * A regex do host da SEFAZ tem UMA fonte (`nfce/hostDaSefaz.ts`): o cliente
 * reexporta por `constantes.ts` e a Function importa o mesmo módulo por
 * caminho relativo (o bundler da Vercel não resolve o alias `@/`). A
 * comparação abaixo continua valendo como guarda contra alguém voltar a
 * copiar o literal para `api/_utils.ts` — a divergência `?` × `*` da fase 5
 * recusava o portal real de SP.
 */
describe("regex do host da SEFAZ (api e cliente)", () => {
  it("api e cliente usam a MESMA regex (guarda contra divergência)", () => {
    expect(SEFAZ_HOST_RE.source).toBe(REGEX_DE_HOST_DA_SEFAZ.source);
    expect(SEFAZ_HOST_RE.flags).toBe(REGEX_DE_HOST_DA_SEFAZ.flags);
  });

  it("aceita hosts oficiais de consulta com 1 rótulo", () => {
    expect(REGEX_DE_HOST_DA_SEFAZ.test("www.sefaz.rs.gov.br")).toBe(true);
    expect(REGEX_DE_HOST_DA_SEFAZ.test("nfce.sefaz.pe.gov.br")).toBe(true);
    expect(REGEX_DE_HOST_DA_SEFAZ.test("www.sefaz.ba.gov.br")).toBe(true);
    expect(REGEX_DE_HOST_DA_SEFAZ.test("www.dfe.ms.gov.br")).toBe(true);
  });

  it("aceita o host oficial de SP com 2 rótulos (a recusa antiga da api)", () => {
    expect(SEFAZ_HOST_RE.test("www.nfce.fazenda.sp.gov.br")).toBe(true);
    expect(REGEX_DE_HOST_DA_SEFAZ.test("www.nfce.fazenda.sp.gov.br")).toBe(true);
  });

  it("extrai a UF do host para o ferreiro de validação do cliente", () => {
    expect(REGEX_DE_HOST_DA_SEFAZ.exec("www.nfce.fazenda.sp.gov.br")?.[1]).toBe("sp");
  });

  it("recusa rótulo arbitrário entre os prefixos", () => {
    // Não é sub-dominio fechado a mais: `evil` não é um dos 7 rótulos
    // listados e `homologacao` idem — o allowlist continua sem wildcard.
    expect(REGEX_DE_HOST_DA_SEFAZ.test("evil.sefaz.sp.gov.br")).toBe(false);
    expect(REGEX_DE_HOST_DA_SEFAZ.test("www.homologacao.nfce.fazenda.sp.gov.br")).toBe(false);
  });

  it("recusa o que não é base conhecida de sefaz estadual", () => {
    expect(REGEX_DE_HOST_DA_SEFAZ.test("evil.com")).toBe(false);
    expect(REGEX_DE_HOST_DA_SEFAZ.test("sefaz.rs.gov.br.evil.com")).toBe(false);
    expect(REGEX_DE_HOST_DA_SEFAZ.test("192.168.0.1")).toBe(false);
    // PB e RN usam `receita`/`set` como base — dentro DESTE desenho de
    // allowlist (meios fixos `sefaz|fazenda|dfe|sefa|sefaznet`) não passam;
    // aceitar essas bases é expansão de fronteira, decisão própria de fase.
    expect(REGEX_DE_HOST_DA_SEFAZ.test("www.receita.pb.gov.br")).toBe(false);
    expect(REGEX_DE_HOST_DA_SEFAZ.test("www.set.rn.gov.br")).toBe(false);
  });
});
