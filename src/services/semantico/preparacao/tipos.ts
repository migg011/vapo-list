export type SituacaoSemantica = 'local' | 'resolved' | 'enriched';

export interface CandidatoSemantico {
  rawName: string;
  fingerprint: string;
  categoryId: string;
  source: 'manual_parse';
  createdAt: number;
}

export interface ResultadoDaPreparacao {
  items: ItemParseadoComSituacao[];
  semanticCandidates: CandidatoSemantico[];
}

export interface ItemParseadoComSituacao {
  name: string;
  qty: number;
  categoryId: string;
  price?: number;
  totalPrice?: number;
  rawPrices?: number[];
  financialConfidence?: string;
  financialIntegrity?: {
    corrected: boolean;
    reason: string;
    originalUnitPrice?: number;
    originalTotalPrice?: number;
    invariantApplied: boolean;
  };
  semantic?: {
    status: SituacaoSemantica;
    fingerprint: string;
    rawName: string;
    source: 'manual_parse';
  };
}

export interface TarefaDeHidratacao {
  rawName: string;
  fingerprint: string;
  categoryId: string;
  eligibleAt: number;
}

export interface LoteDeHidratacao {
  tarefas: TarefaDeHidratacao[];
  createdAt: number;
}

export interface EstadoDoAgendadorDeHidratacao {
  pendingBatches: number;
  activeJobs: number;
  totalScheduled: number;
  totalSkipped: number;
  totalRejected: number;
}
