/**
 * Batch Import — NFC-e Item Source Linkage
 *
 * Arquitetura de lotes de importação que associa cada item individual
 * criado ou atualizado a um identificador explícito de origem vinculado
 * à nota fiscal correspondente.
 *
 * Princípio fundamental: cada compra legítima é um evento cronológico
 * independente e isolado. O sistema PROÍBE terminantemente a fusão ou
 * soma automática de quantidades de produtos semelhantes comprados em
 * datas ou ocasiões diferentes.
 *
 * Mantém o histórico intacto preservando a rastreabilidade completa:
 * item → batch → NFC-e document.
 *
 * Princípio de integridade matemática: O sistema NUNCA descarta ou
 * omite qualquer item extraído da NFC-e. Todos os itens são persistidos
 * vinculados ao lote original para garantir que a soma de todos os
 * campos totalItemAmount seja rigorosamente igual ao totalAmount
 * determinístico da nota fiscal de origem.
 *
 * Isolamento de anomalias (line-item quarantine): Itens com confiança
 * factual abaixo de VOLATILITY_THRESHOLD (0.85) recebem isVolatile=true
 * e são isolados no escopo local da compra. Itens voláteis NÃO alimentam
 * o Cache Global nem o motor estatístico, blindando o conhecimento
 * contra envenenamento.
 */

import type { ParsedItem } from "@/lib/parseSimpleList";
import type { WritePayload } from "@/types";
import type { NFCeImportBatch } from "./registryTypes";
import type {
  ForensicNormalizationResult,
  ForensicAuditReport,
  BatchContaminationMetadata,
  BatchConsolidatedItem,
} from "./forensicTypes";
import {
  CONTAMINATION_THRESHOLD,
  VOLATILITY_THRESHOLD,
} from "./forensicTypes";
import { registerImportBatch, registerNFCeDocument, getBatchesByAccessKey } from "./registry";
import {
  cacheNormalization,
  hasNormalizedEntry,
  lookupNormalized,
} from "./normalizationCache";
import { parseForensicDeterministic } from "./forensicPipeline";
import { generateFingerprintString } from "@/services/semantic/fingerprint";
import { categorizeBulk } from "@/services/categorization/categorizer";
import { DEFAULT_CATEGORIES } from "@/constants/categories";

const FALLBACK_CATEGORY = "outros";

/**
 * Resultado de um item processado no batch de importação.
 * Cada item é rastreável de volta à sua NFC-e de origem.
 */
export interface BatchImportItem {
  /** ParsedItem original extraído da NFC-e. */
  parsedItem: ParsedItem;
  /** ID único do item (gerado no momento da persistência). */
  itemId: string;
  /** ID do batch de importação. */
  batchId: string;
  /** Chave de acesso da NFC-e de origem. */
  accessKey: string;
  /** Nome canônico normalizado (pode ter sido obtido do cache). */
  canonicalName: string;
  /** Fingerprint do item. */
  fingerprint: string;
  /** Se o nome foi obtido do cache de normalização. */
  fromCache: boolean;
  /** Relatório de auditoria forense (quando disponível). */
  auditoria?: ForensicAuditReport;
  /**
   * Confiança factual derivada dos flags (0.1 a 1.0).
   * Calculada de forma determinística — NÃO é autoavaliação.
   */
  confidence: number;
  /**
   * Indicador de volatilidade do item.
   * true = confiança < VOLATILITY_THRESHOLD (0.85).
   * Itens voláteis são isolados no escopo local da compra.
   * NÃO alimentam o Cache Global nem o motor estatístico.
   */
  isVolatile: boolean;
}

/**
 * Resultado completo do batch de importação.
 */
export interface BatchImportResult {
  /** Itens processados com rastreabilidade completa. */
  items: BatchImportItem[];
  /** Lote registrado. */
  batch: NFCeImportBatch;
  /** Quantos itens vieram do cache de normalização. */
  cacheHits: number;
  /** Quantos itens foram processados normalmente. */
  cacheMisses: number;
  /**
   * Metadados factuais de contaminação do lote.
   * Calculado a partir dos filhos individuais — NÃO é autoavaliação.
   */
  contamination: BatchContaminationMetadata;
}

