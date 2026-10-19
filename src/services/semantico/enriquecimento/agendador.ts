import { desenfileirarEnriquecimento, concluirEnriquecimento } from "./fila";
import { capturarEpocaDeEnriquecimento } from "./epoca";
import { funcionalidadeEstaAtiva } from "../bandeirasDeFuncionalidade";
import { clienteDoGeminiEstaPronto, inicializarClienteDoGemini, chamarEnriquecimentoDoGemini } from "./clienteDoGemini";
import {
  montarCatalogoDeCategorias,
  montarPromptDeEnriquecimento,
} from "./tiposDoGemini";
import type { ResultadoDeEnriquecimentoDoGemini } from "./tiposDoGemini";
import {
  rpmEstaDisponivel,
  registrarRequisicaoDeRpm,
  dividirLotePorTpm,
  obterIntervaloMinimoMs,
} from "./limitadorDeTaxa";
import {
  disjuntorEstaAberto,
  registrarSucessoDoDisjuntor,
  registrarFalhaDoDisjuntor,
} from "./disjuntor";
import { calcularAtrasoExponencial, obterMaximoDeRetentativas } from "./recuo";
import { obterResultadoEmCache, definirResultadoEmCache } from "./cacheDoGemini";
import { registrarMetricaGemini } from "../metricas";
import { obterEntradaDaCamada1, atualizarOuInserirEntrada } from "../dicionario";
import { obterItensAtivos } from "../listaAtiva";
import { gerarFingerprintComoTexto } from "../fingerprint";
import { registradorSemantico } from "../registrador";
import type { EntradaDoDicionarioSemantico } from "../tipos";

const NORMALIZER_VERSION = "1.0.0";
const DEFAULT_CATEGORY_CATALOG: Record<string, string> = {
  laticinios: "Laticínios",
  mercearia: "Mercearia",
  bebidas: "Bebidas",
  carnes: "Carnes",
  limpeza: "Limpeza",
  higiene: "Higiene",
  pao: "Pão e Confeitaria",
  hortifruti: "Hortifrúti",
  congelados: "Congelados",
  padaria: "Padaria",
  outros: "Outros",
};
const MAX_BATCH_SIZE = 25;
const BATCH_INTERVAL_MS = 6_000;
const COOLDOWN_429_MS = 30_000;

let isProcessingBatch = false;
let cooldownUntil429 = 0;
let schedulerIntervalId: ReturnType<typeof setInterval> | null = null;
let schedulerRunning = false;

function isShadowMode(): boolean {
  return !funcionalidadeEstaAtiva("ENABLE_FIRESTORE_DICTIONARY");
}

