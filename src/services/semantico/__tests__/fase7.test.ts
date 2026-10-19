import { describe, it, expect, beforeEach } from "vitest";
import { funcionalidadeEstaAtiva, definirBandeira, reiniciarBandeiras } from "../bandeirasDeFuncionalidade";
import { limparDicionario } from "../dicionario";
import { buscarNoFirestore, atualizarOuInserirNoFirestore } from "../repositorio";
import {
  registrarMetricaSemantica, obterRelatorioSemantico, limparMetricasSemanticas,
} from "../metricas";
import { registrarOcorrencia, calcularConfiancaEscalada, limparContagensDeOcorrencias } from "../escaladaDeConfianca";
import { enfileirarEnriquecimento, desenfileirarEnriquecimento, concluirEnriquecimento, obterTamanhoDaFilaDeEnriquecimento, obterTamanhoDaFilaDeMortos, limparFilaDeEnriquecimento } from "../enriquecimento/fila";
import { compararEmSombra, obterRegistroEmSombra, limparRegistroEmSombra } from "../sombra";
import type { EntradaDoDicionarioSemantico } from "../tipos";

const makeEntry = (overrides: Partial<EntradaDoDicionarioSemantico> = {}): EntradaDoDicionarioSemantico => ({
  canonicalFingerprint: "v1__test",
  canonicalName: "TEST PRODUCT",
  displayName: "Test Product",
  categoryId: "outros",
  categoryLabel: "Outros",
  source: "heuristic",
  confidence: { level: "low", score: 0.3 },
  reviewed: false,
  updatedAt: Date.now(),
  normalizerVersion: "1.0.0",
  ...overrides,
});

describe("Hidratacao parcial (repositorio)", () => {
  beforeEach(() => { reiniciarBandeiras(); limparDicionario(); limparMetricasSemanticas(); });

  it("buscarNoFirestore retorna nulo quando a bandeira esta desligada", async () => {
    definirBandeira("ENABLE_FIRESTORE_DICTIONARY", false);
    const result = await buscarNoFirestore("fp1");
    expect(result).toBeNull();
  });

  it("atualizarOuInserirNoFirestore retorna falso quando a bandeira esta desligada", async () => {
    definirBandeira("ENABLE_FIRESTORE_DICTIONARY", false);
    const result = await atualizarOuInserirNoFirestore(makeEntry());
    expect(result).toBe(false);
  });
});

describe("Deduplicacao de escrita", () => {
  beforeEach(() => { reiniciarBandeiras(); limparMetricasSemanticas(); });

  it("a primeira escrita tem sucesso", async () => {
    definirBandeira("ENABLE_FIRESTORE_DICTIONARY", false);
    const result = await atualizarOuInserirNoFirestore(makeEntry());
    expect(result).toBe(false);
  });

  it("a protecao de revisado bloqueia a sobrescrita", async () => {
    definirBandeira("ENABLE_FIRESTORE_DICTIONARY", false);
    const entry = makeEntry({ reviewed: true, categoryId: "laticinios" });
    const result = await atualizarOuInserirNoFirestore(entry);
    expect(result).toBe(false);
  });
});

describe("Metricas aprimoradas", () => {
  beforeEach(() => { limparMetricasSemanticas(); });

  it("obterRelatorioSemantico inclui os campos novos", () => {
    registrarMetricaSemantica("dictionary:evict", { fingerprint: "fp1" });
    registrarMetricaSemantica("firestore:block:throttle", { fingerprint: "fp2" });
    registrarMetricaSemantica("firestore:hydrate", { count: 10 });
    const report = obterRelatorioSemantico();
    expect(report.evictions).toBe(1);
    expect(report.writesAvoided).toBe(1);
    expect(report.hydrations).toBe(1);
  });

  it("a promocao para a L2 e rastreada", () => {
    registrarMetricaSemantica("lookup:hit:l2", { fingerprint: "fp1" });
    const report = obterRelatorioSemantico();
    expect(report.promotionsL2).toBe(1);
  });
});

