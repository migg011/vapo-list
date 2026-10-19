import type { ResultadoDeEnriquecimentoDoGemini } from "./tiposDoGemini";
import { funcionalidadeEstaAtiva } from "../bandeirasDeFuncionalidade";

const DEFAULT_TTL_MS = 3_600_000;
const MAX_CACHE_SIZE = 500;

let ttlMs = DEFAULT_TTL_MS;

interface CacheEntry {
  result: ResultadoDeEnriquecimentoDoGemini;
  cachedAt: number;
  normalizerVersion: string;
}

const cache = new Map<string, CacheEntry>();

export function configurarCacheDoGemini(ttlOverrideMs: number): void {
  ttlMs = ttlOverrideMs;
}

export function obterResultadoEmCache(
  fingerprint: string,
  normalizerVersion: string
): ResultadoDeEnriquecimentoDoGemini | null {
  if (!funcionalidadeEstaAtiva("ENABLE_GEMINI_CACHE")) return null;

  const entrada = cache.get(fingerprint);
  if (!entrada) return null;
  if (entrada.normalizerVersion !== normalizerVersion) {
    cache.delete(fingerprint);
    return null;
  }
  if (Date.now() - entrada.cachedAt > ttlMs) {
    cache.delete(fingerprint);
    return null;
  }
  return entrada.result;
}

export function definirResultadoEmCache(
  fingerprint: string,
  result: ResultadoDeEnriquecimentoDoGemini,
  normalizerVersion: string
): void {
  if (!funcionalidadeEstaAtiva("ENABLE_GEMINI_CACHE")) return;

  if (cache.size >= MAX_CACHE_SIZE) {
    const oldest = cache.entries().next();
    if (oldest.value) {
      cache.delete(oldest.value[0]);
    }
  }

  cache.set(fingerprint, {
    result,
    cachedAt: Date.now(),
    normalizerVersion,
  });
}

export function obterEstatisticasDoCacheDoGemini(): {
  size: number;
  maxSize: number;
  ttlMs: number;
} {
  return {
    size: cache.size,
    maxSize: MAX_CACHE_SIZE,
    ttlMs,
  };
}

export function limparCacheDoGemini(): void {
  cache.clear();
}