export async function processarLoteDoGemini(): Promise<void> {
  if (isProcessingBatch) return;
  registradorSemantico.log("[Semantic Scheduler] Tick de 6s iniciado. Verificando fila...");
  if (!funcionalidadeEstaAtiva("ENABLE_GEMINI_ENRICHMENT")) {
    registrarMetricaGemini("gemini:scheduler:idle");
    return;
  }
  if (!clienteDoGeminiEstaPronto() && !inicializarClienteDoGemini()) {
    registrarMetricaGemini("gemini:client:unavailable");
    return;
  }

  if (disjuntorEstaAberto()) {
    registrarMetricaGemini("gemini:breaker:blocked");
    return;
  }

  if (!rpmEstaDisponivel()) {
    registrarMetricaGemini("gemini:quota:throttle");
    return;
  }

  if (Date.now() < cooldownUntil429) {
    registrarMetricaGemini("gemini:quota:cooldown");
    return;
  }

  const pendingItems: Array<{
    fingerprint: string;
    rawName: string;
    categoryId: string;
    source: string;
    confidence: { level: string; score: number };
    occurrences: number;
    eligibleAt: number;
    status: string;
    retries?: number;
  }> = [];

  while (pendingItems.length < MAX_BATCH_SIZE) {
    const tarefa = desenfileirarEnriquecimento();
    if (!tarefa) break;
    pendingItems.push(tarefa.item);
  }

  if (pendingItems.length === 0) {
    const rawItems = obterItensAtivos().filter((item) => {
      if (item.canonicalFingerprint) return false;
      const fp = gerarFingerprintComoTexto(item.name || "Item Indefinido");
      const existing = obterEntradaDaCamada1(fp);
      if (existing && existing.source === "ai") return false;
      return true;
    });
    registradorSemantico.log("[Semantic Scheduler] Fallback activeList:", rawItems.length, "itens pendentes (sem canonicalFingerprint e sem entrada AI no dicionario)");
    if (rawItems.length > 0) {
      let enqueued = 0;
      for (const item of rawItems) {
        if (enqueued >= MAX_BATCH_SIZE) break;
        const safeName = item.name || "Item Indefinido";
        const fp = gerarFingerprintComoTexto(safeName);
        if (pendingItems.some((p) => p.fingerprint === fp)) continue;
        // Trava de época: congela o estado do item no AGENDAMENTO. Se o usuário
        // editar o item antes da resposta chegar, o writeback descarta a previsão.
        capturarEpocaDeEnriquecimento(fp, item);
        pendingItems.push({
          fingerprint: fp,
          rawName: safeName,
          categoryId: item.categoryId || "",
          source: item.source || "heuristic",
          confidence: {
            level: item.confidence != null ? (item.confidence >= 0.7 ? "high" as const : item.confidence >= 0.4 ? "medium" as const : "low" as const) : "low" as const,
            score: item.confidence ?? 0.3,
          },
          occurrences: 1,
          eligibleAt: Date.now(),
          status: "pending",
        });
        enqueued++;
      }
    }
  }

  registradorSemantico.log(
    "[Semantic Scheduler] Estado bruto da lista recebido pelo agendador:",
    pendingItems.map((i) => ({ fp: i.fingerprint, name: i.rawName, status: i.status }))
  );

  if (pendingItems.length === 0) {
    registradorSemantico.log("[Semantic Scheduler] Itens encontrados para processamento: 0");
    return;
  }
  registradorSemantico.log(`[Semantic Scheduler] Itens encontrados para processamento: ${pendingItems.length}`);

  const uncachedItems = pendingItems.filter((item) => {
    if (funcionalidadeEstaAtiva("ENABLE_GEMINI_CACHE")) {
      const cached = obterResultadoEmCache(item.fingerprint, NORMALIZER_VERSION);
      if (cached) {
        registrarMetricaGemini("gemini:cache:hit", { fingerprint: item.fingerprint });
        enrichFromCache(item.fingerprint, cached);
        concluirEnriquecimento(item.fingerprint, true);
        return false;
      }
    }
    const existing = obterEntradaDaCamada1(item.fingerprint);
    if (existing && existing.source === "ai") {
      registrarMetricaGemini("gemini:skip:already_enriched", { fingerprint: item.fingerprint });
      concluirEnriquecimento(item.fingerprint, true);
      return false;
    }
    return true;
  });

  if (uncachedItems.length === 0) return;

  const lotes = dividirLotePorTpm(
    uncachedItems.map((i) => ({ fingerprint: i.fingerprint, rawName: i.rawName })),
    MAX_BATCH_SIZE
  );

  const shadow = isShadowMode();
  registrarMetricaGemini("gemini:batch:phase", {
    shadow,
    lotes: lotes.length,
    uncachedItems: uncachedItems.length,
  });

  isProcessingBatch = true;
  try {
    const totalBatches = lotes.length;
    for (const [index, batch] of lotes.entries()) {
      registradorSemantico.log(`[Semantic Scheduler] Processando lote ${index + 1}/${totalBatches}`);
      if (!rpmEstaDisponivel()) {
        registrarMetricaGemini("gemini:quota:throttle");
        for (const item of batch) {
          concluirEnriquecimento(item.fingerprint, false);
        }
        continue;
      }
      await executeBatchWithRetry(batch, uncachedItems, shadow);
    }
  } finally {
    isProcessingBatch = false;
  }
}

