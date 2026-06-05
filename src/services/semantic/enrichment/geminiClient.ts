import { GoogleGenerativeAI } from "@google/generative-ai";
import type { Schema } from "@google/generative-ai";
import type { GeminiEnrichmentResult } from "./geminiTypes";
import { createEnrichmentResponseSchema, SYSTEM_INSTRUCTION } from "./geminiTypes";
import { isFeatureEnabled } from "../featureFlags";
import { recordSemanticMetric } from "../metrics";

const DEFAULT_MODEL = "gemini-2.0-flash";
const DEFAULT_TEMPERATURE = 0.1;
const DEFAULT_MAX_OUTPUT_TOKENS = 1024;

let genAI: GoogleGenerativeAI | null = null;
let modelInitialized = false;

function getApiKey(): string {
  if (typeof process !== "undefined" && process.env) {
    return process.env.GEMINI_API_KEY || "";
  }
  if (typeof import.meta !== "undefined" && import.meta.env) {
    return (import.meta.env as Record<string, string | undefined>).VITE_GEMINI_API_KEY || "";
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

  const apiKey = config?.apiKey || getApiKey();
  if (!apiKey) return false;

  try {
    genAI = new GoogleGenerativeAI(apiKey);
    modelInitialized = true;
    return true;
  } catch (err) {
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
}

export async function callGeminiEnrichment(
  options: GeminiCallOptions
): Promise<GeminiEnrichmentResult[]> {
  if (!genAI) {
    throw new Error("Gemini client not initialized");
  }

  const model = genAI.getGenerativeModel({
    model: DEFAULT_MODEL,
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: isFeatureEnabled("ENABLE_GEMINI_STRUCTURED_OUTPUTS")
        ? (createEnrichmentResponseSchema() as Schema)
        : undefined,
      temperature: DEFAULT_TEMPERATURE,
      maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS,
    },
    systemInstruction: SYSTEM_INSTRUCTION,
  });

  const startTime = Date.now();

  try {
    const result = await model.generateContent(options.prompt);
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
  } catch (err: any) {
    const durationMs = Date.now() - startTime;
    const errMsg = String(err?.message || err || "unknown");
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
