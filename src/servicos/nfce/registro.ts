/**
 * Registro de NFC-e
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
  DocumentoDaNfce,
  LoteDeImportacaoDaNfce,
  SituacaoDeDuplicataDaNfce,
  ResultadoDoRegistroDaNfce,
} from "./tiposDoRegistro";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import { armazenamento } from "@/utilitarios/armazenamento";

const STORAGE_PREFIX = "vapo_nfce_registry:";
const BATCH_PREFIX = "vapo_nfce_batch:";

function registryKey(roomId: string): string {
  return `${STORAGE_PREFIX}${roomId}`;
}

function batchKey(roomId: string): string {
  return `${BATCH_PREFIX}${roomId}`;
}

function loadRegistry(roomId: string): Record<string, DocumentoDaNfce> {
  try {
    const raw = armazenamento.lerTexto(registryKey(roomId));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, DocumentoDaNfce>;
  } catch (erro) {
    // Registry corrompido: máscara de duplicata perdida — reimportações vão
    // passar como novas. A queda fica visível e a chave corrompida sai do
    // storage para o estado ser reconstruído limpo, sem herança parcial.
    registrarDegradacao({
      modulo: "NFCeRegistry",
      mensagem: `O registro de NFC-e da sala "${roomId}" não pôde ser lido e será reconstruído vazio.`,
      causa: erro,
    });
    try {
      armazenamento.removerTexto(registryKey(roomId));
    } catch (erroDaRemocao) {
      registrarDegradacao({
        modulo: "NFCeRegistry",
        mensagem: `A chave corrompida do registro da sala "${roomId}" não pôde ser removida do storage.`,
        causa: erroDaRemocao,
        chave: "registro-corrompido",
      });
    }
    return {};
  }
}

function saveRegistry(roomId: string, data: Record<string, DocumentoDaNfce>): void {
  try {
    armazenamento.gravarTexto(registryKey(roomId), JSON.stringify(data));
  } catch (erro) {
    registrarDegradacao({
      modulo: "NFCeRegistry",
      mensagem: `Falha ao persistir o registro de NFC-e da sala "${roomId}" no localStorage (cota cheia ou storage indisponível).`,
      causa: erro,
      chave: "registro-do-storage",
    });
  }
}

function loadBatches(roomId: string): Record<string, LoteDeImportacaoDaNfce> {
  try {
    const raw = armazenamento.lerTexto(batchKey(roomId));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LoteDeImportacaoDaNfce>;
  } catch (erro) {
    registrarDegradacao({
      modulo: "NFCeRegistry",
      mensagem: `Os lotes de importação da sala "${roomId}" não puderam ser lidos e serão reconstruídos vazios.`,
      causa: erro,
    });
    try {
      armazenamento.removerTexto(batchKey(roomId));
    } catch (erroDaRemocao) {
      registrarDegradacao({
        modulo: "NFCeRegistry",
        mensagem: `A chave corrompida dos lotes da sala "${roomId}" não pôde ser removida do storage.`,
        causa: erroDaRemocao,
        chave: "registro-corrompido",
      });
    }
    return {};
  }
}

function saveBatches(roomId: string, data: Record<string, LoteDeImportacaoDaNfce>): void {
  try {
    armazenamento.gravarTexto(batchKey(roomId), JSON.stringify(data));
  } catch (erro) {
    registrarDegradacao({
      modulo: "NFCeRegistry",
      mensagem: `Falha ao persistir os lotes de importação da sala "${roomId}" no localStorage (cota cheia ou storage indisponível).`,
      causa: erro,
      chave: "registro-do-storage",
    });
  }
}

/**
 * Verifica se uma chave de acesso de 44 dígitos já foi registrada.
 */
