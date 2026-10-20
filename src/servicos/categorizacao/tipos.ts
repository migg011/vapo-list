export interface PontuacaoDaCategoria {
  categoryId: string;
  pontuacao: number;
  motivo: string;
}

export interface ResultadoDaCategorizacao {
  categoryId: string;
  confianca: 'alta' | 'media' | 'baixa';
  detectadoAutomaticamente: boolean;
  daPreferenciaDoUsuario: boolean;
  pontuacoes: PontuacaoDaCategoria[];
}

/**
 * Entrada de preferência do usuário por nome de item.
 * `categoryId`, `count` e `lastUsed` são campos PERSISTIDOS no doc da sala
 * (`preferenciasDeCategorizacao`) — mudam na fase 14, junto com a migração.
 */
export interface EntradaDePreferenciaDoUsuario {
  categoryId: string;
  count: number;
  lastUsed: number;
}

export type PreferenciasDoUsuario = Record<string, EntradaDePreferenciaDoUsuario>;
