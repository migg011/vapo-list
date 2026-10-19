import { describe, it, expect, beforeEach } from "vitest";
import { removerAcentos, removerCaracteresInvisiveis, recolherEspacosEmBranco, ehEan } from "../utilitariosDeTexto";
import { registrarOcorrencia, obterContagemDeOcorrencias, calcularConfiancaEscalada, limparContagensDeOcorrencias } from "../escaladaDeConfianca";
import { calcularPrioridade } from "../enriquecimento/prioridade";
import { enfileirarEnriquecimento, desenfileirarEnriquecimento, concluirEnriquecimento, obterTamanhoDaFilaDeEnriquecimento, limparFilaDeEnriquecimento } from "../enriquecimento/fila";
import { registrarAPartirDoBruto, buscarSemantica } from "../dicionario";
import { obterRelatorioSemantico, limparMetricasSemanticas } from "../metricas";


describe("utilitarios de texto", () => {
  it("removerAcentos remove os acentos", () => {
    expect(removerAcentos("café")).toBe("cafe");
    expect(removerAcentos("AÇÃO")).toBe("ACAO");
    expect(removerAcentos("açúcar")).toBe("acucar");
  });

  it("removerAcentos preserva o ASCII", () => {
    expect(removerAcentos("hello")).toBe("hello");
    expect(removerAcentos("123")).toBe("123");
  });

  it("removerCaracteresInvisiveis remove tags HTML", () => {
    expect(removerCaracteresInvisiveis("<b>text</b>")).toBe(" text ");
  });

  it("removerCaracteresInvisiveis remove tabulacoes", () => {
    expect(removerCaracteresInvisiveis("hello\tworld")).toBe("hello world");
  });

  it("recolherEspacosEmBranco normaliza os espacos", () => {
    expect(recolherEspacosEmBranco("  hello   world  ")).toBe("hello world");
  });

  it("ehEan detecta codigos EAN", () => {
    expect(ehEan("7891025301511")).toBe(true);
    expect(ehEan("12345678")).toBe(true);
    expect(ehEan("abc")).toBe(false);
    expect(ehEan("1234567")).toBe(false);
  });
});

describe("escalada de confianca", () => {
  beforeEach(() => {
    limparContagensDeOcorrencias();
  });

  it("a primeira ocorrencia tem confianca baixa", () => {
    registrarOcorrencia("fp1");
    const conf = calcularConfiancaEscalada("fp1", { level: "low", score: 0.3 }, false);
    expect(conf.level).toBe("low");
    expect(conf.score).toBeGreaterThanOrEqual(0.3);
  });

  it("5 ocorrencias elevam para media", () => {
    for (let i = 0; i < 5; i++) registrarOcorrencia("fp2");
    const conf = calcularConfiancaEscalada("fp2", { level: "low", score: 0.3 }, false);
    expect(conf.level).toBe("medium");
    expect(conf.score).toBeGreaterThanOrEqual(0.6);
  });

  it("20 ocorrencias elevam para alta", () => {
    for (let i = 0; i < 20; i++) registrarOcorrencia("fp3");
    const conf = calcularConfiancaEscalada("fp3", { level: "low", score: 0.3 }, false);
    expect(conf.level).toBe("high");
    expect(conf.score).toBeGreaterThanOrEqual(0.9);
  });

  it("entradas revisadas nao sao elevadas", () => {
    for (let i = 0; i < 50; i++) registrarOcorrencia("fp4");
    const conf = calcularConfiancaEscalada("fp4", { level: "low", score: 0.3 }, true);
    expect(conf.level).toBe("low");
    expect(conf.score).toBe(0.3);
  });

  it("obterContagemDeOcorrencias retorna a contagem correta", () => {
    registrarOcorrencia("fp5");
    registrarOcorrencia("fp5");
    registrarOcorrencia("fp5");
    expect(obterContagemDeOcorrencias("fp5")).toBe(3);
    expect(obterContagemDeOcorrencias("unknown")).toBe(0);
  });

  it("limparContagensDeOcorrencias zera as contagens", () => {
    registrarOcorrencia("fp6");
    limparContagensDeOcorrencias();
    expect(obterContagemDeOcorrencias("fp6")).toBe(0);
  });
});

describe("prioridade de enriquecimento", () => {
  it("prioridade alta com 20+ ocorrencias", () => {
    const item = { occurrences: 25, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "test", categoryId: "outros", source: "heuristic", status: "pending" as const };
    expect(calcularPrioridade(item)).toBe("high");
  });

  it("prioridade media com 5+ ocorrencias", () => {
    const item = { occurrences: 7, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "test", categoryId: "outros", source: "heuristic", status: "pending" as const };
    expect(calcularPrioridade(item)).toBe("medium");
  });

  it("prioridade baixa com menos de 5 ocorrencias", () => {
    const item = { occurrences: 2, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "test", categoryId: "outros", source: "heuristic", status: "pending" as const };
    expect(calcularPrioridade(item)).toBe("low");
  });
});

describe("fila de enriquecimento", () => {
  beforeEach(() => {
    limparFilaDeEnriquecimento();
  });

  it("enfileira e desenfileira", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enfileirarEnriquecimento(item);
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(1);
    const job = desenfileirarEnriquecimento();
    expect(job).not.toBeNull();
    expect(job!.item.fingerprint).toBe("fp1");
  });

  it("deduplica por fingerprint", () => {
    const item1 = { fingerprint: "fp1", rawName: "test1", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 3, eligibleAt: Date.now(), status: "pending" as const };
    const item2 = { fingerprint: "fp1", rawName: "test2", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enfileirarEnriquecimento(item1);
    enfileirarEnriquecimento(item2);
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(1);
  });

  it("concluirEnriquecimento marca como concluido", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enfileirarEnriquecimento(item);
    desenfileirarEnriquecimento();
    concluirEnriquecimento("fp1", true);
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(0);
  });
});

describe("metricas aprimoradas", () => {
  beforeEach(() => {
    limparMetricasSemanticas();
  });

  it("obterRelatorioSemantico retorna as contagens corretas", async () => {
    registrarAPartirDoBruto("TEST1", "outros", "Outros");
    registrarAPartirDoBruto("TEST2", "mercearia", "Mercearia");
    await buscarSemantica("TEST1");
    await buscarSemantica("UNKNOWN");
    const report = obterRelatorioSemantico();
    expect(report.hits).toBe(1);
    expect(report.misses).toBe(1);
  });

  it("os fingerprints principais sao rastreados", async () => {
    registrarAPartirDoBruto("TEST1", "outros", "Outros");
    registrarAPartirDoBruto("TEST2", "outros", "Outros");
    await buscarSemantica("TEST1");
    await buscarSemantica("TEST2");
    await buscarSemantica("TEST1");
    const report = obterRelatorioSemantico();
    expect(report.topFingerprints.length).toBeGreaterThan(0);
  });
});
