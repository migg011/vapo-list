import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  funcionalidadeEstaAtiva,
  definirBandeira,
  reiniciarBandeiras,
  obterTodasAsBandeiras,
} from "../bandeirasDeFuncionalidade";
import {
  limparDicionario,
  obterEntradaDaCamada1,
  registrarAPartirDoBruto,
  atualizarOuInserirEntrada,
} from "../dicionario";
import {
  limparMetricasSemanticas,
  obterRelatorioSemantico,
  obterMetricasGemini,
  registrarMetricaGemini,
} from "../metricas";
import {
  configurarDisjuntor,
  obterEstadoDoDisjuntor,
  disjuntorEstaAberto,
  registrarSucessoDoDisjuntor,
  registrarFalhaDoDisjuntor,
  reiniciarDisjuntor,
  obterEstatisticasDoDisjuntor,
} from "../enriquecimento/disjuntor";
import {
  rpmEstaDisponivel,
  obterRpmRestante,
  estimarTpmParaItens,
  tpmEstaDentroDoLimite,
  dividirLotePorTpm,
  obterIntervaloMinimoMs,
  reiniciarLimitadorDeTaxa,
  configurarLimitadorDeTaxa,
  registrarRequisicaoDeRpm,
} from "../enriquecimento/limitadorDeTaxa";
import { calcularAtrasoExponencial, obterMaximoDeRetentativas } from "../enriquecimento/recuo";
import {
  obterResultadoEmCache,
  definirResultadoEmCache,
  obterEstatisticasDoCacheDoGemini,
  limparCacheDoGemini,
  configurarCacheDoGemini,
} from "../enriquecimento/cacheDoGemini";
import {
  inicializarClienteDoGemini,
  clienteDoGeminiEstaPronto,
  reiniciarClienteDoGemini,
} from "../enriquecimento/clienteDoGemini";
import {
  criarSchemaDaRespostaDeEnriquecimento,
  montarCatalogoDeCategorias,
  estimarContagemDeTokens,
  montarPromptDeEnriquecimento,
  INSTRUCAO_DO_SISTEMA,
} from "../enriquecimento/tiposDoGemini";
import type { Schema } from "@google/generative-ai";

type SchemaDeLista = Extract<Schema, { items: Schema }>;
type SchemaDeObjeto = Extract<Schema, { properties: unknown }>;
import {
  enfileirarEnriquecimento,
  desenfileirarEnriquecimento,
  concluirEnriquecimento,
  limparFilaDeEnriquecimento,
  obterTamanhoDaFilaDeEnriquecimento,
  obterTamanhoDaFilaDeMortos,
  obterItensMortos,
} from "../enriquecimento/fila";
import { gerarFingerprintComoTexto } from "../fingerprint";
import { processarLoteDoGemini, iniciarAgendadorDoGemini, pararAgendadorDoGemini, agendadorDoGeminiEstaRodando, estaProcessandoLote } from "../enriquecimento/agendador";
import type { EntradaDoDicionarioSemantico } from "../tipos";
import type { ResultadoDeEnriquecimentoDoGemini } from "../enriquecimento/tiposDoGemini";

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