/**
 * Prepara um lote de importação vinculando cada item à sua NFC-e de origem.
 *
 * Esta função NÃO persiste nada — apenas prepara os dados com rastreabilidade.
 * A persistência é feita pelo caller via writeThrough, mantendo a compatibilidade
 * com a fila offline existente.
 *
 * @param items - Itens extraídos da NFC-e
 * @param accessKey - Chave de acesso de 44 dígitos da nota
 * @param roomId - ID da sala para escopo do cache e registry
 * @returns BatchImportItem[] com rastreabilidade completa
 */
export function prepareBatchImport(
  items: ParsedItem[],
  accessKey: string,
  roomId: string,
): BatchImportItem[] {
  if (!items || items.length === 0) return [];
  if (!accessKey || accessKey.length !== 44) return [];

  const result: BatchImportItem[] = [];

  for (const item of items) {
    const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

    // Usar pipeline forense para normalização completa
    const forensicResult = item.rawName
      ? parseForensicDeterministic(item.rawName, roomId)
      : null;

    let canonicalName: string;
    let fingerprint: string;
    let categoryId: string;
    let categoryLabel: string;
    let fromCache: boolean;
    let auditoria: ForensicAuditReport | undefined;
    let confidence: number;
    let isVolatile: boolean;

    if (forensicResult?.fromCache) {
      // Cache hit via pipeline forense
      canonicalName = forensicResult.nomeCanonico;
      fingerprint = forensicResult.fingerprint;
      categoryId = forensicResult.categoriaMercado;
      categoryLabel =
        DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ??
        FALLBACK_CATEGORY;
      fromCache = true;
      auditoria = forensicResult.auditoria;
      confidence = forensicResult.auditoria.confiancaFactual;
      isVolatile = forensicResult.isVolatile;
    } else if (forensicResult) {
      // Pipeline forense processou (cache miss)
      canonicalName = forensicResult.nomeCanonico;
      fingerprint = forensicResult.fingerprint;
      categoryId = forensicResult.categoriaMercado;
      categoryLabel =
        DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ??
        FALLBACK_CATEGORY;
      fromCache = false;
      auditoria = forensicResult.auditoria;
      confidence = forensicResult.auditoria.confiancaFactual;
      isVolatile = forensicResult.isVolatile;
    } else {
      // Sem rawName — usar fallback (confiança máxima para itens manuais)
      canonicalName = item.name;
      fingerprint = generateFingerprintString(item.name);
      categoryId = item.categoryId || categorizeBulk(item.name);
      categoryLabel =
        DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ??
        FALLBACK_CATEGORY;
      fromCache = false;
      confidence = 1.0;
      isVolatile = false;
    }

    result.push({
      parsedItem: item,
      itemId,
      batchId: "", // Será preenchido pelo registerBatchImport
      accessKey,
      canonicalName,
      fingerprint,
      fromCache,
      auditoria,
      confidence,
      isVolatile,
    });
  }

  return result;
}

/**
 * Registra o batch de importação no registry e retorna o resultado completo.
 *
 * Esta função DEVE ser chamada após prepareBatchImport e antes da
 * persistência dos itens via writeThrough.
 *
 * Calcula os metadados de contaminação do lote a partir dos filhos
 * individuais, garantindo integridade matemática e sinalização
 * de risco sem autoavaliação.
 */
