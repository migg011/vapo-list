/**
 * NFC-e Document Registry — Types
 *
 * Registra cada nota fiscal processada indexada pela chave de acesso
 * de 44 dígitos, impedindo reimportação duplicada e preservando
 * metadados de cada compra como evento cronológico independente.
 */

/** Registro completo de uma NFC-e processada. */
export interface DocumentoDaNfce {
  /** Chave de acesso de 44 dígitos — índice primário. */
  accessKey: string;
  /** UF de origem da nota (ex: "SP", "MG"). */
  state: string;
  /** Nome amigável do estado (ex: "São Paulo"). */
  stateName: string;
  /** URL original do QR Code escaneado. */
  qrUrl: string;
  /** Data/hora da compra extraída da nota (quando disponível). */
  purchaseDate?: string;
  /** Nome do estabelecimento comercial (quando disponível). */
  storeName?: string;
  /** Valor total da nota fiscal em BRL. */
  totalValue?: number;
  /** Timestamp de quando a nota foi importada pelo usuário. */
  importedAt: number;
  /** Quantidade de itens extraídos da nota. */
  itemCount: number;
  /** Timestamp da última atualização dos metadados. */
  updatedAt?: number;
}

/** Lote de importação — vincula itens a uma NFC-e específica. */
export interface LoteDeImportacaoDaNfce {
  /** ID único do lote (timestamp + random). */
  batchId: string;
  /** Chave de acesso da NFC-e de origem. */
  accessKey: string;
  /** Timestamp de criação do lote. */
  createdAt: number;
  /** Quantidade de itens no lote. */
  itemCount: number;
  /** IDs dos itens criados/ativados por este lote. */
  itemIds: string[];
}

/** Status de duplicata detectada. */
export type SituacaoDeDuplicataDaNfce =
  | { isDuplicate: false }
  | {
      isDuplicate: true;
      existing: DocumentoDaNfce;
      /** Quantidade de itens já importados desta nota. */
      existingItemCount: number;
    };

/** Opções de ação quando duplicata é detectada. */
export type AcaoDeDuplicataDaNfce =
  | "cancel"
  | "reprocess"
  | "update_metadata";

/** Resultado da operação de registro. */
export type ResultadoDoRegistroDaNfce =
  | { ok: true; document: DocumentoDaNfce; isUpdate: boolean }
  | { ok: false; error: string };
