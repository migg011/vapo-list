import { dequeueEnrichment, completeEnrichment } from "./queue";
import { captureEnrichmentEpoch } from "./epoch";
import { isFeatureEnabled } from "../featureFlags";
import { isGeminiClientReady, initializeGeminiClient, callGeminiEnrichment } from "./geminiClient";
import {
  buildCategoryCatalog,
  buildEnrichmentPrompt,
} from "./geminiTypes";
import {
  isRpmAvailable,
  recordRpmRequest,
  splitBatchByTpm,
  getMinIntervalMs,
} from "./rateLimiter";
import {
  isCircuitOpen,
  recordCircuitSuccess,
  recordCircuitFailure,
} from "./circuitBreaker";
import { computeBackoffDelay, getMaxRetries } from "./backoff";
import { getCachedResult, setCachedResult } from "./geminiCache";
import { recordGeminiMetric } from "../metrics";
import { getL1Entry, upsertEntry } from "../dictionary";
import { getActiveItems } from "../activeList";
import { generateFingerprintString } from "../fingerprint";
import { semanticLog } from "../logger";
import type { SemanticDictionaryEntry } from "../types";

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
  return !isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY");
}

function isEnrichmentWritesAllowed(): boolean {
  return isFeatureEnabled("ENABLE_FIRESTORE_DICTIONARY");
}

