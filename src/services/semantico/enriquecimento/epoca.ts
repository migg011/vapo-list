import type { Item } from "@/types";

/**
 * Trava de época (editVersion) para o pipeline Gemini.
 *
 * O agendador captura o estado do item no momento em que a previsão é
 * AGENDADA. Quando a resposta assíncrona chega (segundos depois), o writeback
 * compara a época capturada com o estado ATUAL do item:
 *
 *   - editVersion atual > época capturada  → edição manual ocorreu → descarta
 *   - snapshot financeiro divergiu          → descarta (via semanticGuard)
 *
 * Isso torna a proteção "late async mutation" ESTRUTURALMENTE ativa no caminho
 * de produção (antes, contexto e apply usavam o MESMO objeto, tornando o guard
 * de stale inerte). Edições manuais síncronas SEMPRE prevalecem sobre previsões
 * assíncronas tardias.
 */

export interface EpocaDeEnriquecimento {
  fingerprint: string;
  /** editVersion do item no momento do agendamento. */
  editVersion: number;
  /** semanticVersion do item no momento do agendamento. */
  semanticVersion: number;
  /** Timestamp do agendamento. */
  capturedAt: number;
  /** Snapshot financeiro no momento do agendamento. */
  financialSnapshot: {
    qty: number;
    price: number | undefined;
    totalPrice: number | undefined;
  };
  /** updatedAt do item no momento do agendamento (se disponível). */
  capturedUpdatedAt?: number;
}

const EPOCH_TTL_MS = 10 * 60 * 1000;

const epochs = new Map<string, EpocaDeEnriquecimento>();

export function capturarEpocaDeEnriquecimento(fingerprint: string, item: Item): EpocaDeEnriquecimento {
  const epoch: EpocaDeEnriquecimento = {
    fingerprint,
    editVersion: item.editVersion ?? 0,
    semanticVersion: item.semanticVersion ?? 0,
    capturedAt: Date.now(),
    financialSnapshot: {
      qty: item.qty,
      price: item.price,
      totalPrice: item.totalPrice,
    },
    capturedUpdatedAt:
      typeof item.updatedAt === "number" ? item.updatedAt : undefined,
  };
  epochs.set(fingerprint, epoch);
  return epoch;
}

export function obterEpocaDeEnriquecimento(fingerprint: string): EpocaDeEnriquecimento | undefined {
  const epoch = epochs.get(fingerprint);
  if (!epoch) return undefined;
  if (Date.now() - epoch.capturedAt > EPOCH_TTL_MS) {
    epochs.delete(fingerprint);
    return undefined;
  }
  return epoch;
}

export function limparEpocasDeEnriquecimento(): void {
  epochs.clear();
}
