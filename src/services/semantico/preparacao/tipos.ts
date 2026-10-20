import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';

export type SituacaoSemantica = 'local' | 'resolved' | 'enriched';

export interface CandidatoSemantico {
  rawName: string;
  fingerprint: string;
  categoryId: string;
  source: 'manual_parse';
  createdAt: number;
}

export interface ResultadoDaPreparacao {
  items: ItemAnalisado[];
  candidatosSemanticos: CandidatoSemantico[];
}

