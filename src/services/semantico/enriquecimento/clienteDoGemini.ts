import type { ResultadoDeEnriquecimentoDoGemini } from "./tiposDoGemini";
import { registrarMetricaSemantica } from "../metricas";
import { registradorSemantico } from "../registrador";
import { normalizarNomeDeProduto } from "../normalizador";

let clientReady = false;

export interface ConfiguracaoDoClienteDoGemini {
  model?: string;
  temperature?: number;
  apiKey?: string;
}

const PROXY_URL = "/api/enrich-item";

export function inicializarClienteDoGemini(config?: ConfiguracaoDoClienteDoGemini): boolean {
  if (config && config.apiKey !== undefined && config.apiKey.trim() === "") {
    clientReady = false;
    return false;
  }
  clientReady = true;
  registradorSemantico.log("[Semantic Engine] Proxy Gemini configurado (server-side).");
  return true;
}

export function clienteDoGeminiEstaPronto(): boolean {
  return clientReady;
}

export function reiniciarClienteDoGemini(): void {
  clientReady = false;
}

export interface OpcoesDaChamadaDoGemini {
  prompt: string;
  categoryCatalog: string;
  fingerprints: string[];
  rawNames?: string[];
}

export async function chamarEnriquecimentoDoGemini(
  options: OpcoesDaChamadaDoGemini
): Promise<ResultadoDeEnriquecimentoDoGemini[]> {
  if (import.meta.env.DEV) {
    registradorSemantico.warn("[Semantic Engine] MOCK ATIVO - Ignorando chamada externa à API da Google (Cota Excedida).");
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
      const normalized = await normalizarNomeDeProduto(rawName);
      const titleCase = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
      const displayName = normalized.nomeCanonico
        .split(" ")
        .map(titleCase)
        .join(" ");
      return {
        fingerprintCanonico: fp,
        nomeDeExibicao: displayName || rawName,
        idCategoria: categoryId,
        rotuloCategoria: categoryLabel,
        confianca: 0.95,
        justificativa: "Mock response - Modo Desenvolvimento",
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

      registrarMetricaSemantica("gemini:api:error", {
        error: errMsg.slice(0, 200),
        isQuota,
        durationMs: Date.now() - startTime,
        itemCount: options.fingerprints.length,
      });

      throw new Error(errMsg);
    }

    const { data } = await res.json();

    const durationMs = Date.now() - startTime;
    registrarMetricaSemantica("gemini:api:success", {
      durationMs,
      itemCount: options.fingerprints.length,
    });

    if (!Array.isArray(data)) {
      registrarMetricaSemantica("gemini:response:invalid_schema", {
        itemCount: options.fingerprints.length,
      });
      return [];
    }

    const validated: ResultadoDeEnriquecimentoDoGemini[] = [];
    for (const item of data) {
      if (isValidEnrichmentResult(item)) {
        validated.push(item);
      } else {
        registrarMetricaSemantica("gemini:response:invalid_item", {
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

    registrarMetricaSemantica("gemini:api:error", {
      error: errMsg.slice(0, 200),
      isQuota,
      durationMs,
      itemCount: options.fingerprints.length,
    });

    throw err;
  }
}

function isValidEnrichmentResult(value: unknown): value is ResultadoDeEnriquecimentoDoGemini {
  if (!value || typeof value !== "object") return false;
  const objeto = value as Record<string, unknown>;
  if (typeof objeto.fingerprintCanonico !== "string") return false;
  if (typeof objeto.nomeDeExibicao !== "string") return false;
  if (typeof objeto.idCategoria !== "string") return false;
  if (typeof objeto.rotuloCategoria !== "string") return false;
  if (typeof objeto.confianca !== "number" || objeto.confianca < 0 || objeto.confianca > 1) return false;
  if (objeto.justificativa !== undefined && typeof objeto.justificativa !== "string") return false;
  return true;
}
