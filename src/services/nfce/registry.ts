/**
 * NFC-e Document Registry
 *
 * Registra cada NFC-e processada indexada pela chave de acesso de 44 dígitos.
 * Intercepta reimportação reativa no frontend, oferecendo opções de
 * cancelamento, reprocessamento ou atualização de metadados sem duplicar
 * registros no banco.
 *
 * Persiste em localStorage com escopo por sala (roomId).
 * Cada compra é tratada como evento cronológico independente e isolado.
 */

import type {
  NFCeDocument,
  NFCeImportBatch,
  NFCeDuplicateStatus,
  NFCeRegistryResult,
} from "./registryTypes";

const STORAGE_PREFIX = "vapo_nfce_registry:";
const BATCH_PREFIX = "vapo_nfce_batch:";

function registryKey(roomId: string): string {
  return `${STORAGE_PREFIX}${roomId}`;
}

function batchKey(roomId: string): string {
  return `${BATCH_PREFIX}${roomId}`;
}

function loadRegistry(roomId: string): Record<string, NFCeDocument> {
  try {
    const raw = localStorage.getItem(registryKey(roomId));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, NFCeDocument>;
  } catch {
    return {};
  }
}

function saveRegistry(roomId: string, data: Record<string, NFCeDocument>): void {
  try {
    localStorage.setItem(registryKey(roomId), JSON.stringify(data));
  } catch {
    console.warn("[NFCeRegistry] Falha ao persistir registry no localStorage");
  }
}

function loadBatches(roomId: string): Record<string, NFCeImportBatch> {
  try {
    const raw = localStorage.getItem(batchKey(roomId));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, NFCeImportBatch>;
  } catch {
    return {};
  }
}

function saveBatches(roomId: string, data: Record<string, NFCeImportBatch>): void {
  try {
    localStorage.setItem(batchKey(roomId), JSON.stringify(data));
  } catch {
    console.warn("[NFCeRegistry] Falha ao persistir batches no localStorage");
  }
}

/**
 * Verifica se uma chave de acesso de 44 dígitos já foi registrada.
 */
export function isDuplicateAccessKey(
  roomId: string,
  accessKey: string,
): NFCeDuplicateStatus {
  console.log("[DIAG:isDuplicateAccessKey] Verificando duplicata - roomId:", roomId, "accessKey:", accessKey);

  if (!accessKey || accessKey.length !== 44) {
    console.log("[DIAG:isDuplicateAccessKey] AccessKey inválida (length:", accessKey?.length, "), retornando false");
    return { isDuplicate: false };
  }

  const registry = loadRegistry(roomId);
  console.log("[DIAG:isDuplicateAccessKey] Registry carregado para roomId:", roomId, "- chaves no registry:", Object.keys(registry).length);
  
  const existing = registry[accessKey];
  console.log("[DIAG:isDuplicateAccessKey] Registro existente para", accessKey, ":", existing ? "SIM" : "NÃO");

  if (!existing) {
    console.log("[DIAG:isDuplicateAccessKey] Nenhum registro encontrado, retornando false");
    return { isDuplicate: false };
  }

  const batches = loadBatches(roomId);
  console.log("[DIAG:isDuplicateAccessKey] Batches carregados para roomId:", roomId, "- total batches:", Object.keys(batches).length);
  
  let existingItemCount = 0;
  for (const batch of Object.values(batches)) {
    if (batch.accessKey === accessKey) {
      existingItemCount += batch.itemCount;
    }
  }
  console.log("[DIAG:isDuplicateAccessKey] Itens já importados desta chave:", existingItemCount);

  return {
    isDuplicate: true,
    existing,
    existingItemCount,
  };
}

/**
 * Registra uma NFC-e no registry local.
 *
 * Se a chave de acesso já existe, atualiza metadados (purchaseDate,
 * storeName, totalValue) sem duplicar o registro.
 */
export function registerNFCeDocument(
  roomId: string,
  document: Omit<NFCeDocument, "importedAt">,
): NFCeRegistryResult {
  if (!document.accessKey || document.accessKey.length !== 44) {
    return { ok: false, error: "Chave de acesso inválida" };
  }

  const registry = loadRegistry(roomId);
  const existing = registry[document.accessKey];
  const isUpdate = Boolean(existing);

  const entry: NFCeDocument = {
    ...document,
    importedAt: existing?.importedAt ?? Date.now(),
    updatedAt: isUpdate ? Date.now() : undefined,
  };

  registry[document.accessKey] = entry;
  saveRegistry(roomId, registry);

  return { ok: true, document: entry, isUpdate };
}

/**
 * Atualiza apenas os metadados de uma NFC-e já registrada.
 * Útil quando o usuário opta por "Atualizar Metadados" na UI de duplicata.
 */
export function updateNFCeMetadata(
  roomId: string,
  accessKey: string,
  updates: Partial<Pick<NFCeDocument, "purchaseDate" | "storeName" | "totalValue">>,
): NFCeRegistryResult {
  if (!accessKey || accessKey.length !== 44) {
    return { ok: false, error: "Chave de acesso inválida" };
  }

  const registry = loadRegistry(roomId);
  const existing = registry[accessKey];

  if (!existing) {
    return { ok: false, error: "NFC-e não encontrada no registry" };
  }

  const updated: NFCeDocument = {
    ...existing,
    ...updates,
    updatedAt: Date.now(),
  };

  registry[accessKey] = updated;
  saveRegistry(roomId, registry);

  return { ok: true, document: updated, isUpdate: true };
}

/**
 * Registra um novo lote de importação vinculado a uma NFC-e.
 */
export function registerImportBatch(
  roomId: string,
  accessKey: string,
  itemIds: string[],
): NFCeImportBatch {
  const batches = loadBatches(roomId);
  const batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const batch: NFCeImportBatch = {
    batchId,
    accessKey,
    createdAt: Date.now(),
    itemCount: itemIds.length,
    itemIds,
  };

  batches[batchId] = batch;
  saveBatches(roomId, batches);

  return batch;
}

/**
 * Recupera todos os lotes associados a uma chave de acesso.
 */
export function getBatchesByAccessKey(
  roomId: string,
  accessKey: string,
): NFCeImportBatch[] {
  const batches = loadBatches(roomId);
  return Object.values(batches).filter((b) => b.accessKey === accessKey);
}

/**
 * Recupera um documento NFC-e registrado por chave de acesso.
 */
export function getNFCeDocument(
  roomId: string,
  accessKey: string,
): NFCeDocument | null {
  const registry = loadRegistry(roomId);
  return registry[accessKey] ?? null;
}

/**
 * Lista todas as NFC-e registradas para uma sala, ordenadas por importação
 * (mais recente primeiro).
 */
export function listNFCeDocuments(roomId: string): NFCeDocument[] {
  const registry = loadRegistry(roomId);
  return Object.values(registry).sort(
    (a, b) => b.importedAt - a.importedAt,
  );
}

/**
 * Remove um registro de NFC-e e seus lotes associados.
 * Usado quando o usuário opta por reverter uma importação.
 */
export function removeNFCeDocument(
  roomId: string,
  accessKey: string,
): boolean {
  const registry = loadRegistry(roomId);
  if (!registry[accessKey]) return false;

  delete registry[accessKey];
  saveRegistry(roomId, registry);

  const batches = loadBatches(roomId);
  for (const [id, batch] of Object.entries(batches)) {
    if (batch.accessKey === accessKey) {
      delete batches[id];
    }
  }
  saveBatches(roomId, batches);

  return true;
}