async function executeBatchWithRetry(
  batch: Array<{ fingerprint: string; rawName: string }>,
  allItems: Array<{
    fingerprint: string;
    rawName: string;
    categoryId: string;
    source: string;
    confidence: { level: string; score: number };
    occurrences: number;
    eligibleAt: number;
    status: string;
    retries?: number;
  }>,
  shadow: boolean
): Promise<void> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= obterMaximoDeRetentativas(); attempt++) {
    if (attempt > 0) {
      registrarMetricaGemini("gemini:retry", { attempt, batchSize: batch.length });
      const delay = calcularAtrasoExponencial(attempt - 1);
      registrarMetricaGemini("gemini:backoff:activated", { delayMs: delay, attempt });
      await sleep(delay);
    }

    try {
      if (!rpmEstaDisponivel()) {
        registrarMetricaGemini("gemini:quota:throttle");
        await sleep(obterIntervaloMinimoMs());
        if (!rpmEstaDisponivel()) {
          lastError = new Error("RPM exhausted after waiting");
          continue;
        }
      }

      const prompt = montarPromptDeEnriquecimento(
        batch.map((item) => ({ fingerprint: item.fingerprint, nomeBruto: item.rawName })),
        montarCatalogoDeCategorias(DEFAULT_CATEGORY_CATALOG)
      );
      registrarRequisicaoDeRpm();
      registrarMetricaGemini("gemini:batch:executed", { batchSize: batch.length });

      registradorSemantico.log("[Semantic Engine] Payload final enviado ao Gemini:", JSON.stringify(prompt, null, 2));

      const results = await chamarEnriquecimentoDoGemini({
        prompt,
        categoryCatalog: montarCatalogoDeCategorias(DEFAULT_CATEGORY_CATALOG),
        fingerprints: batch.map((b) => b.fingerprint),
        rawNames: batch.map((b) => b.rawName),
      });

      registrarSucessoDoDisjuntor();

      for (const result of results) {
        const matchedItem = allItems.find(
          (item) =>
            item.fingerprint === result.fingerprintCanonico &&
            obterResultadoEmCache(item.fingerprint, NORMALIZER_VERSION) === null
        );

        if (!matchedItem) continue;

        if (result.fingerprintCanonico !== matchedItem.fingerprint) {
          registrarMetricaGemini("gemini:response:fp_mismatch", {
            expected: matchedItem.fingerprint,
            got: result.fingerprintCanonico,
          });
          continue;
        }

        if (funcionalidadeEstaAtiva("ENABLE_GEMINI_CACHE")) {
          definirResultadoEmCache(result.fingerprintCanonico, result, NORMALIZER_VERSION);
        }

        // Fronteira: o contrato JSON do Gemini (PT-BR) vira o formato interno.
        const resultadoNormalizado: ResultadoNormalizadoDoGemini = {
          nomeDeExibicao: result.nomeDeExibicao,
          idCategoria: result.idCategoria,
          rotuloCategoria: result.rotuloCategoria,
          confianca: result.confianca,
        };

        if (shadow) {
          registrarMetricaGemini("gemini:shadow:result", {
            fingerprint: result.fingerprintCanonico,
            confidence: result.confianca,
            displayName: result.nomeDeExibicao,
            categoryId: result.idCategoria,
            wouldWrite: true,
          });
        }
        const updated = applyGeminiResult(matchedItem.fingerprint, resultadoNormalizado);
        if (updated) {
          registrarMetricaGemini("gemini:enrichment:success", {
            fingerprint: result.fingerprintCanonico,
            confidence: result.confianca,
          });
        } else {
          registrarMetricaGemini("gemini:write:avoided", {
            fingerprint: result.fingerprintCanonico,
            reason: "governance_blocked",
          });
        }

        concluirEnriquecimento(matchedItem.fingerprint, true);
      }

      return;
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const errMsg = err instanceof Error ? err.message : String(err);
      const is429 =
        errMsg.includes("429") ||
        errMsg.includes("RESOURCE_EXHAUSTED");

      if (is429) {
        registradorSemantico.warn(`[Semantic Scheduler] Limite de taxa excedido (429). Suspenso por ${COOLDOWN_429_MS / 1000}s`);
        cooldownUntil429 = Date.now() + COOLDOWN_429_MS;
      }

      const isQuota =
        is429 ||
        errMsg.includes("RATE_LIMIT_EXCEEDED") ||
        errMsg.includes("quota") ||
        errMsg.includes("Quota");

      const breakerState = registrarFalhaDoDisjuntor(isQuota);
      if (breakerState === "OPEN") {
        registrarMetricaGemini("gemini:breaker:opened", {
          consecutiveFailures: 3,
          timeoutMs: 900_000,
        });
      }
    }
  }

  if (lastError) {
    for (const item of batch) {
      concluirEnriquecimento(item.fingerprint, false);
    }
    registrarMetricaGemini("gemini:batch:failed", {
      batchSize: batch.length,
      error: String(lastError?.message || lastError).slice(0, 200),
    });
  }
}

/**
 * Resultado normalizado do Gemini, já convertido do contrato JSON (PT-BR) para
 * os nomes internos do domínio. A conversão para a forma PERSISTIDA do
 * dicionário acontece em `aplicarResultadoDoGemini`.
 */
interface ResultadoNormalizadoDoGemini {
  nomeDeExibicao: string;
  idCategoria: string;
  rotuloCategoria: string;
  confianca: number;
}

