/**
 * User Correction Service — Mutação de Identidade e Voto de Confiança
 *
 * Quando um usuário edita um item volátil na interface, este serviço:
 * 1. Cria um UserCorrectionEntry com confiança máxima (1.0)
 * 2. Aplica mutação local na nota fiscal (isVolatile → false)
 * 3. Libera o item para o motor de recorrência local da conta
 * 4. Alimenta a ConsensusTable (NUNCA o cache global diretamente)
 *
 * A correção é imediata para o usuário que a fez, mas só beneficia
 * outros usuários quando o consenso promove ao cache global.
 */

import type {
  UserCorrectionEntry,
  UserCorrectionOrigin,
  UserCorrectionResult,
} from "./forensicTypes";
import { addOrUpdateVote } from "./consensusTable";

/* ──────────────────── Public API ──────────────────── */

export interface UserCorrectionInput {
  /** Chave de acesso da NFC-e. */
  accessKey: string;

  /** Nome bruto fiscal original. */
  rawNameOriginal: string;

  /** Nome canônico corrigido pelo usuário. */
  nomeCanonicoCorrigido: string;

  /** Categoria de mercado atribuída. */
  categoriaMercado: string;

  /** ID do usuário corretor. */
  corretorId: string;

  /** Índice do item na nota (para gerar deterministicId). */
  index: number;

  /** Room ID para escopo do cache. */
  roomId: string;

  /** Origem da correção. */
  origin?: UserCorrectionOrigin;
}

const STORAGE_KEY_PREFIX = "vapo_nfce_user_corrections";

function getStorageKey(accessKey: string): string {
  return `${STORAGE_KEY_PREFIX}:${accessKey}`;
}

function deterministicId(accessKey: string, rawName: string, index: number): string {
  const data = `${accessKey}::${rawName}::${index}`;
  let hash = 0;
  for (let i = 0; i < data.length; i++) {
    const char = data.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return `user_correction::${Math.abs(hash).toString(16).padStart(8, "0")}`;
}

/**
 * Aplica uma correção manual do usuário a um item volátil.
 *
 * Fluxo:
 * 1. Gera deterministicId local para o item
 * 2. Cria UserCorrectionEntry com isVolatile=false, confidence=1.0
 * 3. Persiste a correção no escopo da nota fiscal (localStorage)
 * 4. Alimenta a ConsensusTable (NÃO o cache global)
 *
 * @returns Resultado da correção
 */
export function applyUserCorrection(
  input: UserCorrectionInput,
): UserCorrectionResult {
  const {
    accessKey,
    rawNameOriginal,
    nomeCanonicoCorrigido,
    categoriaMercado,
    corretorId,
    index,
    roomId,
    origin = "user_correction",
  } = input;

  if (!rawNameOriginal || !rawNameOriginal.trim()) {
    return {
      success: false,
      entry: null as unknown as UserCorrectionEntry,
      liberadoParaRecorrencia: false,
      consensusTableAlimentada: false,
      error: "rawNameOriginal não pode ser vazio",
    };
  }

  if (!nomeCanonicoCorrigido || !nomeCanonicoCorrigido.trim()) {
    return {
      success: false,
      entry: null as unknown as UserCorrectionEntry,
      liberadoParaRecorrencia: false,
      consensusTableAlimentada: false,
      error: "nomeCanonicoCorrigido não pode ser vazio",
    };
  }

  const detId = deterministicId(accessKey, rawNameOriginal, index);

  const entry: UserCorrectionEntry = {
    deterministicId: detId,
    accessKey,
    rawNameOriginal: rawNameOriginal.trim(),
    nomeCanonicoCorrigido: nomeCanonicoCorrigido.trim(),
    categoriaMercado,
    corretorId,
    corrigidoEm: Date.now(),
    origin,
    isVolatile: false,
    confidence: 1.0,
  };

  // Persiste no escopo da nota fiscal
  const storageKey = getStorageKey(accessKey);
  const existingJson = localStorage.getItem(storageKey);
  const existing: UserCorrectionEntry[] = existingJson
    ? JSON.parse(existingJson)
    : [];

  // Substitui se já existir correção para o mesmo deterministicId
  const existingIndex = existing.findIndex((e) => e.deterministicId === detId);
  if (existingIndex >= 0) {
    existing[existingIndex] = entry;
  } else {
    existing.push(entry);
  }

  localStorage.setItem(storageKey, JSON.stringify(existing));

  // Alimenta a ConsensusTable
  const consensusResult = addOrUpdateVote({
    rawNameOriginal: rawNameOriginal.trim(),
    nomeCanonicoSugerido: nomeCanonicoCorrigido.trim(),
    categoriaMercado,
    userId: corretorId,
    roomId,
  });

  return {
    success: true,
    entry,
    liberadoParaRecorrencia: true,
    consensusTableAlimentada: true,
  };
}

/**
 * Recupera todas as correções de uma nota fiscal.
 */
export function getCorrectionsByAccessKey(
  accessKey: string,
): UserCorrectionEntry[] {
  const storageKey = getStorageKey(accessKey);
  const json = localStorage.getItem(storageKey);
  return json ? JSON.parse(json) : [];
}

/**
 * Recupera uma correção específica pelo deterministicId.
 */
export function getCorrectionByDeterministicId(
  accessKey: string,
  deterministicId: string,
): UserCorrectionEntry | undefined {
  const corrections = getCorrectionsByAccessKey(accessKey);
  return corrections.find((c) => c.deterministicId === deterministicId);
}

/**
 * Remove uma correção específica.
 */
export function removeCorrection(
  accessKey: string,
  deterministicId: string,
): boolean {
  const storageKey = getStorageKey(accessKey);
  const json = localStorage.getItem(storageKey);
  if (!json) return false;

  const entries: UserCorrectionEntry[] = JSON.parse(json);
  const filtered = entries.filter((e) => e.deterministicId !== deterministicId);

  if (filtered.length === entries.length) return false;

  localStorage.setItem(storageKey, JSON.stringify(filtered));
  return true;
}

/**
 * Limpa todas as correções de uma nota fiscal.
 */
export function clearCorrections(accessKey: string): void {
  const storageKey = getStorageKey(accessKey);
  localStorage.removeItem(storageKey);
}
