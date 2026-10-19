import { describe, it, expect, beforeEach } from "vitest";
import {
  funcionalidadeEstaAtiva, definirBandeira, reiniciarBandeiras, obterTodasAsBandeiras,
} from "../bandeirasDeFuncionalidade";
import {
  buscarSemantica, registrarAPartirDoBruto, atualizarOuInserirEntrada, limparDicionario, obterTamanhoDaCamada1, obterEstatisticasDoDicionario,
} from "../dicionario";
import {
  registrarMetricaSemantica, obterRelatorioSemantico, limparMetricasSemanticas,
} from "../metricas";
import { registrarOcorrencia, calcularConfiancaEscalada, limparContagensDeOcorrencias } from "../escaladaDeConfianca";
import {
  enfileirarEnriquecimento, desenfileirarEnriquecimento, concluirEnriquecimento,
  obterTamanhoDaFilaDeEnriquecimento, obterTamanhoDaFilaDeMortos, limparFilaDeEnriquecimento,
} from "../enriquecimento/fila";
import { calcularPrioridade } from "../enriquecimento/prioridade";
import { removerAcentos, removerCaracteresInvisiveis, recolherEspacosEmBranco, ehEan } from "../utilitariosDeTexto";
import { compararEmSombra, obterRegistroEmSombra, limparRegistroEmSombra, obterTaxaDeDivergencia } from "../sombra";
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

describe("Bandeiras de funcionalidade — granular", () => {
  beforeEach(() => reiniciarBandeiras());

  it("possui todas as bandeiras esperadas", () => {
    const flags = obterTodasAsBandeiras();
    expect(flags).toHaveProperty("ENABLE_SEMANTIC_PIPELINE");
    expect(flags).toHaveProperty("ENABLE_SHADOW_LOGGING");
    expect(flags).toHaveProperty("ENABLE_FIRESTORE_DICTIONARY");
    expect(flags).toHaveProperty("ENABLE_HYDRATION_ON_BOOT");
    expect(flags).toHaveProperty("ENABLE_ENRICHMENT_QUEUE");
    expect(flags).toHaveProperty("ENABLE_REVISION_HISTORY");
    expect(flags).toHaveProperty("ENABLE_RUNTIME_METRICS");
    expect(flags).toHaveProperty("ENABLE_CONFIDENCE_ESCALATION");
  });

  it("reiniciarBandeiras restaura os padroes", () => {
    definirBandeira("ENABLE_SEMANTIC_PIPELINE", false);
    definirBandeira("ENABLE_FIRESTORE_DICTIONARY", true);
    reiniciarBandeiras();
    expect(funcionalidadeEstaAtiva("ENABLE_SEMANTIC_PIPELINE")).toBe(true);
    expect(funcionalidadeEstaAtiva("ENABLE_FIRESTORE_DICTIONARY")).toBe(false);
  });

  it("bandeira desconhecida retorna falso", () => {
    expect(funcionalidadeEstaAtiva("UNKNOWN")).toBe(false);
  });
});

describe("Dicionario L1/L2", () => {
  beforeEach(() => { limparDicionario(); limparMetricasSemanticas(); });

  it("registrarAPartirDoBruto cria entrada na L1", () => {
    registrarAPartirDoBruto("TEST", "outros", "Outros");
    expect(obterTamanhoDaCamada1()).toBe(1);
  });

  it("buscarSemantica acerta na L1", async () => {
    registrarAPartirDoBruto("TEST", "outros", "Outros");
    const result = await buscarSemantica("TEST");
    expect(result.acerto).toBe(true);
    expect(result.fingerprint).toBeTruthy();
  });

  it("buscarSemantica erra em produto desconhecido", async () => {
    const result = await buscarSemantica("UNKNOWN PRODUCT");
    expect(result.acerto).toBe(false);
  });

  it("atualizarOuInserirEntrada respeita a protecao de revisado", () => {
    const reviewed = makeEntry({ reviewed: true, categoryId: "laticinios" });
    atualizarOuInserirEntrada(reviewed);
    const attempt = makeEntry({ canonicalFingerprint: "v1__test", categoryId: "mercearia", source: "heuristic" });
    const result = atualizarOuInserirEntrada(attempt);
    expect(result.categoryId).toBe("laticinios");
  });

  it("atualizarOuInserirEntrada respeita a protecao de manual", () => {
    const manual = makeEntry({ source: "manual", categoryId: "laticinios" });
    atualizarOuInserirEntrada(manual);
    const attempt = makeEntry({ canonicalFingerprint: "v1__test", categoryId: "mercearia", source: "heuristic" });
    const result = atualizarOuInserirEntrada(attempt);
    expect(result.categoryId).toBe("laticinios");
  });

  it("a expurgao da L1 funciona", () => {
    for (let i = 0; i < 510; i++) {
      registrarAPartirDoBruto(`PRODUCT_${i}`, "outros", "Outros");
    }
    expect(obterTamanhoDaCamada1()).toBeLessThanOrEqual(500);
  });

  it("obterEstatisticasDoDicionario retorna a informacao correta", () => {
    registrarAPartirDoBruto("TEST", "outros", "Outros");
    const stats = obterEstatisticasDoDicionario();
    expect(stats.l1Size).toBe(1);
    expect(stats.maxL1).toBe(500);
  });

  it("limparDicionario esvazia a L1", () => {
    registrarAPartirDoBruto("TEST", "outros", "Outros");
    limparDicionario();
    expect(obterTamanhoDaCamada1()).toBe(0);
  });
});