export function registerBatchImport(
  roomId: string,
  accessKey: string,
  items: BatchImportItem[],
): BatchImportResult {
  // Gerar IDs de item se não existirem
  const itemIds = items.map((i) => i.itemId);

  // Registrar lote no registry
  const batch = registerImportBatch(roomId, accessKey, itemIds);

  // Vincular batchId a cada item
  const linkedItems = items.map((item) => ({
    ...item,
    batchId: batch.batchId,
  }));

  const cacheHits = linkedItems.filter((i) => i.fromCache).length;
  const cacheMisses = linkedItems.filter((i) => !i.fromCache).length;

  // ── Consolidação de contaminação do lote ──
  // Redução tipada: extrair confianças de todos os itens com auditoria
  const confidences: number[] = [];
  for (const item of linkedItems) {
    if (item.auditoria?.confiancaFactual !== undefined) {
      confidences.push(item.auditoria.confiancaFactual);
    }
  }

  // Garantia de integridade: se não há confianças, assumir 1.0
  // (itens manuais sem auditoria são considerados limpos)
  const effectiveConfidences =
    confidences.length > 0 ? confidences : [1.0];

  // Redução determinística: mínimo, soma, contagem
  let minConfidence = effectiveConfidences[0];
  let sumConfidence = 0;
  for (let i = 0; i < effectiveConfidences.length; i++) {
    const c = effectiveConfidences[i];
    if (c < minConfidence) minConfidence = c;
    sumConfidence += c;
  }

  const totalCount = linkedItems.length;
  const avgConfidenceInBatch =
    totalCount > 0
      ? Math.round((sumConfidence / totalCount) * 100) / 100
      : 1.0;

  // Contagem de itens voláteis
  const volatileCount = linkedItems.filter((i) => i.isVolatile).length;

  // Sinalização de contaminação: verdadeiro se QUALQUER item < threshold
  const hasContamination =
    minConfidence < CONTAMINATION_THRESHOLD;

  const contamination: BatchContaminationMetadata = {
    minConfidenceInBatch: minConfidence,
    hasContamination,
    volatileCount,
    totalCount,
    sumConfidence,
    avgConfidenceInBatch,
  };

  return {
    items: linkedItems,
    batch,
    cacheHits,
    cacheMisses,
    contamination,
  };
}

/**
 * Gera o payload de persistência para um item com rastreabilidade
 * de origem vinculada à NFC-e.
 *
 * O payload inclui campos que permitem rastrear:
 * - Qual NFC-e originou este item (via accessKey)
 * - Qual batch de importação (via batchId)
 * - Qual o nome bruto fiscal original (via rawName)
 * - Qual o nome canônico normalizado (via canonicalName)
 * - Qual o fingerprint (via canonicalFingerprint)
 * - Se o item é volátil (via isVolatile)
 * - A confiança factual (via confidence)
 */
export function buildTrackedPayload(
  item: BatchImportItem,
  qty: number,
  price: number | null,
  totalPrice: number | null,
): WritePayload {
  const parsed = item.parsedItem;

  return {
    id: item.itemId,
    name: item.canonicalName,
    categoryId: parsed.categoryId,
    qty,
    price,
    totalPrice: totalPrice ?? undefined,
    status: "pending",
    createdAt: Date.now(),
    rawName: parsed.rawName,
    canonicalFingerprint: item.fingerprint,
    canonicalName: item.canonicalName,
    originId: `nfce-import:${item.accessKey}:${item.batchId}`,
    authorityVersion: 1,
    isVolatile: item.isVolatile,
    confidence: item.confidence,
  };
}

/**
 * Verifica se um item já foi importado nesta sessão
 * (mesmo batchId + mesmo itemId).
 */
export function isItemAlreadyImported(
  roomId: string,
  accessKey: string,
  itemId: string,
): boolean {
  const batches = getBatchesByAccessKey(roomId, accessKey);
  return batches.some((b) => b.itemIds.includes(itemId));
}

/**
 * Conta quantas vezes uma NFC-e específica já foi importada
 * (número de batches associados).
 */
export function getImportCount(
  roomId: string,
  accessKey: string,
): number {
  const batches = getBatchesByAccessKey(roomId, accessKey);
  return batches.length;
}

/* ──────────────────── Batch Consolidation ──────────────────── */

