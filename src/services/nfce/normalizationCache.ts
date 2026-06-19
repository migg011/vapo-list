/**
 * Semantic Normalization Cache
 *
 * Tabela de mapeamento local que associa permanentemente o nome bruto
 * fiscal (rawName) ao nome canônico humano simplificado gerado pelo
 * pipeline de normalização.
 *
 * Atua como primeira barreira de consulta: quando um nome bruto fiscal
 * idêntico é detectado em importações futuras, o sistema recupera
 * instantaneamente o nome canônico do cache local sem necessidade de
 * disparar chamadas externas ou consumir tokens.
 *
 * Persiste em localStorage com escopo por sala (roomId).
 */

const CACHE_PREFIX = "vapo_nfce_normcache:";

export interface NormalizationCacheEntry {
  /** Nome bruto original extraído do HTML da SEFAZ. */
  rawName: string;
  /** Nome canônico normalizado (resultado do pipeline de normalização). */
  canonicalName: string;
  /** Categoria atribuída pelo pipeline heurístico. */
  categoryId: string;
  /** Label amigável da categoria. */
  categoryLabel: string;
  /** Fingerprint canônico para matching. */
  fingerprint: string;
  /** Timestamp do registro. */
  cachedAt: number;
  /** Número de vezes que este mapeamento foi consultado. */
  hitCount: number;
}

function cacheKey(roomId: string): string {
  return `${CACHE_PREFIX}${roomId}`;
}

function loadCache(roomId: string): Record<string, NormalizationCacheEntry> {
  try {
    const raw = localStorage.getItem(cacheKey(roomId));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, NormalizationCacheEntry>;
  } catch {
    return {};
  }
}

function saveCache(roomId: string, data: Record<string, NormalizationCacheEntry>): void {
  try {
    localStorage.setItem(cacheKey(roomId), JSON.stringify(data));
  } catch {
    console.warn("[NormCache] Falha ao persistir cache no localStorage");
  }
}

/**
 * Gera a chave de lookup normalizada para o cache.
 * Usa NFD + remoção de acentos + lowercase + apenas alfanuméricos.
 */
function normalizeLookupKey(rawName: string): string {
  return rawName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

/**
 * Verifica se um nome bruto fiscal já possui mapeamento no cache.
 */
export function hasNormalizedEntry(roomId: string, rawName: string): boolean {
  const cache = loadCache(roomId);
  const key = normalizeLookupKey(rawName);
  return key in cache;
}

/**
 * Recupera o nome canônico de um nome bruto fiscal do cache local.
 * Retorna null se não encontrar (cache miss).
 */
export function lookupNormalized(
  roomId: string,
  rawName: string,
): NormalizationCacheEntry | null {
  const cache = loadCache(roomId);
  const key = normalizeLookupKey(rawName);
  const entry = cache[key];

  if (!entry) return null;

  // Incrementa hit count
  entry.hitCount++;
  cache[key] = entry;
  saveCache(roomId, cache);

  return entry;
}

/**
 * Registra um mapeamento rawName → canonicalName no cache.
 *
 * Se já existe um registro para o mesmo rawName, preserva o hitCount
 * e o cachedAt originais — apenas atualiza o mapeamento se o canonical
 * mudou (ex: refinement do pipeline semântico).
 */
export function cacheNormalization(
  roomId: string,
  rawName: string,
  canonicalName: string,
  categoryId: string,
  categoryLabel: string,
  fingerprint: string,
): NormalizationCacheEntry {
  const cache = loadCache(roomId);
  const key = normalizeLookupKey(rawName);
  const existing = cache[key];

  const entry: NormalizationCacheEntry = {
    rawName,
    canonicalName,
    categoryId,
    categoryLabel,
    fingerprint,
    cachedAt: existing?.cachedAt ?? Date.now(),
    hitCount: existing?.hitCount ?? 0,
  };

  cache[key] = entry;
  saveCache(roomId, cache);

  return entry;
}

/**
 * Retorna todas as entradas do cache, ordenadas por hitCount decrescente.
 */
export function listNormalizationCache(
  roomId: string,
): NormalizationCacheEntry[] {
  const cache = loadCache(roomId);
  return Object.values(cache).sort((a, b) => b.hitCount - a.hitCount);
}

/**
 * Retorna estatísticas do cache.
 */
export function getNormalizationCacheStats(roomId: string): {
  size: number;
  totalHits: number;
  avgHitsPerEntry: number;
  topEntries: Array<{ rawName: string; canonicalName: string; hitCount: number }>;
} {
  const cache = loadCache(roomId);
  const entries = Object.values(cache);
  const totalHits = entries.reduce((sum, e) => sum + e.hitCount, 0);

  return {
    size: entries.length,
    totalHits,
    avgHitsPerEntry: entries.length > 0 ? totalHits / entries.length : 0,
    topEntries: entries
      .sort((a, b) => b.hitCount - a.hitCount)
      .slice(0, 10)
      .map((e) => ({
        rawName: e.rawName,
        canonicalName: e.canonicalName,
        hitCount: e.hitCount,
      })),
  };
}

/**
 * Remove uma entrada do cache.
 */
export function removeNormalizationEntry(
  roomId: string,
  rawName: string,
): boolean {
  const cache = loadCache(roomId);
  const key = normalizeLookupKey(rawName);
  if (!(key in cache)) return false;

  delete cache[key];
  saveCache(roomId, cache);
  return true;
}

/**
 * Limpa todo o cache de normalização para uma sala.
 */
export function clearNormalizationCache(roomId: string): void {
  try {
    localStorage.removeItem(cacheKey(roomId));
  } catch {
    console.warn("[NormCache] Falha ao limpar cache");
  }
}