export async function processGeminiBatch(): Promise<void> {
  if (isProcessingBatch) return;
  semanticLog.log("[Semantic Scheduler] Tick de 6s iniciado. Verificando fila...");
  if (!isFeatureEnabled("ENABLE_GEMINI_ENRICHMENT")) {
    recordGeminiMetric("gemini:scheduler:idle");
    return;
  }
  if (!isGeminiClientReady() && !initializeGeminiClient()) {
    recordGeminiMetric("gemini:client:unavailable");
    return;
  }

  if (isCircuitOpen()) {
    recordGeminiMetric("gemini:breaker:blocked");
    return;
  }

  if (!isRpmAvailable()) {
    recordGeminiMetric("gemini:quota:throttle");
    return;
  }

  if (Date.now() < cooldownUntil429) {
    recordGeminiMetric("gemini:quota:cooldown");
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
    const job = dequeueEnrichment();
    if (!job) break;
    pendingItems.push(job.item);
  }

  if (pendingItems.length === 0) {
    const rawItems = getActiveItems().filter((item) => {
      if (item.canonicalFingerprint) return false;
      const fp = generateFingerprintString(item.name || "Item Indefinido");
      const existing = getL1Entry(fp);
      if (existing && existing.source === "ai") return false;
      return true;
    });
    semanticLog.log("[Semantic Scheduler] Fallback activeList:", rawItems.length, "itens pendentes (sem canonicalFingerprint e sem entrada AI no dicionario)");
    if (rawItems.length > 0) {
      let enqueued = 0;
      for (const item of rawItems) {
        if (enqueued >= MAX_BATCH_SIZE) break;
        const safeName = item.name || "Item Indefinido";
        const fp = generateFingerprintString(safeName);
        if (pendingItems.some((p) => p.fingerprint === fp)) continue;
        // Trava de época: congela o estado do item no AGENDAMENTO. Se o usuário
        // editar o item antes da resposta chegar, o writeback descarta a previsão.
        captureEnrichmentEpoch(fp, item);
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

  semanticLog.log(
    "[Semantic Scheduler] Estado bruto da lista recebido pelo agendador:",
    pendingItems.map((i) => ({ fp: i.fingerprint, name: i.rawName, status: i.status }))
  );

  if (pendingItems.length === 0) {
    semanticLog.log("[Semantic Scheduler] Itens encontrados para processamento: 0");
    return;
  }
  semanticLog.log(`[Semantic Scheduler] Itens encontrados para processamento: ${pendingItems.length}`);

  const uncachedItems = pendingItems.filter((item) => {
    if (isFeatureEnabled("ENABLE_GEMINI_CACHE")) {
      const cached = getCachedResult(item.fingerprint, NORMALIZER_VERSION);
      if (cached) {
        recordGeminiMetric("gemini:cache:hit", { fingerprint: item.fingerprint });
        enrichFromCache(item.fingerprint, cached);
        completeEnrichment(item.fingerprint, true);
        return false;
      }
    }
    const existing = getL1Entry(item.fingerprint);
    if (existing && existing.source === "ai") {
      recordGeminiMetric("gemini:skip:already_enriched", { fingerprint: item.fingerprint });
      completeEnrichment(item.fingerprint, true);
      return false;
    }
    return true;
  });

  if (uncachedItems.length === 0) return;

  const batches = splitBatchByTpm(
    uncachedItems.map((i) => ({ fingerprint: i.fingerprint, rawName: i.rawName })),
    MAX_BATCH_SIZE
  );

  const shadow = isShadowMode();
  recordGeminiMetric("gemini:batch:phase", {
    shadow,
    batches: batches.length,
    uncachedItems: uncachedItems.length,
  });

  isProcessingBatch = true;
  try {
    const totalBatches = batches.length;
    for (const [index, batch] of batches.entries()) {
      semanticLog.log(`[Semantic Scheduler] Processando lote ${index + 1}/${totalBatches}`);
      if (!isRpmAvailable()) {
        recordGeminiMetric("gemini:quota:throttle");
        for (const item of batch) {
          completeEnrichment(item.fingerprint, false);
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

  for (let attempt = 0; attempt <= getMaxRetries(); attempt++) {
    if (attempt > 0) {
      recordGeminiMetric("gemini:retry", { attempt, batchSize: batch.length });
      const delay = computeBackoffDelay(attempt - 1);
      recordGeminiMetric("gemini:backoff:activated", { delayMs: delay, attempt });
      await sleep(delay);
    }

    try {
      if (!isRpmAvailable()) {
        recordGeminiMetric("gemini:quota:throttle");
        await sleep(getMinIntervalMs());
        if (!isRpmAvailable()) {
          lastError = new Error("RPM exhausted after waiting");
          continue;
        }
      }

      const prompt = buildEnrichmentPrompt(batch, buildCategoryCatalog(DEFAULT_CATEGORY_CATALOG));
      recordRpmRequest();
      recordGeminiMetric("gemini:batch:executed", { batchSize: batch.length });

      semanticLog.log("[Semantic Engine] Payload final enviado ao Gemini:", JSON.stringify(prompt, null, 2));

      const results = await callGeminiEnrichment({
        prompt,
        categoryCatalog: buildCategoryCatalog(DEFAULT_CATEGORY_CATALOG),
        fingerprints: batch.map((b) => b.fingerprint),
        rawNames: batch.map((b) => b.rawName),
      });

      recordCircuitSuccess();

      for (const result of results) {
        const matchedItem = allItems.find(
          (item) =>
            item.fingerprint === result.canonicalFingerprint &&
            getCachedResult(item.fingerprint, NORMALIZER_VERSION) === null
        );

        if (!matchedItem) continue;

        if (result.canonicalFingerprint !== matchedItem.fingerprint) {
          recordGeminiMetric("gemini:response:fp_mismatch", {
            expected: matchedItem.fingerprint,
            got: result.canonicalFingerprint,
          });
          continue;
        }

        if (isFeatureEnabled("ENABLE_GEMINI_CACHE")) {
          setCachedResult(result.canonicalFingerprint, result, NORMALIZER_VERSION);
        }

        if (shadow) {
          recordGeminiMetric("gemini:shadow:result", {
            fingerprint: result.canonicalFingerprint,
            confidence: result.confidence,
            displayName: result.displayName,
            categoryId: result.categoryId,
            wouldWrite: true,
          });
        }
        const updated = applyGeminiResult(matchedItem.fingerprint, result);
        if (updated) {
          recordGeminiMetric("gemini:enrichment:success", {
            fingerprint: result.canonicalFingerprint,
            confidence: result.confidence,
          });
        } else {
          recordGeminiMetric("gemini:write:avoided", {
            fingerprint: result.canonicalFingerprint,
            reason: "governance_blocked",
          });
        }

        completeEnrichment(matchedItem.fingerprint, true);
      }

      return;
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const errMsg = err instanceof Error ? err.message : String(err);
      const is429 =
        errMsg.includes("429") ||
        errMsg.includes("RESOURCE_EXHAUSTED");

      if (is429) {
        semanticLog.warn(`[Semantic Scheduler] Limite de taxa excedido (429). Suspenso por ${COOLDOWN_429_MS / 1000}s`);
        cooldownUntil429 = Date.now() + COOLDOWN_429_MS;
      }

      const isQuota =
        is429 ||
        errMsg.includes("RATE_LIMIT_EXCEEDED") ||
        errMsg.includes("quota") ||
        errMsg.includes("Quota");

      const breakerState = recordCircuitFailure(isQuota);
      if (breakerState === "OPEN") {
        recordGeminiMetric("gemini:breaker:opened", {
          consecutiveFailures: 3,
          timeoutMs: 900_000,
        });
      }
    }
  }

  if (lastError) {
    for (const item of batch) {
      completeEnrichment(item.fingerprint, false);
    }
    recordGeminiMetric("gemini:batch:failed", {
      batchSize: batch.length,
      error: String(lastError?.message || lastError).slice(0, 200),
    });
  }
}

function enrichFromCache(
  fingerprint: string,
  cached: { displayName: string; categoryId: string; categoryLabel: string; confidence: number }
): void {
  if (isShadowMode()) {
    recordGeminiMetric("gemini:shadow:cache_result", {
      fingerprint,
      confidence: cached.confidence,
      wouldWrite: true,
    });
  }
  applyGeminiResult(fingerprint, cached);
}

let shadowSuppressed = false;

function applyGeminiResult(
  fingerprint: string,
  result: { displayName: string; categoryId: string; categoryLabel: string; confidence: number }
): boolean {
  if (isShadowMode()) {
    recordGeminiMetric("gemini:shadow:result", {
      fingerprint,
      confidence: result.confidence,
    });
  }

  shadowSuppressed = false;

  const existing = getL1Entry(fingerprint);
  if (existing?.reviewed) return false;
  if (existing?.source === "manual") return false;

  const newConfidence = {
    level: result.confidence >= 0.7 ? "high" as const : result.confidence >= 0.4 ? "medium" as const : "low" as const,
    score: result.confidence,
  };

  if (existing) {
    const existingScore = existing.confidence?.score ?? 0;
    if (existingScore > newConfidence.score) return false;

    const revisionSnapshot = {
      previousSnapshot: {
        displayName: existing.displayName !== result.displayName ? existing.displayName : undefined,
        categoryId: existing.categoryId !== result.categoryId ? existing.categoryId : undefined,
        confidence: existing.confidence,
        source: existing.source,
      },
      changeReason: "gemini-enrichment",
      changedBy: "ai",
      version: (existing.revision?.version ?? 0) + 1,
    };

    const updated: SemanticDictionaryEntry = {
      ...existing,
      displayName: result.displayName,
      categoryId: result.categoryId,
      categoryLabel: result.categoryLabel,
      confidence: newConfidence,
      source: "ai",
      updatedAt: Date.now(),
      revision: revisionSnapshot,
    };

    upsertEntry(updated);
  } else {
    const entry: SemanticDictionaryEntry = {
      canonicalFingerprint: fingerprint,
      canonicalName: result.displayName,
      displayName: result.displayName,
      categoryId: result.categoryId,
      categoryLabel: result.categoryLabel,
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
    upsertEntry(entry);
  }

  semanticLog.log("[Semantic Engine] Gravando lote no Firestore com sucesso");
  return true;
}

export function startGeminiScheduler(intervalMs: number = BATCH_INTERVAL_MS): void {
  if (schedulerIntervalId) {
    clearInterval(schedulerIntervalId);
    schedulerIntervalId = null;
  }
  schedulerRunning = false;
  if (!isFeatureEnabled("ENABLE_GEMINI_ENRICHMENT")) return;

  semanticLog.log("[Semantic Scheduler] Agendador ativado e rodando a cada 6 segundos");
  schedulerRunning = true;
  schedulerIntervalId = setInterval(() => {
    processGeminiBatch().catch((err) => {
      semanticLog.warn("[GeminiScheduler] processGeminiBatch failed:", err);
    });
  }, intervalMs);
  recordGeminiMetric("gemini:scheduler:started", { intervalMs });
}

export function stopGeminiScheduler(): void {
  if (schedulerIntervalId !== null) {
    clearInterval(schedulerIntervalId);
    schedulerIntervalId = null;
  }
  schedulerRunning = false;
  recordGeminiMetric("gemini:scheduler:stopped");
}

export function isGeminiSchedulerRunning(): boolean {
  return schedulerRunning;
}

export function isProcessing(): boolean {
  return isProcessingBatch;
}

export function isWriteSuppressed(): boolean {
  return shadowSuppressed;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
