import { GoogleGenerativeAI } from "@google/generative-ai";
import type { Schema } from "@google/generative-ai";
import type { GeminiEnrichmentResult } from "./geminiTypes";
import { createEnrichmentResponseSchema, SYSTEM_INSTRUCTION } from "./geminiTypes";
import { isFeatureEnabled } from "../featureFlags";
import { recordSemanticMetric } from "../metrics";
import { semanticLog } from "../logger";
import { normalizeProductName } from "../normalizer";

const DEFAULT_MODEL = "gemini-2.0-flash";
const DEFAULT_TEMPERATURE = 0.1;
const DEFAULT_MAX_OUTPUT_TOKENS = 1024;

let genAI: GoogleGenerativeAI | null = null;
let modelInitialized = false;

function getApiKey(): string {
  if (typeof import.meta !== "undefined" && import.meta.env) {
    const key = (import.meta.env as Record<string, string | undefined>).VITE_GEMINI_API_KEY;
    if (key && typeof key === "string" && key.trim().length > 0) {
      return key.trim();
    }
  }
  if (typeof process !== "undefined" && process.env) {
    return process.env.GEMINI_API_KEY || "";
  }
  return (globalThis as unknown as Record<string, string | undefined>).__GEMINI_API_KEY || "";
}

export interface GeminiClientConfig {
  apiKey?: string;
  model?: string;
  temperature?: number;
}

export function initializeGeminiClient(config?: GeminiClientConfig): boolean {
  if (modelInitialized) return true;

  const apiKey = config !== undefined ? (config.apiKey || "") : getApiKey();
  if (!apiKey || apiKey.length < 5) {
    semanticLog.warn("[Semantic Engine] API key invalida ou ausente. VITE_GEMINI_API_KEY nao foi encontrada no ambiente.");
    return false;
  }

  try {
    genAI = new GoogleGenerativeAI(apiKey);
    modelInitialized = true;
    semanticLog.log("[Semantic Engine] Cliente Gemini inicializado com sucesso. Chave: " + apiKey.substring(0, 4) + "...");
    return true;
  } catch (err) {
    console.error("[Semantic Engine] Erro ao inicializar cliente Gemini:", err);
    recordSemanticMetric("gemini:init:error", { error: String(err) });
    return false;
  }
}

export function isGeminiClientReady(): boolean {
  return modelInitialized && genAI !== null;
}

export function resetGeminiClient(): void {
  genAI = null;
  modelInitialized = false;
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

  if (!genAI) {
    throw new Error("Gemini client not initialized");
  }

  const useStructured = isFeatureEnabled("ENABLE_GEMINI_STRUCTURED_OUTPUTS");
  const model = genAI.getGenerativeModel({
    model: DEFAULT_MODEL,
    generationConfig: {
      responseMimeType: useStructured ? "application/json" : "text/plain",
      responseSchema: useStructured
        ? (createEnrichmentResponseSchema() as Schema)
        : undefined,
      temperature: DEFAULT_TEMPERATURE,
      maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS,
    },
    systemInstruction: SYSTEM_INSTRUCTION,
  });

  const startTime = Date.now();

  try {
    const result = await model.generateContent({
      contents: [
        {
          role: "user",
          parts: [{ text: options.prompt }],
        },
      ],
    });
    const text = result.response.text();

    const durationMs = Date.now() - startTime;
    recordSemanticMetric("gemini:api:success", {
      durationMs,
      itemCount: options.fingerprints.length,
    });

    if (!text || text.trim().length === 0) {
      recordSemanticMetric("gemini:response:empty", {
        itemCount: options.fingerprints.length,
      });
      return [];
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      recordSemanticMetric("gemini:response:parse_error", {
        itemCount: options.fingerprints.length,
      });
      return [];
    }

    if (!Array.isArray(parsed)) {
      recordSemanticMetric("gemini:response:invalid_schema", {
        itemCount: options.fingerprints.length,
      });
      return [];
    }

    const validated: GeminiEnrichmentResult[] = [];
    for (const item of parsed) {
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