describe("Metricas aprimoradas", () => {
  beforeEach(() => { limparMetricasSemanticas(); });

  it("obterRelatorioSemantico retorna o relatorio completo", () => {
    registrarMetricaSemantica("lookup:hit:l1", { fingerprint: "fp1" });
    registrarMetricaSemantica("lookup:miss", { fingerprint: "fp2" });
    registrarMetricaSemantica("shadow:divergence");
    registrarMetricaSemantica("dictionary:register", { fingerprint: "fp3" });
    registrarMetricaSemantica("confidence:escalate", { fingerprint: "fp1" });

    const report = obterRelatorioSemantico();
    expect(report.hits).toBe(1);
    expect(report.misses).toBe(1);
    expect(report.divergences).toBe(1);
    expect(report.dictionaryGrowth).toBe(1);
    expect(report.confidenceEscalations).toBe(1);
  });

  it("obterTaxaDeAcertoDaCamada1 funciona", () => {
    registrarMetricaSemantica("lookup:hit:l1", { fingerprint: "fp1" });
    registrarMetricaSemantica("lookup:miss", { fingerprint: "fp2" });
    expect(obterRelatorioSemantico().l1Hits).toBe(1);
  });
});

describe("Escalada de confianca", () => {
  beforeEach(() => limparContagensDeOcorrencias());

  it("eleva conforme as ocorrencias", () => {
    for (let i = 0; i < 5; i++) registrarOcorrencia("fp1");
    const conf = calcularConfiancaEscalada("fp1", { level: "low", score: 0.3 }, false);
    expect(conf.level).toBe("medium");
    expect(conf.score).toBeGreaterThanOrEqual(0.6);
  });

  it("nao eleva entradas revisadas", () => {
    for (let i = 0; i < 50; i++) registrarOcorrencia("fp2");
    const conf = calcularConfiancaEscalada("fp2", { level: "low", score: 0.3 }, true);
    expect(conf.level).toBe("low");
  });
});

describe("Fila de enriquecimento reforcada", () => {
  beforeEach(() => limparFilaDeEnriquecimento());

  it("enfileirar + desenfileirar funciona", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enfileirarEnriquecimento(item);
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(1);
    const job = desenfileirarEnriquecimento();
    expect(job).not.toBeNull();
    expect(job!.item.fingerprint).toBe("fp1");
  });

  it("deduplica por fingerprint", () => {
    const item1 = { fingerprint: "fp1", rawName: "t1", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 3, eligibleAt: Date.now(), status: "pending" as const };
    const item2 = { fingerprint: "fp1", rawName: "t2", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enfileirarEnriquecimento(item1);
    enfileirarEnriquecimento(item2);
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(1);
  });

  it("vai para a fila de mortos apos o maximo de retentativas", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enfileirarEnriquecimento(item);
    desenfileirarEnriquecimento();
    concluirEnriquecimento("fp1", false);
    desenfileirarEnriquecimento();
    concluirEnriquecimento("fp1", false);
    desenfileirarEnriquecimento();
    concluirEnriquecimento("fp1", false);
    expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(0);
    expect(obterTamanhoDaFilaDeMortos()).toBe(1);
  });

  it("o periodo de espera impede enfileiramento rapido", () => {
    const item = { fingerprint: "fp1", rawName: "test", categoryId: "outros", source: "heuristic", confidence: { level: "low", score: 0.3 }, occurrences: 5, eligibleAt: Date.now(), status: "pending" as const };
    enfileirarEnriquecimento(item);
    desenfileirarEnriquecimento();
    concluirEnriquecimento("fp1", false);
    const result = enfileirarEnriquecimento(item);
    expect(result).toBe(false);
  });
});

describe("Comparacao em sombra", () => {
  beforeEach(() => { limparRegistroEmSombra(); definirBandeira("ENABLE_SHADOW_LOGGING", true); });

  it("registra as comparacoes", () => {
    compararEmSombra("A", "a");
    expect(obterRegistroEmSombra()).toHaveLength(1);
  });

  it("quando desativado, retorna nulo", () => {
    definirBandeira("ENABLE_SHADOW_LOGGING", false);
    expect(compararEmSombra("A", "a")).toBeNull();
  });

  it("a taxa de divergencia funciona", () => {
    compararEmSombra("A", "a");
    compararEmSombra("B", "b");
    expect(obterTaxaDeDivergencia()).toBeGreaterThanOrEqual(0);
  });
});

describe("utilitarios de texto", () => {
  it("removerAcentos", () => {
    expect(removerAcentos("café")).toBe("cafe");
    expect(removerAcentos("AÇÃO")).toBe("ACAO");
  });

  it("removerCaracteresInvisiveis", () => {
    expect(removerCaracteresInvisiveis("<b>x</b>")).toBe(" x ");
    expect(removerCaracteresInvisiveis("a\tb")).toBe("a b");
  });

  it("recolherEspacosEmBranco", () => {
    expect(recolherEspacosEmBranco("  a  b  ")).toBe("a b");
  });

  it("ehEan", () => {
    expect(ehEan("7891025301511")).toBe(true);
    expect(ehEan("abc")).toBe(false);
  });
});

describe("Prioridade de enriquecimento", () => {
  it("alta com 20+ ocorrencias", () => {
    const item = { occurrences: 25, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "t", categoryId: "o", source: "h", status: "pending" as const };
    expect(calcularPrioridade(item)).toBe("high");
  });

  it("media com 5+ ocorrencias", () => {
    const item = { occurrences: 7, confidence: { level: "low", score: 0.3 }, eligibleAt: Date.now(), fingerprint: "fp", rawName: "t", categoryId: "o", source: "h", status: "pending" as const };
    expect(calcularPrioridade(item)).toBe("medium");
  });
});