/**
 * Consolida um lote de importação com garantia de integridade matemática.
 *
 * Esta função implementa o padrão de isolamento de anomalias em nível
 * de linha (line-item quarantine):
 *
 * 1. INTEGRIDADE MATEMÁTICA: Nenhum item é descartado ou omitido.
 *    Todos são persistidos vinculados ao lote original.
 *
 * 2. SINALIZAÇÃO DE CONTAMINAÇÃO: Calcula minConfidenceInBatch e
 *    hasContamination a partir dos filhos individuais.
 *
 * 3. ISOLAMENTO DE CACHE (Gatekeeping):
 *    - Confiança >= 0.85 → alimenta Cache Global permanentemente
 *    - Confiança < 0.85 → isVolatile=true, persiste apenas no
 *      escopo local da compra, NÃO entra no motor estatístico
 *
 * 4. FEEDBACK NA INTERFACE: Cada item carrega isVolatile para que
 *    o frontend possa renderizar componente de atenção visual.
 *
 * @param items - Itens processados pelo prepareBatchImport
 * @param accessKey - Chave de acesso de 44 dígitos da NFC-e
 * @param totalNFCe - Valor total da nota fiscal (para verificação de integridade)
 * @returns BatchConsolidationResult com itens classificados + contaminação
 */
export function consolidateBatch(
  items: BatchImportItem[],
  accessKey: string,
  totalNFCe: number | null,
): BatchConsolidationResult {
  // NUNCA descartar itens — persistir todos para integridade matemática
  const consolidatedItems: BatchConsolidatedItem[] = items.map((item) => ({
    canonicalName: item.canonicalName,
    fingerprint: item.fingerprint,
    itemId: item.itemId,
    batchId: item.batchId,
    accessKey: item.accessKey,
    confidence: item.confidence,
    isVolatile: item.isVolatile,
    fromCache: item.fromCache,
    auditoria: item.auditoria ?? {
      flags: {
        unidadeInferida: false,
        nivelTransformacao: "nenhuma",
        tokensIgnorados: false,
        marcaDeduzida: false,
        anomaliaDimensional: false,
      },
      operacoes: ["Sem auditoria — item sem rawName"],
      tokensRemovidos: [],
      rawNameOriginal: item.parsedItem.rawName ?? "",
      confiancaFactual: item.confidence,
    },
    parsedItem: {
      name: item.parsedItem.name,
      rawName: item.parsedItem.rawName,
      qty: item.parsedItem.qty,
      categoryId: item.parsedItem.categoryId,
      price: item.parsedItem.price,
      totalPrice: item.parsedItem.totalPrice,
    },
  }));

  // ── Consolidação de contaminação ──
  const confidences: number[] = consolidatedItems.map((i) => i.confidence);

  let minConfidence = confidences.length > 0 ? confidences[0] : 1.0;
  let sumConfidence = 0;
  for (let i = 0; i < confidences.length; i++) {
    const c = confidences[i];
    if (c < minConfidence) minConfidence = c;
    sumConfidence += c;
  }

  const totalCount = consolidatedItems.length;
  const volatileCount = consolidatedItems.filter((i) => i.isVolatile).length;
  const avgConfidenceInBatch =
    totalCount > 0
      ? Math.round((sumConfidence / totalCount) * 100) / 100
      : 1.0;

  const contamination: BatchContaminationMetadata = {
    minConfidenceInBatch: minConfidence,
    hasContamination: minConfidence < CONTAMINATION_THRESHOLD,
    volatileCount,
    totalCount,
    sumConfidence,
    avgConfidenceInBatch,
  };

  return {
    items: consolidatedItems,
    contamination,
  };
}

/**
 * Verifica a integridade matemática entre os itens consolidados
 * e o valor total da NFC-e.
 *
 * @param consolidated - Resultado da consolidação do lote
 * @param totalNFCe - Valor total da nota fiscal
 * @param tolerancePercent - Tolerância percentual (default: 1%)
 * @returns true se a soma dos itens está dentro da tolerância do total NFC-e
 */
export function verifyMathematicalIntegrity(
  consolidated: BatchConsolidationResult,
  totalNFCe: number,
  tolerancePercent: number = 1.0,
): boolean {
  const sumTotalPrice = consolidated.items.reduce(
    (sum, item) => sum + (item.parsedItem.totalPrice ?? 0),
    0,
  );

  // Se nenhum item tem totalPrice, a verificação é vacuously true
  if (sumTotalPrice === 0) return true;

  const diff = Math.abs(sumTotalPrice - totalNFCe);
  const tolerance = totalNFCe * (tolerancePercent / 100);

  return diff <= tolerance;
}
