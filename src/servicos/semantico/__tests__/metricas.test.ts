import { describe, it, expect, beforeEach } from "vitest";
import {
  registrarMetricaSemantica,
  obterTaxaDeAcertoSemantico,
  obterTaxaDeErroSemantico,
  obterTaxaDeAcertoDaCamada1,
  obterFingerprintsPrincipais,
  obterCrescimentoDoDicionario,
  obterRelatorioSemantico,
  limparMetricasSemanticas,
} from "../metricas";

describe("metricas do dominio semantico", () => {
  beforeEach(() => {
    limparMetricasSemanticas();
  });

  describe("taxas de acerto", () => {
    it("calcula a taxa de acerto a partir das buscas", () => {
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-1" });
      registrarMetricaSemantica("consulta:acerto:l2", { fingerprint: "fp-2" });
      registrarMetricaSemantica("consulta:ausencia", { fingerprint: "fp-3" });

      expect(obterTaxaDeAcertoSemantico()).toBeCloseTo(2 / 3);
      expect(obterTaxaDeErroSemantico()).toBeCloseTo(1 / 3);
    });

    it("devolve zero quando nenhuma busca foi registrada", () => {
      expect(obterTaxaDeAcertoSemantico()).toBe(0);
      expect(obterTaxaDeErroSemantico()).toBe(1);
    });

    it("separa os acertos da camada L1 dos demais", () => {
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-1" });
      registrarMetricaSemantica("consulta:acerto:l2", { fingerprint: "fp-2" });
      registrarMetricaSemantica("consulta:ausencia", { fingerprint: "fp-3" });

      expect(obterTaxaDeAcertoDaCamada1()).toBeCloseTo(1 / 3);
    });

    it("deixa as consultas por EAN fora das taxas semanticas", () => {
      // A busca por EAN é outra via: sem a exclusão ela diluía a taxa,
      // porque entrava no denominador sem acerto correspondente.
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-1" });
      registrarMetricaSemantica("consulta:ean:registro", { ean: "7890123456789" });
      registrarMetricaSemantica("consulta:ean:ausencia", { ean: "7890000000000" });

      expect(obterTaxaDeAcertoSemantico()).toBe(1);
      expect(obterTaxaDeAcertoDaCamada1()).toBe(1);
    });
  });

  describe("fingerprints mais consultados", () => {
    it("ordena os fingerprints pelo numero de consultas", () => {
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-pouco" });
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-muito" });
      registrarMetricaSemantica("consulta:acerto:l2", { fingerprint: "fp-muito" });
      registrarMetricaSemantica("consulta:ausencia", { fingerprint: "fp-muito" });

      const principais = obterFingerprintsPrincipais();

      expect(principais[0].fingerprint).toBe("fp-muito");
      expect(principais[0].contagem).toBe(3);
    });

    it("respeita o limite informado", () => {
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-1" });
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-2" });

      expect(obterFingerprintsPrincipais(1)).toHaveLength(1);
    });
  });

  describe("crescimento do dicionario", () => {
    it("conta os registros novos do dicionario", () => {
      registrarMetricaSemantica("dicionario:registrar", { fingerprint: "fp-1" });
      registrarMetricaSemantica("dicionario:registrar", { fingerprint: "fp-2" });

      expect(obterCrescimentoDoDicionario()).toBe(2);
    });
  });

  describe("relatorio semantico", () => {
    it("resume o estado das metricas", () => {
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-1" });
      registrarMetricaSemantica("consulta:ausencia", { fingerprint: "fp-2" });
      registrarMetricaSemantica("dicionario:registrar", { fingerprint: "fp-1" });
      registrarMetricaSemantica("dicionario:expurgar", { fingerprint: "fp-3" });

      const relatorio = obterRelatorioSemantico();

      expect(relatorio.totalDeMetricas).toBe(4);
      expect(relatorio.acertos).toBe(1);
      expect(relatorio.erros).toBe(1);
      expect(relatorio.acertosDaCamada1).toBe(1);
      expect(relatorio.crescimentoDoDicionario).toBe(1);
      expect(relatorio.expurios).toBe(1);
    });

    it("limita o numero de metricas guardadas", () => {
      for (let i = 0; i < 600; i++) {
        registrarMetricaSemantica("consulta:ausencia", { fingerprint: `fp-${i}` });
      }

      expect(obterRelatorioSemantico().totalDeMetricas).toBe(500);
    });
  });

  describe("limpeza", () => {
    it("zera todos os contadores", () => {
      registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: "fp-1" });
      registrarMetricaSemantica("dicionario:registrar", { fingerprint: "fp-1" });
      registrarMetricaSemantica("dicionario:expurgar", { fingerprint: "fp-2" });

      limparMetricasSemanticas();

      const relatorio = obterRelatorioSemantico();
      expect(relatorio.totalDeMetricas).toBe(0);
      expect(relatorio.crescimentoDoDicionario).toBe(0);
      expect(relatorio.expurios).toBe(0);
      expect(obterFingerprintsPrincipais()).toEqual([]);
    });
  });
});