export function ehChaveDeAcessoDuplicada(
  roomId: string,
  accessKey: string,
): SituacaoDeDuplicataDaNfce {
  if (!accessKey || accessKey.length !== 44) {
    return { isDuplicate: false };
  }

  const registry = loadRegistry(roomId);
  
  const existing = registry[accessKey];

  if (!existing) {
    return { isDuplicate: false };
  }

  const lotes = loadBatches(roomId);
  
  let existingItemCount = 0;
  for (const batch of Object.values(lotes)) {
    if (batch.accessKey === accessKey) {
      existingItemCount += batch.itemCount;
    }
  }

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
export function registrarDocumentoDaNfce(
  roomId: string,
  document: Omit<DocumentoDaNfce, "importedAt">,
): ResultadoDoRegistroDaNfce {
  if (!document.accessKey || document.accessKey.length !== 44) {
    return { ok: false, error: "Chave de acesso inválida" };
  }

  const registry = loadRegistry(roomId);
  const existing = registry[document.accessKey];
  const isUpdate = Boolean(existing);

  const entry: DocumentoDaNfce = {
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
export function atualizarMetadadosDaNfce(
  roomId: string,
  accessKey: string,
  updates: Partial<Pick<DocumentoDaNfce, "purchaseDate" | "storeName" | "totalValue" | "itemCount">>,
): ResultadoDoRegistroDaNfce {
  if (!accessKey || accessKey.length !== 44) {
    return { ok: false, error: "Chave de acesso inválida" };
  }

  const registry = loadRegistry(roomId);
  const existing = registry[accessKey];

  if (!existing) {
    return { ok: false, error: "NFC-e não encontrada no registry" };
  }

  const updated: DocumentoDaNfce = {
    ...existing,
    ...updates,
    updatedAt: Date.now(),
  };

  registry[accessKey] = updated;
  saveRegistry(roomId, registry);

  return { ok: true, document: updated, isUpdate: true };
}

/**
 * Data de EMISSÃO derivada da chave de acesso: os dígitos 3–4 são o ano e os
 * 5–6 o mês (o layout padrão da NF-e grava AA/MM logo após o código da UF).
 * A precisão honesta é o mês — o dia não é derivável da chave.
 */
export function dataDeEmissaoPelaChaveDeAcesso(accessKey: string): string | null {
  if (!/^\d{44}$/.test(accessKey)) return null;
  const ano = Number(accessKey.slice(2, 4));
  const mes = Number(accessKey.slice(4, 6));
  // Ano plausível: a NF-e com layout de 44 dígitos começou a circular em 2006.
  if (ano < 6 || mes < 1 || mes > 12) return null;
  return `20${String(ano).padStart(2, "0")}-${String(mes).padStart(2, "0")}`;
}

/**
 * Registra um novo lote de importação vinculado a uma NFC-e.
 */
export function registrarLoteDeImportacao(
  roomId: string,
  accessKey: string,
  itemIds: string[],
): LoteDeImportacaoDaNfce {
  const lotes = loadBatches(roomId);
  const batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const batch: LoteDeImportacaoDaNfce = {
    batchId,
    accessKey,
    createdAt: Date.now(),
    itemCount: itemIds.length,
    itemIds,
  };

  lotes[batchId] = batch;
  saveBatches(roomId, lotes);

  return batch;
}

/**
 * Recupera todos os lotes associados a uma chave de acesso.
 */
export function obterLotesPelaChaveDeAcesso(
  roomId: string,
  accessKey: string,
): LoteDeImportacaoDaNfce[] {
  const lotes = loadBatches(roomId);
  return Object.values(lotes).filter((b) => b.accessKey === accessKey);
}

/**
 * Recupera um documento NFC-e registrado por chave de acesso.
 */
export function obterDocumentoDaNfce(
  roomId: string,
  accessKey: string,
): DocumentoDaNfce | null {
  const registry = loadRegistry(roomId);
  return registry[accessKey] ?? null;
}

/**
 * Lista todas as NFC-e registradas para uma sala, ordenadas por importação
 * (mais recente primeiro).
 */
export function listarDocumentosDaNfce(roomId: string): DocumentoDaNfce[] {
  const registry = loadRegistry(roomId);
  return Object.values(registry).sort(
    (a, b) => b.importedAt - a.importedAt,
  );
}

/**
 * Remove um registro de NFC-e e seus lotes associados.
 * Usado quando o usuário opta por reverter uma importação.
 */
export function removerDocumentoDaNfce(
  roomId: string,
  accessKey: string,
): boolean {
  const registry = loadRegistry(roomId);
  if (!registry[accessKey]) return false;

  delete registry[accessKey];
  saveRegistry(roomId, registry);

  const lotes = loadBatches(roomId);
  for (const [id, batch] of Object.entries(lotes)) {
    if (batch.accessKey === accessKey) {
      delete lotes[id];
    }
  }
  saveBatches(roomId, lotes);

  return true;
}