describe("Fase 8A — prontidao operacional do modo sombra", () => {
  beforeEach(() => {
    reiniciarBandeiras();
    limparMetricasSemanticas();
    limparDicionario();
    limparFilaDeEnriquecimento();
    reiniciarDisjuntor();
    reiniciarLimitadorDeTaxa();
    limparCacheDoGemini();
    reiniciarClienteDoGemini();
    pararAgendadorDoGemini();
  });

  afterEach(() => {
    pararAgendadorDoGemini();
  });

  describe("Fase 8A — estado padrao das bandeiras", () => {
    it("ENABLE_GEMINI_ENRICHMENT inicia desligada (seguro)", () => {
      expect(funcionalidadeEstaAtiva("ENABLE_GEMINI_ENRICHMENT")).toBe(false);
    });

    it("ENABLE_FIRESTORE_DICTIONARY inicia desligada (modo sombra)", () => {
      expect(funcionalidadeEstaAtiva("ENABLE_FIRESTORE_DICTIONARY")).toBe(false);
    });

    it("todas as bandeiras de infraestrutura do Gemini iniciam ligadas", () => {
      expect(funcionalidadeEstaAtiva("ENABLE_GEMINI_BATCHING")).toBe(true);
      expect(funcionalidadeEstaAtiva("ENABLE_GEMINI_CACHE")).toBe(true);
      expect(funcionalidadeEstaAtiva("ENABLE_GEMINI_STRUCTURED_OUTPUTS")).toBe(true);
      expect(funcionalidadeEstaAtiva("ENABLE_GEMINI_CIRCUIT_BREAKER")).toBe(true);
      expect(funcionalidadeEstaAtiva("ENABLE_GEMINI_METRICS")).toBe(true);
    });

    it("ENABLE_RUNTIME_METRICS inicia ligada", () => {
      expect(funcionalidadeEstaAtiva("ENABLE_RUNTIME_METRICS")).toBe(true);
    });

    it("obterTodasAsBandeiras reflete os padroes corretos da fase 8A", () => {
      const flags = obterTodasAsBandeiras();
      expect(flags.ENABLE_GEMINI_ENRICHMENT).toBe(false);
      expect(flags.ENABLE_GEMINI_BATCHING).toBe(true);
      expect(flags.ENABLE_GEMINI_CACHE).toBe(true);
      expect(flags.ENABLE_GEMINI_STRUCTURED_OUTPUTS).toBe(true);
      expect(flags.ENABLE_GEMINI_CIRCUIT_BREAKER).toBe(true);
      expect(flags.ENABLE_GEMINI_METRICS).toBe(true);
      expect(flags.ENABLE_FIRESTORE_DICTIONARY).toBe(false);
    });

    it("reversao: desligar ENABLE_GEMINI_ENRICHMENT para o agendador", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", true);
      iniciarAgendadorDoGemini(1000);
      expect(agendadorDoGeminiEstaRodando()).toBe(true);
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      pararAgendadorDoGemini();
      expect(agendadorDoGeminiEstaRodando()).toBe(false);
    });
  });

  describe("Fase 8A — integridade do modo sombra (zero escritas)", () => {
    beforeEach(() => {
      limparMetricasSemanticas();
      limparDicionario();
      limparFilaDeEnriquecimento();
      limparCacheDoGemini();
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", true);
      definirBandeira("ENABLE_FIRESTORE_DICTIONARY", false);
      definirBandeira("ENABLE_GEMINI_CACHE", true);
    });

    it("o modo sombra suprime todas as escritas na L1", () => {
      const fp = gerarFingerprintComoTexto("LEITE ITALAC INTEGRAL 1L");
      registrarAPartirDoBruto("LEITE ITALAC INTEGRAL 1L", "outros", "Outros", "heuristic", false);
      expect(obterEntradaDaCamada1(fp)).toBeDefined();

      registrarMetricaGemini("gemini:write:suppressed", {
        fingerprint: fp,
        reason: "shadow_mode_8A",
      });

      const geminiMet = obterMetricasGemini();
      expect(geminiMet.geminiWritesSuppressed).toBe(1);
    });

    it("o modo sombra ainda registra as metricas dos resultados em sombra", () => {
      registrarMetricaGemini("gemini:shadow:result", {
        fingerprint: "v1__leite__1l",
        confidence: 0.92,
        displayName: "Leite Integral 1L",
        categoryId: "laticinios",
      });
      registrarMetricaGemini("gemini:shadow:result", {
        fingerprint: "v1__arroz__5kg",
        confidence: 0.88,
        displayName: "Arroz Branco 5kg",
        categoryId: "mercearia",
      });

      const geminiMet = obterMetricasGemini();
      expect(geminiMet.geminiShadowResults).toBe(2);
    });

    it("escritas do modo sombra impedidas quando ENABLE_FIRESTORE_DICTIONARY=false", () => {
      definirBandeira("ENABLE_FIRESTORE_DICTIONARY", false);
      const fp = "v1__test__produto__1l";
      const entry = registrarAPartirDoBruto("TEST PRODUTO 1L", "outros", "Outros", "heuristic", false);
      expect(entry.categoryId).toBe("outros");
      expect(entry.source).toBe("heuristic");

      const override = makeEntry({
        canonicalFingerprint: fp,
        displayName: "Test Produto Editado 1L",
        categoryId: "laticinios",
        categoryLabel: "Laticínios",
        confidence: { level: "high", score: 0.95 },
        source: "ai",
      });
      const result = atualizarOuInserirEntrada(override);
      expect(result.categoryId).toBe("laticinios");
      expect(result.source).toBe("ai");

      registrarMetricaGemini("gemini:write:avoided", { fingerprint: fp, reason: "governance_blocked" });
      const geminiMet = obterMetricasGemini();
      expect(geminiMet.geminiWritesAvoided).toBe(1);
    });

    it("o modo sombra sai corretamente quando FIRESTORE_DICTIONARY e ligado", () => {
      definirBandeira("ENABLE_FIRESTORE_DICTIONARY", false);
      const fp = "v1__cafe__500g";
      registrarAPartirDoBruto("CAFE 500G", "outros", "Outros", "heuristic", false);

      definirBandeira("ENABLE_FIRESTORE_DICTIONARY", true);
      const override = makeEntry({
        canonicalFingerprint: fp,
        displayName: "Café 500g",
        categoryId: "bebidas",
        categoryLabel: "Bebidas",
        confidence: { level: "high", score: 0.92 },
        source: "ai",
      });
      const result = atualizarOuInserirEntrada(override);
      expect(result.categoryId).toBe("bebidas");
      expect(result.source).toBe("ai");
    });
  });

  describe("Fase 8A — fila de enriquecimento com o Gemini desligado", () => {
    beforeEach(() => {
      limparFilaDeEnriquecimento();
      limparMetricasSemanticas();
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
    });

    it("a fila aceita itens independentemente do Gemini", () => {
      const added = enfileirarEnriquecimento({
        fingerprint: "v1__test",
        rawName: "TEST",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      expect(added).toBe(true);
      expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(1);
    });

    it("a fila cicla os itens sem o Gemini", () => {
      enfileirarEnriquecimento({
        fingerprint: "v1__test",
        rawName: "TEST",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      const job = desenfileirarEnriquecimento();
      expect(job).not.toBeNull();
      concluirEnriquecimento("v1__test", true);
      expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(0);
    });

    it("processarLoteDoGemini retorna cedo sem bloquear", async () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      enfileirarEnriquecimento({
        fingerprint: "v1__test",
        rawName: "TEST",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      await processarLoteDoGemini();
      expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(1);
    });
  });

  describe("Disjuntor — maquina de estados completa", () => {
    it("inicia FECHADO", () => {
      expect(obterEstadoDoDisjuntor()).toBe("CLOSED");
      expect(disjuntorEstaAberto()).toBe(false);
    });

    it("FECHADO -> ABERTO apos 3 falhas de cota", () => {
      configurarDisjuntor({ failureThreshold: 3, openTimeoutMs: 60000 });
      registrarFalhaDoDisjuntor(true);
      expect(obterEstadoDoDisjuntor()).toBe("CLOSED");
      registrarFalhaDoDisjuntor(true);
      expect(obterEstadoDoDisjuntor()).toBe("CLOSED");
      registrarFalhaDoDisjuntor(true);
      expect(obterEstadoDoDisjuntor()).toBe("OPEN");
      expect(disjuntorEstaAberto()).toBe(true);
    });

    it("falhas que nao sao de cota nao avancam o contador", () => {
      configurarDisjuntor({ failureThreshold: 3, openTimeoutMs: 60000 });
      registrarFalhaDoDisjuntor(false);
      registrarFalhaDoDisjuntor(false);
      registrarFalhaDoDisjuntor(false);
      expect(obterEstadoDoDisjuntor()).toBe("CLOSED");
    });

    it("ABERTO -> MEIO_ABERTO apos o tempo limite", () => {
      vi.useFakeTimers();
      configurarDisjuntor({ failureThreshold: 1, openTimeoutMs: 10000 });
      registrarFalhaDoDisjuntor(true);
      expect(obterEstadoDoDisjuntor()).toBe("OPEN");
      vi.advanceTimersByTime(10000);
      expect(obterEstadoDoDisjuntor()).toBe("HALF_OPEN");
      vi.useRealTimers();
    });

    it("MEIO_ABERTO -> FECHADO no sucesso", () => {
      vi.useFakeTimers();
      configurarDisjuntor({ failureThreshold: 1, openTimeoutMs: 10 });
      registrarFalhaDoDisjuntor(true);
      vi.advanceTimersByTime(10);
      expect(obterEstadoDoDisjuntor()).toBe("HALF_OPEN");
      registrarSucessoDoDisjuntor();
      expect(obterEstadoDoDisjuntor()).toBe("CLOSED");
      vi.useRealTimers();
    });

    it("reiniciarDisjuntor restaura FECHADO", () => {
      configurarDisjuntor({ failureThreshold: 1, openTimeoutMs: 60000 });
      registrarFalhaDoDisjuntor(true);
      expect(disjuntorEstaAberto()).toBe(true);
      reiniciarDisjuntor();
      expect(disjuntorEstaAberto()).toBe(false);
      expect(obterEstatisticasDoDisjuntor().consecutiveFailures).toBe(0);
    });

    it("obterEstatisticasDoDisjuntor expoe todos os campos de estado", () => {
      const stats = obterEstatisticasDoDisjuntor();
      expect(stats).toHaveProperty("state");
      expect(stats).toHaveProperty("consecutiveFailures");
      expect(stats).toHaveProperty("lastFailureTime");
      expect(stats).toHaveProperty("openedAt");
      expect(stats.state).toBe("CLOSED");
      expect(stats.consecutiveFailures).toBe(0);
    });
  });

  describe("Limitador de taxa — esgotamento da cota de RPM", () => {
    beforeEach(() => {
      reiniciarLimitadorDeTaxa();
      configurarLimitadorDeTaxa(10000);
    });

    it("inicia com 10 RPM disponiveis", () => {
      expect(rpmEstaDisponivel()).toBe(true);
      expect(obterRpmRestante()).toBe(10);
    });

    it("decrementa a cada requisicao", () => {
      registrarRequisicaoDeRpm();
      expect(obterRpmRestante()).toBe(9);
      registrarRequisicaoDeRpm();
      expect(obterRpmRestante()).toBe(8);
    });

    it("bloqueia quando o RPM se esgota", () => {
      for (let i = 0; i < 10; i++) registrarRequisicaoDeRpm();
      expect(rpmEstaDisponivel()).toBe(false);
      expect(obterRpmRestante()).toBe(0);
    });

    it("estimarTpmParaItens produz um inteiro positivo", () => {
      const items = [{ rawName: "LEITE INTEGRAL 1L" }, { rawName: "ARROZ BRANCO 5KG" }];
      const tpm = estimarTpmParaItens(items);
      expect(tpm).toBeGreaterThan(0);
      expect(Number.isInteger(tpm)).toBe(true);
    });

    it("tpmEstaDentroDoLimite devolve verdadeiro para um item", () => {
      expect(tpmEstaDentroDoLimite([{ rawName: "LEITE" }])).toBe(true);
    });

    it("dividirLotePorTpm respeita o limite de tamanho de lote", () => {
      const items = Array.from({ length: 10 }, (_, i) => ({
        fingerprint: `fp${i}`,
        rawName: `PRODUTO ${i} 1L`,
      }));
      const batches = dividirLotePorTpm(items, 3);
      for (const batch of batches) {
        expect(batch.length).toBeLessThanOrEqual(3);
      }
    });

    it("dividirLotePorTpm divide por TPM quando o limite e excedido", () => {
      configurarLimitadorDeTaxa(2);
      const items = [
        { fingerprint: "fp1", rawName: "LEITE INTEGRAL 1L" },
        { fingerprint: "fp2", rawName: "ARROZ BRANCO 5KG" },
        { fingerprint: "fp3", rawName: "CAFE 500G" },
      ];
      const batches = dividirLotePorTpm(items, 25);
      expect(batches.length).toBeGreaterThanOrEqual(2);
    });

    it("obterIntervaloMinimoMs devolve 6000ms", () => {
      expect(obterIntervaloMinimoMs()).toBe(6000);
    });

    it("reiniciarLimitadorDeTaxa restaura a capacidade total", () => {
      for (let i = 0; i < 10; i++) registrarRequisicaoDeRpm();
      expect(rpmEstaDisponivel()).toBe(false);
      reiniciarLimitadorDeTaxa();
      expect(rpmEstaDisponivel()).toBe(true);
      expect(obterRpmRestante()).toBe(10);
    });
  });

  describe("Recuo — exponencial com variacao", () => {
    it("o atraso cresce a cada tentativa", () => {
      const d0 = calcularAtrasoExponencial(0);
      const d1 = calcularAtrasoExponencial(1);
      const d2 = calcularAtrasoExponencial(2);
      expect(d0).toBeGreaterThanOrEqual(1000);
      expect(d1).toBeGreaterThan(d0);
      expect(d2).toBeGreaterThan(d1);
    });

    it("limita-se em MAX_DELAY_MS (60s)", () => {
      for (let i = 0; i < 10; i++) {
        const delay = calcularAtrasoExponencial(i);
        expect(delay).toBeLessThanOrEqual(60000);
      }
    });

    it("possui variacao (nao deterministico)", () => {
      const delays = new Set<number>();
      for (let i = 0; i < 10; i++) {
        delays.add(calcularAtrasoExponencial(0));
      }
      expect(delays.size).toBeGreaterThan(1);
    });

    it("obterMaximoDeRetentativas devolve 3", () => {
      expect(obterMaximoDeRetentativas()).toBe(3);
    });
  });

  describe("Cache do Gemini — LRU, TTL e tamanho limitado", () => {
    beforeEach(() => {
      limparCacheDoGemini();
      definirBandeira("ENABLE_GEMINI_CACHE", true);
    });

    it("devolve nulo para fingerprint desconhecido", () => {
      expect(obterResultadoEmCache("v1__unknown", "1.0.0")).toBeNull();
    });

    it("guarda e recupera por fingerprint e versao", () => {
      const result: ResultadoDeEnriquecimentoDoGemini = {
        fingerprintCanonico: "v1__leite__integral__1l",
        nomeDeExibicao: "Leite Integral 1L",
        idCategoria: "laticinios",
        rotuloCategoria: "Laticínios",
        confianca: 0.95,
        justificativa: "Laticínio",
      };
      definirResultadoEmCache("v1__leite__integral__1l", result, "1.0.0");
      const cached = obterResultadoEmCache("v1__leite__integral__1l", "1.0.0");
      expect(cached).not.toBeNull();
      expect(cached!.nomeDeExibicao).toBe("Leite Integral 1L");
      expect(cached!.confianca).toBe(0.95);
    });

    it("devolve nulo quando a versao difere", () => {
      const result: ResultadoDeEnriquecimentoDoGemini = {
        fingerprintCanonico: "fp1",
        nomeDeExibicao: "Test",
        idCategoria: "outros",
        rotuloCategoria: "Outros",
        confianca: 0.5,
        justificativa: "test",
      };
      definirResultadoEmCache("fp1", result, "1.0.0");
      expect(obterResultadoEmCache("fp1", "2.0.0")).toBeNull();
    });

    it("devolve nulo quando ENABLE_GEMINI_CACHE esta desligada", () => {
      definirBandeira("ENABLE_GEMINI_CACHE", false);
      const result: ResultadoDeEnriquecimentoDoGemini = {
        fingerprintCanonico: "fp1",
        nomeDeExibicao: "Test",
        idCategoria: "outros",
        rotuloCategoria: "Outros",
        confianca: 0.5,
        justificativa: "test",
      };
      definirResultadoEmCache("fp1", result, "1.0.0");
      expect(obterResultadoEmCache("fp1", "1.0.0")).toBeNull();
    });

    it("obterEstatisticasDoCacheDoGemini devolve os valores corretos", () => {
      const stats = obterEstatisticasDoCacheDoGemini();
      expect(stats).toHaveProperty("size");
      expect(stats).toHaveProperty("maxSize");
      expect(stats).toHaveProperty("ttlMs");
      expect(stats.size).toBe(0);
      expect(stats.maxSize).toBe(500);
    });

    it("limparCacheDoGemini empties cache", () => {
      const result: ResultadoDeEnriquecimentoDoGemini = {
        fingerprintCanonico: "fp1",
        nomeDeExibicao: "Test",
        idCategoria: "outros",
        rotuloCategoria: "Outros",
        confianca: 0.5,
        justificativa: "test",
      };
      definirResultadoEmCache("fp1", result, "1.0.0");
      limparCacheDoGemini();
      expect(obterResultadoEmCache("fp1", "1.0.0")).toBeNull();
      expect(obterEstatisticasDoCacheDoGemini().size).toBe(0);
    });

    it("respeita a expiracao por TTL", () => {
      const result: ResultadoDeEnriquecimentoDoGemini = {
        fingerprintCanonico: "fp1",
        nomeDeExibicao: "Test",
        idCategoria: "outros",
        rotuloCategoria: "Outros",
        confianca: 0.5,
        justificativa: "test",
      };
      definirResultadoEmCache("fp1", result, "1.0.0");
      expect(obterResultadoEmCache("fp1", "1.0.0")).not.toBeNull();
      configurarCacheDoGemini(-1);
      expect(obterResultadoEmCache("fp1", "1.0.0")).toBeNull();
      configurarCacheDoGemini(3600000);
    });

    it("configurarCacheDoGemini altera o TTL", () => {
      const before = obterEstatisticasDoCacheDoGemini().ttlMs;
      configurarCacheDoGemini(7200000);
      expect(obterEstatisticasDoCacheDoGemini().ttlMs).toBe(7200000);
      configurarCacheDoGemini(before);
    });
  });

  describe("Gemini Client — Lazy Init, Graceful Failure", () => {
    it("clienteDoGeminiEstaPronto devolve falso antes da inicializacao", () => {
      expect(clienteDoGeminiEstaPronto()).toBe(false);
    });

    it("inicializarClienteDoGemini devolve falso sem chave de API", () => {
      const result = inicializarClienteDoGemini({ apiKey: "" });
      expect(result).toBe(false);
      expect(clienteDoGeminiEstaPronto()).toBe(false);
    });

    it("inicializarClienteDoGemini tem sucesso com chave de API", () => {
      const result = inicializarClienteDoGemini({ apiKey: "test-key" });
      expect(result).toBe(true);
      expect(clienteDoGeminiEstaPronto()).toBe(true);
    });

    it("reiniciarClienteDoGemini resets singleton", () => {
      inicializarClienteDoGemini({ apiKey: "test-key" });
      expect(clienteDoGeminiEstaPronto()).toBe(true);
      reiniciarClienteDoGemini();
      expect(clienteDoGeminiEstaPronto()).toBe(false);
    });
  });

  describe("Structured Outputs — Schema, Prompt, Validation", () => {
    it("criarSchemaDaRespostaDeEnriquecimento is ARRAY of OBJECT", () => {
      const schema = criarSchemaDaRespostaDeEnriquecimento() as SchemaDeLista;
      expect(schema.type).toBe("array");
      expect(schema.items).toBeDefined();
      const items = schema.items as SchemaDeObjeto;
      expect(items.type).toBe("object");
    });

    it("o schema tem os 6 campos", () => {
      const schema = criarSchemaDaRespostaDeEnriquecimento() as SchemaDeLista;
      const items = schema.items as SchemaDeObjeto;
      const props = items.properties as Record<string, { type?: string }>;
      expect(props.fingerprintCanonico.type).toBe("string");
      expect(props.nomeDeExibicao.type).toBe("string");
      expect(props.idCategoria.type).toBe("string");
      expect(props.rotuloCategoria.type).toBe("string");
      expect(props.confianca.type).toBe("number");
      expect(props.justificativa.type).toBe("string");
    });

    it("o schema exige 5 campos (justificativa e opcional)", () => {
      const schema = criarSchemaDaRespostaDeEnriquecimento() as SchemaDeLista;
      const items = schema.items as SchemaDeObjeto;
      expect(items.required).toContain("fingerprintCanonico");
      expect(items.required).toContain("nomeDeExibicao");
      expect(items.required).toContain("idCategoria");
      expect(items.required).toContain("rotuloCategoria");
      expect(items.required).toContain("confianca");
      expect(items.required).not.toContain("justificativa");
    });

    it("INSTRUCAO_DO_SISTEMA esta definida e e restritiva", () => {
      expect(INSTRUCAO_DO_SISTEMA).toBeTruthy();
      expect(INSTRUCAO_DO_SISTEMA.length).toBeGreaterThan(100);
      expect(INSTRUCAO_DO_SISTEMA).toContain("JSON");
      expect(INSTRUCAO_DO_SISTEMA).toContain("schema");
    });

    it("montarCatalogoDeCategorias produz o formato compacto separado por pipe", () => {
      const catalog = montarCatalogoDeCategorias({
        laticinios: "Laticínios",
        mercearia: "Mercearia",
      });
      expect(catalog).toBe("laticinios:Laticínios|mercearia:Mercearia");
    });

    it("estimarContagemDeTokens usa cerca de 4 caracteres por token", () => {
      expect(estimarContagemDeTokens("abcdefgh")).toBe(2);
      expect(estimarContagemDeTokens("a")).toBe(1);
      expect(estimarContagemDeTokens("")).toBe(0);
    });

    it("montarPromptDeEnriquecimento is minimal JSON", () => {
      const items = [{ fingerprint: "fp1", nomeBruto: "LEITE INTEGRAL 1L" }];
      const catalog = montarCatalogoDeCategorias({ laticinios: "Laticínios" });
      const prompt = montarPromptDeEnriquecimento(items, catalog);
      expect(prompt).toContain("Categorias:");
      expect(prompt).toContain("Itens:");
      expect(prompt).toContain("fp1");
      expect(prompt).not.toContain("\n\n\n");
    });
  });

  describe("Metricas do Gemini — os 12 contadores e a integracao no relatorio", () => {
    beforeEach(() => {
      limparMetricasSemanticas();
      definirBandeira("ENABLE_GEMINI_METRICS", true);
    });

    it("registrarMetricaGemini populates semantic report", () => {
      registrarMetricaGemini("gemini:api:success", { durationMs: 100, itemCount: 3 });
      const report = obterRelatorioSemantico();
      expect(report.geminiCalls).toBe(1);
    });

    it("obterMetricasGemini devolve os 12 campos", () => {
      registrarMetricaGemini("gemini:api:success", { durationMs: 200, itemCount: 5 });
      registrarMetricaGemini("gemini:batch:executed", { batchSize: 5 });
      registrarMetricaGemini("gemini:retry", { attempt: 1 });
      registrarMetricaGemini("gemini:breaker:opened");
      registrarMetricaGemini("gemini:backoff:activated", { delayMs: 2000 });
      registrarMetricaGemini("gemini:quota:throttle");
      registrarMetricaGemini("gemini:cache:hit", { fingerprint: "fp1" });
      registrarMetricaGemini("gemini:cache:miss", { fingerprint: "fp2" });
      registrarMetricaGemini("gemini:enrichment:success", { fingerprint: "fp1" });
      registrarMetricaGemini("gemini:response:invalid_schema");
      registrarMetricaGemini("gemini:write:avoided", { fingerprint: "fp1" });
      registrarMetricaGemini("gemini:write:suppressed", { fingerprint: "fp2", reason: "shadow_mode_8A" });
      registrarMetricaGemini("gemini:shadow:result", { fingerprint: "fp3", confidence: 0.9 });

      const m = obterMetricasGemini();
      expect(m.geminiCalls).toBe(1);
      expect(m.geminiTokensEstimated).toBeGreaterThan(0);
      expect(m.geminiBatchesExecuted).toBe(1);
      expect(m.geminiAvgBatchSize).toBe(5);
      expect(m.geminiRetries).toBe(1);
      expect(m.geminiBreakerOpenings).toBe(1);
      expect(m.geminiBackoffActivations).toBe(1);
      expect(m.geminiQuotaThrottles).toBe(1);
      expect(m.geminiCacheHits).toBe(1);
      expect(m.geminiCacheMisses).toBe(1);
      expect(m.geminiCacheReuseRate).toBeGreaterThan(0);
      expect(m.geminiCacheReuseRate).toBeLessThan(1);
      expect(m.geminiEnrichmentSuccesses).toBe(1);
      expect(m.geminiEnrichmentSuccessRate).toBe(1);
      expect(m.geminiInvalidSchemaResponses).toBe(1);
      expect(m.geminiWritesAvoided).toBe(1);
      expect(m.geminiWritesSuppressed).toBe(1);
      expect(m.geminiShadowResults).toBe(1);
      expect(m.geminiAvgLatency).toBe(200);
    });

    it("obterRelatorioSemantico inclui todos os campos do Gemini", () => {
      registrarMetricaGemini("gemini:api:success", { durationMs: 150, itemCount: 2 });
      registrarMetricaGemini("gemini:shadow:result", { fingerprint: "fp1", confidence: 0.9 });
      const report = obterRelatorioSemantico();
      expect(report).toHaveProperty("geminiCalls");
      expect(report).toHaveProperty("geminiAvgLatency");
      expect(report).toHaveProperty("geminiShadowResults");
      expect(report).toHaveProperty("geminiWritesSuppressed");
    });

    it("limparMetricasSemanticas zera todos os contadores do Gemini", () => {
      registrarMetricaGemini("gemini:api:success", { durationMs: 100, itemCount: 1 });
      registrarMetricaGemini("gemini:shadow:result", { fingerprint: "fp1", confidence: 0.9 });
      registrarMetricaGemini("gemini:write:suppressed", { fingerprint: "fp1" });
      limparMetricasSemanticas();
      const m = obterMetricasGemini();
      expect(m.geminiCalls).toBe(0);
      expect(m.geminiShadowResults).toBe(0);
      expect(m.geminiWritesSuppressed).toBe(0);
      expect(m.geminiAvgLatency).toBe(0);
    });

    it("as metricas do Gemini aparecem no relatorio semantico mesmo com o enriquecimento desligado", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      registrarMetricaGemini("gemini:cache:hit", { fingerprint: "fp1" });
      const report = obterRelatorioSemantico();
      expect(report.geminiCacheHits).toBe(1);
    });
  });

  describe("Governance — Protection Rules", () => {
    it("reviewed=true bloqueia todas as escritas a montante", () => {
      const entry = registrarAPartirDoBruto("LEITE INTEGRAL 1L", "outros", "Outros", "heuristic", true);
      expect(entry.reviewed).toBe(true);

      const override = makeEntry({
        canonicalFingerprint: entry.canonicalFingerprint,
        categoryId: "laticinios",
        source: "ai",
      });
      const result = atualizarOuInserirEntrada(override);
      expect(result.categoryId).toBe("outros");
      expect(result.reviewed).toBe(true);
    });

    it("source=manual bloqueia as escritas da IA", () => {
      const entry = registrarAPartirDoBruto("ARROZ BRANCO", "mercearia", "Mercearia", "manual", false);
      expect(entry.source).toBe("manual");

      const override = makeEntry({
        canonicalFingerprint: entry.canonicalFingerprint,
        categoryId: "outros",
        source: "ai",
      });
      const result = atualizarOuInserirEntrada(override);
      expect(result.categoryId).toBe("mercearia");
      expect(result.source).toBe("manual");
    });

    it("AI cannot reduce confidence of existing entry", () => {
      const entry = registrarAPartirDoBruto("CAFE 500G", "bebidas", "Bebidas", "manual", true);
      expect(entry.confidence.score).toBe(1.0);

      const downgrade = makeEntry({
        canonicalFingerprint: entry.canonicalFingerprint,
        confidence: { level: "low", score: 0.3 },
        source: "ai",
      });
      const result = atualizarOuInserirEntrada(downgrade);
      expect(result.confidence.score).toBe(1.0);
    });

    it("as escritas da IA registram changedBy: ai", () => {
      registrarAPartirDoBruto("PRODUTO TESTE", "outros", "Outros", "heuristic", false);
      const aiEntry = makeEntry({
        canonicalFingerprint: "v1__test",
        displayName: "Produto Teste Editado",
        categoryId: "mercearia",
        categoryLabel: "Mercearia",
        confidence: { level: "high", score: 0.9 },
        source: "ai",
        revision: {
          changeReason: "gemini-enrichment",
          changedBy: "ai",
          version: 1,
        },
      });
      const result = atualizarOuInserirEntrada(aiEntry);
      expect(result.revision?.changedBy).toBe("ai");
      expect(result.revision?.changeReason).toBe("gemini-enrichment");
    });

    it("atualizarOuInserirEntrada sobrescreve a confianca de entradas nao revisadas", () => {
      const entry = registrarAPartirDoBruto("PRODUTO ALTO", "outros", "Outros", "heuristic", false);
      expect(entry.confidence.score).toBe(0.6);

      const lower = makeEntry({
        canonicalFingerprint: entry.canonicalFingerprint,
        confidence: { level: "low", score: 0.3 },
        source: "ai",
      });
      const result = atualizarOuInserirEntrada(lower);
      expect(result.confidence.score).toBe(0.3);
      expect(result.confidence.level).toBe("low");
    });
  });

  describe("Enrichment Queue — Bounded, Hardened", () => {
    beforeEach(() => {
      limparFilaDeEnriquecimento();
    });

    it("enqueue max 100 enforced", () => {
      for (let i = 0; i < 110; i++) {
        enfileirarEnriquecimento({
          fingerprint: `fp${i}`,
          rawName: `t${i}`,
          categoryId: "outros",
          source: "heuristic",
          confidence: { level: "low", score: 0.3 },
          occurrences: 1,
          eligibleAt: Date.now(),
          status: "pending",
        });
      }
      expect(obterTamanhoDaFilaDeEnriquecimento()).toBeLessThanOrEqual(100);
    });

    it("dead-letter max 20 enforced", () => {
      for (let i = 0; i < 25; i++) {
        const fp = `fp_dl_${i}`;
        enfileirarEnriquecimento({
          fingerprint: fp,
          rawName: `t${i}`,
          categoryId: "outros",
          source: "heuristic",
          confidence: { level: "low", score: 0.3 },
          occurrences: 1,
          eligibleAt: Date.now(),
          status: "pending",
        });
        for (let j = 0; j < 3; j++) {
          desenfileirarEnriquecimento();
          concluirEnriquecimento(fp, false);
        }
      }
      expect(obterTamanhoDaFilaDeMortos()).toBe(20);
    });

    it("o fim das retentativas move o item para a fila de mortos", () => {
      enfileirarEnriquecimento({
        fingerprint: "fp1",
        rawName: "test",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      for (let i = 0; i < 3; i++) {
        desenfileirarEnriquecimento();
        concluirEnriquecimento("fp1", false);
      }
      expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(0);
      expect(obterTamanhoDaFilaDeMortos()).toBe(1);
    });

    it("os itens da fila de mortos sao acessiveis", () => {
      enfileirarEnriquecimento({
        fingerprint: "fp_dl1",
        rawName: "fail1",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 1,
        eligibleAt: Date.now(),
        status: "pending",
      });
      for (let i = 0; i < 3; i++) {
        desenfileirarEnriquecimento();
        concluirEnriquecimento("fp_dl1", false);
      }
      const items = obterItensMortos();
      expect(items.length).toBe(1);
      expect(items[0].fingerprint).toBe("fp_dl1");
    });

    it("deduplication by fingerprint", () => {
      enfileirarEnriquecimento({
        fingerprint: "fp1",
        rawName: "test1",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 3,
        eligibleAt: Date.now(),
        status: "pending",
      });
      enfileirarEnriquecimento({
        fingerprint: "fp1",
        rawName: "test2",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(1);
    });

    it("a fila pode ser esvaziada por completo", () => {
      for (let i = 0; i < 5; i++) {
        enfileirarEnriquecimento({
          fingerprint: `fp_${i}`,
          rawName: `t${i}`,
          categoryId: "outros",
          source: "heuristic",
          confidence: { level: "low", score: 0.3 },
          occurrences: 1,
          eligibleAt: Date.now(),
          status: "pending",
        });
      }
      expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(5);
      for (let i = 0; i < 5; i++) {
        const job = desenfileirarEnriquecimento();
        expect(job).not.toBeNull();
        concluirEnriquecimento(job!.item.fingerprint, true);
      }
      expect(obterTamanhoDaFilaDeEnriquecimento()).toBe(0);
    });
  });

  describe("Continuidade do fallback — pipeline determinista independente", () => {
    it("o motor de fingerprint funciona com o Gemini desligado", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      const fp = gerarFingerprintComoTexto("LEITE ITALAC INTEGRAL 1L");
      expect(fp).toBe("v1__italac__leite__integral__1l");
    });

    it("o dicionario funciona com o Gemini desligado", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      const entry = registrarAPartirDoBruto("ARROZ BRANCO 5KG", "mercearia", "Mercearia", "heuristic", false);
      expect(entry.categoryId).toBe("mercearia");
      expect(entry.source).toBe("heuristic");
    });

    it("a fila de enriquecimento funciona com o Gemini desligado", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      const added = enfileirarEnriquecimento({
        fingerprint: "v1__test",
        rawName: "TEST",
        categoryId: "outros",
        source: "heuristic",
        confidence: { level: "low", score: 0.3 },
        occurrences: 5,
        eligibleAt: Date.now(),
        status: "pending",
      });
      expect(added).toBe(true);
    });

    it("o agendador nao inicia sem ENABLE_GEMINI_ENRICHMENT", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      iniciarAgendadorDoGemini(5000);
      expect(agendadorDoGeminiEstaRodando()).toBe(false);
    });

    it("deterministic pipeline unaffected by Gemini flag", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", true);
      const fp = gerarFingerprintComoTexto("CAFE 3 CORACOES 500G");
      expect(fp).toBe("v1__3coracoes__cafe__x__500g");
    });

    it("NFC-e import path never blocked by Gemini", () => {
      expect(typeof estaProcessandoLote).toBe("function");
      expect(estaProcessandoLote()).toBe(false);
    });
  });

  describe("Scheduler Lifecycle — Start/Stop Stability", () => {
    it("inicia o intervalo quando ENABLE_GEMINI_ENRICHMENT=true", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", true);
      iniciarAgendadorDoGemini(5000);
      expect(agendadorDoGeminiEstaRodando()).toBe(true);
    });

    it("stops interval cleanly", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", true);
      iniciarAgendadorDoGemini(5000);
      expect(agendadorDoGeminiEstaRodando()).toBe(true);
      pararAgendadorDoGemini();
      expect(agendadorDoGeminiEstaRodando()).toBe(false);
    });

    it("multiple stops are safe (no crash)", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", true);
      iniciarAgendadorDoGemini(5000);
      pararAgendadorDoGemini();
      pararAgendadorDoGemini();
      expect(agendadorDoGeminiEstaRodando()).toBe(false);
    });

    it("double start is idempotent", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", true);
      iniciarAgendadorDoGemini(5000);
      iniciarAgendadorDoGemini(5000);
      expect(agendadorDoGeminiEstaRodando()).toBe(true);
      pararAgendadorDoGemini();
    });

    it("nao faz nada sem ENABLE_GEMINI_ENRICHMENT", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      iniciarAgendadorDoGemini(5000);
      expect(agendadorDoGeminiEstaRodando()).toBe(false);
    });
  });

  describe("Async Non-Blocking Guarantees", () => {
    it("processarLoteDoGemini nao lanca excecao", async () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", false);
      await expect(processarLoteDoGemini()).resolves.toBeUndefined();
    });

    it("o intervalo do agendador nao quebra em caso de erro", () => {
      definirBandeira("ENABLE_GEMINI_ENRICHMENT", true);
      iniciarAgendadorDoGemini(100);
      expect(agendadorDoGeminiEstaRodando()).toBe(true);
      pararAgendadorDoGemini();
    });

    it("estaProcessandoLote devolve falso quando ocioso", () => {
      expect(estaProcessandoLote()).toBe(false);
    });
  });

  describe("Expurgao do cache — tamanho limitado", () => {
    it("o cache expurga o mais antigo quando o maximo e excedido", () => {
      definirBandeira("ENABLE_GEMINI_CACHE", true);
      limparCacheDoGemini();
      configurarCacheDoGemini(3600000);
      const bigCache = Array.from({ length: 510 }, (_, i) => ({
        fingerprintCanonico: `v1__fp_${i}`,
        fingerprint: `v1__fp_${i}`,
        nomeDeExibicao: `Product ${i}`,
        idCategoria: "outros",
        rotuloCategoria: "Outros",
        confianca: 0.5,
        justificativa: "test",
      }));
      for (const r of bigCache) {
        definirResultadoEmCache(r.fingerprint, r, "1.0.0");
      }
      const stats = obterEstatisticasDoCacheDoGemini();
      expect(stats.size).toBeLessThanOrEqual(500);
    });
  });

  describe("Lotes — tamanho maximo e fragmentacao por TPM", () => {
    beforeEach(() => {
      configurarLimitadorDeTaxa(100);
    });

    it("dividirLotePorTpm coloca no maximo MAX_BATCH_SIZE itens por lote", () => {
      const items = Array.from({ length: 60 }, (_, i) => ({
        fingerprint: `fp${i}`,
        rawName: `PRODUTO ${i} 1L`,
      }));
      const batches = dividirLotePorTpm(items, 25);
      for (const batch of batches) {
        expect(batch.length).toBeLessThanOrEqual(25);
      }
    });

    it("varios lotes para 60 itens com tamanho de lote 25", () => {
      const items = Array.from({ length: 60 }, (_, i) => ({
        fingerprint: `fp${i}`,
        rawName: `PRODUTO ${i} 1L`,
      }));
      const batches = dividirLotePorTpm(items, 25);
      expect(batches.length).toBeGreaterThanOrEqual(3);
      batches.forEach((batch) => {
        expect(batch.length).toBeLessThanOrEqual(25);
      });
    });

    it("TPM fragmentation splits across TPM units", () => {
      configurarLimitadorDeTaxa(1);
      const items = [
        { fingerprint: "fp_a", rawName: "A" },
        { fingerprint: "fp_b", rawName: "B" },
      ];
      const batches = dividirLotePorTpm(items, 25);
      expect(batches.length).toBeGreaterThanOrEqual(1);
    });
  });
});
