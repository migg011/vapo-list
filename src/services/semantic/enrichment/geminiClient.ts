import type { GeminiEnrichmentResult } from "./geminiTypes";
import { recordSemanticMetric } from "../metrics";
import { semanticLog } from "../logger";
import { normalizeProductName } from "../normalizer";

let clientReady = false;

export interface GeminiClientConfig {
  model?: string;
  temperature?: number;
  apiKey?: string;
}

const PROXY_URL = "/api/enrich-item";

export function initializeGeminiClient(config?: GeminiClientConfig): boolean {
  if (config && config.apiKey !== undefined && config.apiKey.trim() === "") {
    clientReady = false;
    return false;
  }
  clientReady = true;
  semanticLog.log("[Semantic Engine] Proxy Gemini configurado (server-side).");
  return true;
}

export function isGeminiClientReady(): boolean {
  return clientReady;
}

export function resetGeminiClient(): void {
  clientReady = false;
}

export interface GeminiCallOptions {
  prompt: string;
  categoryCatalog: string;
  fingerprints: string[];
  rawNames?: string[];
}

export async function callGeminiEnrichment(
  options: GeminiCallOptions
): Promise<GeminiEnrichmentResult[]> {
  if (import.meta.env.DEV) {
    semanticLog.warn("[Semantic Engine] MOCK ATIVO - Ignorando chamada externa à API da Google (Cota Excedida).");
    await new Promise((resolve) => setTimeout(resolve, 800));
    return await Promise.all(options.fingerprints.map(async (fp, i) => {
      const categoryId = fp.includes("omo") || fp.includes("sabao") || fp.includes("limp") ? "limpeza"
        : fp.includes("acucar") || fp.includes("arroz") || fp.includes("feijao") || fp.includes("oleo") ? "mercearia"
        : fp.includes("iogurte") || fp.includes("leite") || fp.includes("queijo") ? "laticinios"
        : fp.includes("pao") || fp.includes("bolacha") || fp.includes("farinha") ? "padaria"
        : fp.includes("carne") || fp.includes("frango") ? "carnes"
        : fp.includes("bana") || fp.includes("maca") || fp.includes("alface") ? "hortifruti"
        : "outros";
      const categoryLabel = categoryId === "limpeza" ? "Limpeza"
        : categoryId === "mercearia" ? "Mercearia"
        : categoryId === "laticinios" ? "Laticínios"
        : categoryId === "padaria" ? "Padaria"
        : categoryId === "carnes" ? "Carnes"
        : categoryId === "hortifruti" ? "Hortifrúti"
        : "Outros";
      const rawName = options.rawNames?.[i] || fp;
      const normalized = await normalizeProductName(rawName);
      const titleCase = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
      const displayName = normalized.canonicalName
        .split(" ")
        .map(titleCase)
        .join(" ");
      return {
        canonicalFingerprint: fp,
        displayName: displayName || rawName,
        categoryId,
        categoryLabel,
        confidence: 0.95,
        reasoning: "Mock response - Modo Desenvolvimento",
      };
    }));
  }

  if (!clientReady) {
    throw new Error("Gemini client not initialized");
  }

  const startTime = Date.now();

  try {
    const res = await fetch(PROXY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        prompt: options.prompt,
        history: [],
      }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "proxy error" }));
      const errMsg = body.error || `HTTP ${res.status}`;
      const isQuota = res.status === 429;

      recordSemanticMetric("gemini:api:error", {
        error: errMsg.slice(0, 200),
        isQuota,
        durationMs: Date.now() - startTime,
        itemCount: options.fingerprints.length,
      });

      throw new Error(errMsg);
    }

    const { data } = await res.json();

    const durationMs = Date.now() - startTime;
    recordSemanticMetric("gemini:api:success", {
      durationMs,
      itemCount: options.fingerprints.length,
    });

    if (!Array.isArray(data)) {
      recordSemanticMetric("gemini:response:invalid_schema", {
        itemCount: options.fingerprints.length,
      });
      return [];
    }

    const validated: GeminiEnrichmentResult[] = [];
    for (const item of data) {
      if (isValidEnrichmentResult(item)) {
        validated.push(item);
      } else {
        recordSemanticMetric("gemini:response:invalid_item", {
          fingerprint: item?.canonicalFingerprint,
        });
      }
    }

    return validated;
  } catch (err: unknown) {
    const durationMs = Date.now() - startTime;
    const errMsg = err instanceof Error ? err.message : String(err);
    const isQuota =
      errMsg.includes("429") ||
      errMsg.includes("RESOURCE_EXHAUSTED") ||
      errMsg.includes("RATE_LIMIT_EXCEEDED") ||
      errMsg.includes("quota") ||
      errMsg.includes("Quota");

    recordSemanticMetric("gemini:api:error", {
      error: errMsg.slice(0, 200),
      isQuota,
      durationMs,
      itemCount: options.fingerprints.length,
    });

    throw err;
  }
}

function isValidEnrichmentResult(value: unknown): value is GeminiEnrichmentResult {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.canonicalFingerprint !== "string") return false;
  if (typeof obj.displayName !== "string") return false;
  if (typeof obj.categoryId !== "string") return false;
  if (typeof obj.categoryLabel !== "string") return false;
  if (typeof obj.confidence !== "number" || obj.confidence < 0 || obj.confidence > 1) return false;
  if (obj.reasoning !== undefined && typeof obj.reasoning !== "string") return false;
  return true;
}