function enrichFromCache(
  fingerprint: string,
  cached: ResultadoDeEnriquecimentoDoGemini
): void {
  // Fronteira: o cache guarda o contrato JSON do Gemini (PT-BR).
  const resultadoNormalizado: ResultadoNormalizadoDoGemini = {
    nomeDeExibicao: cached.nomeDeExibicao,
    idCategoria: cached.idCategoria,
    rotuloCategoria: cached.rotuloCategoria,
    confianca: cached.confianca,
  };
  if (isShadowMode()) {
    registrarMetricaGemini("gemini:shadow:cache_result", {
      fingerprint,
      confidence: cached.confianca,
      wouldWrite: true,
    });
  }
  applyGeminiResult(fingerprint, resultadoNormalizado);
}

let shadowSuppressed = false;

function applyGeminiResult(
  fingerprint: string,
  result: ResultadoNormalizadoDoGemini
): boolean {
  if (isShadowMode()) {
    registrarMetricaGemini("gemini:shadow:result", {
      fingerprint,
      confidence: result.confianca,
    });
  }

  shadowSuppressed = false;

  const existing = obterEntradaDaCamada1(fingerprint);
  if (existing?.reviewed) return false;
  if (existing?.source === "manual") return false;

  const newConfidence = {
    level: result.confianca >= 0.7 ? "high" as const : result.confianca >= 0.4 ? "medium" as const : "low" as const,
    score: result.confianca,
  };

  if (existing) {
    const existingScore = existing.confidence?.score ?? 0;
    if (existingScore > newConfidence.score) return false;

    const revisionSnapshot = {
      previousSnapshot: {
        displayName: existing.displayName !== result.nomeDeExibicao ? existing.displayName : undefined,
        categoryId: existing.categoryId !== result.idCategoria ? existing.categoryId : undefined,
        confidence: existing.confidence,
        source: existing.source,
      },
      changeReason: "gemini-enrichment",
      changedBy: "ai",
      version: (existing.revision?.version ?? 0) + 1,
    };

    const updated: EntradaDoDicionarioSemantico = {
      ...existing,
      displayName: result.nomeDeExibicao,
      categoryId: result.idCategoria,
      categoryLabel: result.rotuloCategoria,
      confidence: newConfidence,
      source: "ai",
      updatedAt: Date.now(),
      revision: revisionSnapshot,
    };

    atualizarOuInserirEntrada(updated);
  } else {
    const entrada: EntradaDoDicionarioSemantico = {
      canonicalFingerprint: fingerprint,
      canonicalName: result.nomeDeExibicao,
      displayName: result.nomeDeExibicao,
      categoryId: result.idCategoria,
      categoryLabel: result.rotuloCategoria,
      source: "ai",
      confidence: newConfidence,
      reviewed: false,
      updatedAt: Date.now(),
      normalizerVersion: NORMALIZER_VERSION,
      revision: {
        changeReason: "gemini-enrichment",
        changedBy: "ai",
        version: 1,
      },
    };
    atualizarOuInserirEntrada(entrada);
  }

  registradorSemantico.log("[Semantic Engine] Gravando lote no Firestore com sucesso");
  return true;
}

export function iniciarAgendadorDoGemini(intervalMs: number = BATCH_INTERVAL_MS): void {
  if (schedulerIntervalId) {
    clearInterval(schedulerIntervalId);
    schedulerIntervalId = null;
  }
  schedulerRunning = false;
  if (!funcionalidadeEstaAtiva("ENABLE_GEMINI_ENRICHMENT")) return;

  registradorSemantico.log("[Semantic Scheduler] Agendador ativado e rodando a cada 6 segundos");
  schedulerRunning = true;
  schedulerIntervalId = setInterval(() => {
    processarLoteDoGemini().catch((err) => {
      registradorSemantico.warn("[GeminiScheduler] processGeminiBatch failed:", err);
    });
  }, intervalMs);
  registrarMetricaGemini("gemini:scheduler:started", { intervalMs });
}

export function pararAgendadorDoGemini(): void {
  if (schedulerIntervalId !== null) {
    clearInterval(schedulerIntervalId);
    schedulerIntervalId = null;
  }
  schedulerRunning = false;
  registrarMetricaGemini("gemini:scheduler:stopped");
}

export function agendadorDoGeminiEstaRodando(): boolean {
  return schedulerRunning;
}

export function estaProcessandoLote(): boolean {
  return isProcessingBatch;
}

export function escritaEstaSuprimida(): boolean {
  return shadowSuppressed;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