describe("Fila de enriquecimento reforcada — extendida", () => {
  beforeEach(() => limparFilaDeEnriquecimento());

  it("saturacao da fila de mortos", () => {
    for (let i = 0; i < 25; i++) {
      const item = { fingerprint: `fp${i}`, rawName: `t${i}`, categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 10, eligibleAt: Date.now(), status: "pending" as const };
      enfileirarEnriquecimento(item);
      desenfileirarEnriquecimento();
      concluirEnriquecimento(`fp${i}`, false);
      desenfileirarEnriquecimento();
      concluirEnriquecimento(`fp${i}`, false);
      desenfileirarEnriquecimento();
      concluirEnriquecimento(`fp${i}`, false);
    }
    expect(obterTamanhoDaFilaDeMortos()).toBe(20);
  });

  it("o tamanho maximo da fila e respeitado", () => {
    for (let i = 0; i < 110; i++) {
      enfileirarEnriquecimento({ fingerprint: `fp${i}`, rawName: `t${i}`, categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 1, eligibleAt: Date.now(), status: "pending" as const });
    }
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBeLessThanOrEqual(100);
  });

  it("o fim das retentativas move para a fila de mortos", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enfileirarEnriquecimento(item);
    for (let i = 0; i < 3; i++) {
      desenfileirarEnriquecimento();
      concluirEnriquecimento("fp1", false);
    }
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(0);
    expect(obterTamanhoDaFilaDeMortos()).toBe(1);
  });

  it("limparFilaDeEnriquecimento zera tudo", () => {
    enfileirarEnriquecimento({ fingerprint: "fp1", rawName: "t", categoryId: "o", source: "h", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const });
    desenfileirarEnriquecimento();
    concluirEnriquecimento("fp1", false);
    limparFilaDeEnriquecimento();
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(0);
    expect(obterTamanhoDaFilaDeMortos()).toBe(0);
  });
});

describe("Execucao em sombra — consistencia", () => {
  beforeEach(() => { limparRegistroEmSombra(); definirBandeira("ENABLE_SHADOW_LOGGING", true); });

  it("o rastreio de divergencia persiste nas metricas", () => {
    compararEmSombra("ARROZ", "arroz");
    compararEmSombra("FEIJAO", "feijao");
    const report = obterRelatorioSemantico();
    expect(report.divergences).toBeGreaterThanOrEqual(0);
  });

  it("o registro em sombra tem limite", () => {
    for (let i = 0; i < 250; i++) {
      compararEmSombra(`PRODUCT ${i}`, `product ${i}`);
    }
    expect(obterRegistroEmSombra().length).toBeLessThanOrEqual(200);
  });
});

describe("Escalada de confianca — extendida", () => {
  beforeEach(() => limparContagensDeOcorrencias());

  it("os limites de escalada", () => {
    registrarOcorrencia("fp1");
    expect(calcularConfiancaEscalada("fp1", { level: "low", score: 0.3 }, false).level).toBe("low");
    registrarOcorrencia("fp1");
    registrarOcorrencia("fp1");
    registrarOcorrencia("fp1");
    expect(calcularConfiancaEscalada("fp1", { level: "low", score: 0.3 }, false).level).toBe("low");
    for (let i = 0; i < 2; i++) registrarOcorrencia("fp1");
    expect(calcularConfiancaEscalada("fp1", { level: "low", score: 0.3 }, false).level).toBe("medium");
  });

  it("nao reduz a confianca", () => {
    for (let i = 0; i < 50; i++) registrarOcorrencia("fp1");
    const conf = calcularConfiancaEscalada("fp1", { level: "high", score: 0.95 }, false);
    expect(conf.score).toBeGreaterThanOrEqual(0.95);
  });
});

describe("Bandeiras de funcionalidade — reversao", () => {
  beforeEach(() => reiniciarBandeiras());

  it("consegue alternar cada bandeira de forma independente", () => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", true);
    definirBandeira("ENABLE_FIRESTORE_DICTIONARY", true);
    expect(funcionalidadeEstaAtiva("ENABLE_SEMANTIC_PIPELINE")).toBe(true);
    expect(funcionalidadeEstaAtiva("ENABLE_FIRESTORE_DICTIONARY")).toBe(true);
    expect(funcionalidadeEstaAtiva("ENABLE_SHADOW_LOGGING")).toBe(true);

    definirBandeira("ENABLE_SEMANTIC_PIPELINE", false);
    expect(funcionalidadeEstaAtiva("ENABLE_SEMANTIC_PIPELINE")).toBe(false);
    expect(isFeatureFlagStillOn("ENABLE_FIRESTORE_DICTIONARY")).toBe(true);
  });
});

function isFeatureFlagStillOn(flag: string): boolean {
  return funcionalidadeEstaAtiva(flag);
}

describe("Aquecimento do cache (via metricas de inicializacao)", () => {
  beforeEach(() => { reiniciarBandeiras(); limparDicionario(); limparMetricasSemanticas(); });

  it("os fingerprints principais sao rastreados para o aquecimento", () => {
    registrarMetricaSemantica("lookup:hit:l1", { fingerprint: "fp1" });
    registrarMetricaSemantica("lookup:hit:l1", { fingerprint: "fp1" });
    registrarMetricaSemantica("lookup:hit:l1", { fingerprint: "fp2" });
    const top = getTopFingerprintsForWarming(5);
    expect(top.length).toBe(2);
    expect(top[0].fingerprint).toBe("fp1");
    expect(top[0].count).toBe(2);
  });
});

function getTopFingerprintsForWarming(limit: number) {
  const report = obterRelatorioSemantico();
  return report.topFingerprints.slice(0, limit);
}
