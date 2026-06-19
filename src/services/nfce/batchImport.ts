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
 */

import type { ParsedItem } from "@/lib/parseSimpleList";
import type { WritePayload } from "@/types";
import type { NFCeImportBatch } from "./registryTypes";
import { registerImportBatch, registerNFCeDocument, getBatchesByAccessKey } from "./registry";
import {
  cacheNormalization,
  hasNormalizedEntry,
  lookupNormalized,
} from "./normalizationCache";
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

    // Verificar cache de normalização primeiro
    const cached = item.rawName ? lookupNormalized(roomId, item.rawName) : null;

    let canonicalName: string;
    let fingerprint: string;
    let categoryId: string;
    let categoryLabel: string;
    let fromCache: boolean;

    if (cached) {
      // Cache hit — usar nome canônico do cache
      canonicalName = cached.canonicalName;
      fingerprint = cached.fingerprint;
      categoryId = cached.categoryId;
      categoryLabel = cached.categoryLabel;
      fromCache = true;
    } else {
      // Cache miss — processar normalmente
      canonicalName = item.name;
      fingerprint = generateFingerprintString(item.name);
      categoryId = item.categoryId || categorizeBulk(item.name);
      categoryLabel =
        DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ??
        FALLBACK_CATEGORY;
      fromCache = false;

      // Registrar no cache para futuras importações
      if (item.rawName) {
        cacheNormalization(
          roomId,
          item.rawName,
          canonicalName,
          categoryId,
          categoryLabel,
          fingerprint,
        );
      }
    }

    result.push({
      parsedItem: item,
      itemId,
      batchId: "", // Será preenchido pelo registerBatchImport
      accessKey,
      canonicalName,
      fingerprint,
      fromCache,
    });
  }

  return result;
}

/**
 * Registra o batch de importação no registry e retorna o resultado completo.
 *
 * Esta função DEVE ser chamada após prepareBatchImport e antes da
 * persistência dos itens via writeThrough.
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

  return {
    items: linkedItems,
    batch,
    cacheHits,
    cacheMisses,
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
