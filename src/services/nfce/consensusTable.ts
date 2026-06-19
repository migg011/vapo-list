/**
 * Consensus Table — Aprendizado por Consenso
 *
 * Tabela isolada que acumula correções de múltiplos usuários para
 * o mesmo rawName. Quando atinge o número mínimo de votos, promove
 * o par (rawName → nomeCanonico) ao cache global.
 *
 * Regras:
 * - NUNCA toca no cache global diretamente
 * - Só promove quando totalVotos >= minimoVotosExigido
 * - Ao promover, incrementa versaoAutoridade
 * - Previne votos duplicados do mesmo usuário
 * - Atualiza a sugestão se um novo nome canônico chegar com mais votos
 */

import type {
  ConsensusSuggestion,
  ConsensusVote,
  ConsensusOperationResult,
  ConsensusConfig,
} from "./forensicTypes";
import { DEFAULT_CONSENSUS_CONFIG } from "./forensicTypes";
import { cacheNormalization } from "./normalizationCache";

/* ──────────────────── Helpers ──────────────────── */

function normalizeKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function generateFingerprint(name: string): string {
  return `v2__${name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .replace(/\s+/g, "__")}`;
}

/* ──────────────────── Storage ──────────────────── */

function loadTable(config: ConsensusConfig = DEFAULT_CONSENSUS_CONFIG): ConsensusSuggestion[] {
  const json = localStorage.getItem(config.storageKey);
  return json ? JSON.parse(json) : [];
}

function saveTable(
  table: ConsensusSuggestion[],
  config: ConsensusConfig = DEFAULT_CONSENSUS_CONFIG,
): void {
  localStorage.setItem(config.storageKey, JSON.stringify(table));
}

/* ──────────────────── Public API ──────────────────── */

export interface ConsensusVoteInput {
  rawNameOriginal: string;
  nomeCanonicoSugerido: string;
  categoriaMercado: string;
  userId: string;
  roomId: string;
  config?: ConsensusConfig;
}

/**
 * Adiciona ou atualiza um voto na tabela de consenso.
 *
 * Se a sugestão já existe para aquele rawName, adiciona o voto
 * (se o usuário ainda não votou). Se não existe, cria uma nova.
 *
 * Se atingiu o mínimo de votos, promove ao cache global.
 *
 * @returns Resultado da operação
 */
export function addOrUpdateVote(
  input: ConsensusVoteInput,
): ConsensusOperationResult {
  const {
    rawNameOriginal,
    nomeCanonicoSugerido,
    categoriaMercado,
    userId,
    roomId,
    config = DEFAULT_CONSENSUS_CONFIG,
  } = input;

  const key = normalizeKey(rawNameOriginal);
  const table = loadTable(config);
  const now = Date.now();

  let existing = table.find((s) => s.key === key);
  let promovida = false;

  if (existing) {
    // Se o usuário já votou, não duplica
    const jaVotou = existing.votos.some((v) => v.userId === userId);
    if (!jaVotou) {
      existing.votos.push({ userId, votouEm: now });
      existing.totalVotos = existing.votos.length;
      existing.updatedAt = now;

      // Atualiza nome canônico se o novo tiver mais votos
      // (maioria simples: o nome com mais votos vence)
      const nomeVotos = contarVotosPorNome(table, key);
      const nomeMaisVotado = Object.entries(nomeVotos).sort(
        (a, b) => b[1] - a[1],
      )[0];
      if (nomeMaisVotado && nomeMaisVotado[0] !== existing.nomeCanonicoSugerido) {
        existing.nomeCanonicoSugerido = nomeMaisVotado[0];
        existing.fingerprint = generateFingerprint(nomeMaisVotado[0]);
      }
    }
  } else {
    const newSuggestion: ConsensusSuggestion = {
      key,
      rawNameOriginal,
      nomeCanonicoSugerido,
      fingerprint: generateFingerprint(nomeCanonicoSugerido),
      categoriaMercado,
      votos: [{ userId, votouEm: now }],
      totalVotos: 1,
      minimoVotosExigido: config.minimoVotosExigido,
      promovida: false,
      promovidaEm: null,
      versaoAutoridade: 0,
      createdAt: now,
      updatedAt: now,
    };
    table.push(newSuggestion);
    existing = newSuggestion;
  }

  // Verifica se deve promover
  if (
    existing &&
    !existing.promovida &&
    existing.totalVotos >= existing.minimoVotosExigido
  ) {
    promover(existing, roomId, config);
    promovida = true;
  }

  saveTable(table, config);

  return {
    success: true,
    suggestion: existing,
    promovida,
    totalVotosApos: existing?.totalVotos ?? 0,
  };
}

/**
 * Promove uma sugestão ao cache global.
 *
 * - Escreve no normalizationCache (cacheNormalization)
 * - Marca sugestão como promovida
 * - Incrementa versaoAutoridade
 */
function promover(
  suggestion: ConsensusSuggestion,
  roomId: string,
  config: ConsensusConfig,
): void {
  suggestion.promovida = true;
  suggestion.promovidaEm = Date.now();
  suggestion.versaoAutoridade += 1;

  cacheNormalization(
    roomId,
    suggestion.rawNameOriginal,
    suggestion.nomeCanonicoSugerido,
    suggestion.categoriaMercado,
    suggestion.categoriaMercado,
    suggestion.fingerprint,
  );
}

/**
 * Conta quantos votos cada nome canônico tem para uma dada chave.
 */
function contarVotosPorNome(
  table: ConsensusSuggestion[],
  key: string,
): Record<string, number> {
  const sugestoes = table.filter((s) => s.key === key);
  const contagem: Record<string, number> = {};

  for (const sug of sugestoes) {
    contagem[sug.nomeCanonicoSugerido] =
      (contagem[sug.nomeCanonicoSugerido] || 0) + sug.totalVotos;
  }

  return contagem;
}

/**
 * Recupera todas as sugestões de consenso.
 */
export function getAllSuggestions(
  config: ConsensusConfig = DEFAULT_CONSENSUS_CONFIG,
): ConsensusSuggestion[] {
  return loadTable(config);
}

/**
 * Recupera sugestões pendentes (não promovidas).
 */
export function getPendingSuggestions(
  config: ConsensusConfig = DEFAULT_CONSENSUS_CONFIG,
): ConsensusSuggestion[] {
  return loadTable(config).filter((s) => !s.promovida);
}

/**
 * Recupera sugestões já promovidas.
 */
export function getPromotedSuggestions(
  config: ConsensusConfig = DEFAULT_CONSENSUS_CONFIG,
): ConsensusSuggestion[] {
  return loadTable(config).filter((s) => s.promovida);
}

/**
 * Busca uma sugestão pelo rawName original.
 */
export function findSuggestion(
  rawNameOriginal: string,
  config: ConsensusConfig = DEFAULT_CONSENSUS_CONFIG,
): ConsensusSuggestion | undefined {
  const key = normalizeKey(rawNameOriginal);
  return loadTable(config).find((s) => s.key === key);
}

/**
 * Remove uma sugestão da tabela.
 */
export function removeSuggestion(
  key: string,
  config: ConsensusConfig = DEFAULT_CONSENSUS_CONFIG,
): boolean {
  const table = loadTable(config);
  const filtered = table.filter((s) => s.key !== key);
  if (filtered.length === table.length) return false;
  saveTable(filtered, config);
  return true;
}

/**
 * Limpa toda a tabela de consenso.
 */
export function clearConsensusTable(
  config: ConsensusConfig = DEFAULT_CONSENSUS_CONFIG,
): void {
  localStorage.removeItem(config.storageKey);
}
