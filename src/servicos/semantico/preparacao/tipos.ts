export type SituacaoSemantica = 'local' | 'resolved' | 'enriched';

export interface CandidatoSemantico {
  rawName: string;
  fingerprint: string;
  categoryId: string;
  source: 'manual_parse';
  createdAt: number;
}

